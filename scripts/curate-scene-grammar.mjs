#!/usr/bin/env node
/**
 * 使用 Vertex AI Proxy（GCP Free Credit）为全站 160 个场景重写语境化的高质量语法讲义 `src/data/grammar.json`。
 *
 * 彻底消除正则批匹配造成的误报（如全站 108 场景误标 `は〜より・・・です`、147 场景泛标 `に・へ`、
 * `なさいますか` 误标 `なさい` 等），并保留场景中真实出现的 5–8 条核心句型/语法，给出贴合语境、
 * 点明「て形」逻辑作用的简洁中文讲解（{ level, num, label, zh }）。
 *
 * 用法：
 *   node scripts/curate-scene-grammar.mjs
 *   node scripts/curate-scene-grammar.mjs --only=cafe-counter-order,izakaya-ordering-allergy
 *   node scripts/curate-scene-grammar.mjs --concurrency=6
 *   node scripts/curate-scene-grammar.mjs --dry-run
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isVertexConfigured, vertexGenerateContent } from './lib/vertex.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCENARIOS_PATH = join(ROOT, 'src/data/scenarios.json');
const GRAMMAR_PATH = join(ROOT, 'src/data/grammar.json');

for (const envFile of ['.env.local', '.env']) {
  const fullPath = join(ROOT, envFile);
  if (!existsSync(fullPath)) continue;
  for (const rawLine of readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const onlyArg = args.find((a) => a.startsWith('--only='));
const ONLY_SET = onlyArg
  ? new Set(onlyArg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean))
  : null;
const concArg = args.find((a) => a.startsWith('--concurrency='));
const CONCURRENCY = concArg
  ? Math.max(1, Math.min(10, Number(concArg.slice('--concurrency='.length)) || 6))
  : 6;

const MODELS = ['gemini-4-hydrogen', 'gemini-4-argon'];
const VALID_LEVELS = new Set(['N5', 'N4', 'N3', 'N2', 'N1']);
const LEVEL_ORDER = { N5: 0, N4: 1, N3: 2, N2: 3, N1: 4 };

const BANNED_LABELS = new Set([
  'い形容詞',
  'な形容詞',
  '形容詞',
  '形容動詞',
  '他動詞・自動詞',
  '他動詞',
  '自動詞',
  '意志形',
  '可能形',
  '受身形',
  '使役形',
  '命令形',
  'に・へ',
  'は',
  'が',
  'を',
  'に',
  'へ',
  'で',
  'と',
  'も',
  'の',
  'か',
  'よ',
  'ね',
  'だ',
  'です',
  'だ / です',
  'だ・です',
  'お / ご',
  'お・ご',
]);

function stripFurigana(text) {
  return String(text || '').replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '$1');
}

function normalizeLabel(label) {
  return String(label || '')
    .replace(/[～〜~\s・/／「」『』]/g, '')
    .toLowerCase();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function buildPrompt(scene, plainLines) {
  const numberedLines = plainLines.map((line, i) => `${i + 1}. ${line}`).join('\n');
  const titlePlain = stripFurigana(scene.title);

  return [
    '你是资深日语教师与教材编审。请阅读下面这一篇日语学习场景文本，从中提炼 **5 至 8 条** 真正在文本中出现、最有教学与打印讲义价值的日语核心语法点 / 常用句型。',
    '',
    `场景 ID：${scene.id}`,
    `目标等级：${scene.level}`,
    `场景标题：${titlePlain}（${scene.titleZh}）`,
    '场景正文：',
    numberedLines,
    '',
    '硬性输出要求（请严格遵守）：',
    '1. 返回 JSON 数组 `[ { "level": "N4", "label": "...", "zh": "..." }, ... ]`，数量严格在 **5 到 8 条**（实在较短的场景也不少于 4 条）。',
    '2. `level` 只能是 `"N5"`、`"N4"`、`"N3"`、`"N2"`、`"N1"` 之一；优先挑选最贴合本场景目标等级（以及相邻等级）的核心句型。',
    '3. `label` 必须写标准简洁的日语语法条目名（例如 `〜ていただけますか`、`〜につれて`、`〜わけではない`、`〜おかげで`、`お〜ください`），不要带编号、不要写中文。',
    '4. `zh` 为 **20–50 个汉字** 的简洁中文解析：必须结合本场景的具体语境说明用法，并用直角引号 `「…」` 引用场景原文中的短片段示例（例如：`「整えてもらえますか」表委婉请对方帮忙修整，语气礼貌自然`）。',
    '5. 若所选语法包含「て形」（如 `〜ておく`、`〜てしまう`、`〜ている`、`〜ていただく`、`〜て・で` 等），必须在 `zh` 中点明「て形」在这句话里具体承担的语法作用（如表动作先后、原因、背景铺垫、委婉请求或连接补助动词），切忌只写空泛标签。',
    '6. **严禁编造或误判**：',
    '   - 只允许提取上面「场景正文」里**确实出现过**的语法和表达！未出现的绝对不准写（例如正文中没有比较意义的 `より` 绝不准写 `は〜より`；出现 `なさいますか` / `いらっしゃいませ` 时绝不准写成命令型 `なさい`）。',
    '   - 严禁输出词类统称标签（`い形容詞`、`な形容詞`、`他動詞・自動詞`、`意志形`）以及孤立单字基础助词/判断词（`に・へ`、`は`、`が`、`を`、`で`、`と`、`も`、`の`、`か`、`だ / です`、`お / ご`）。',
    '   - 禁止在汉字后用圆括号夹注假名。',
    '',
    '请直接返回纯 JSON 数组，不要包含 Markdown 代码块或任何额外说明文字。',
  ].join('\n');
}

function extractTextFromVertex(res) {
  const root = res?.candidates ? res : res?.data;
  const parts = root?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
}

function parseJsonArray(text) {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.items)) return parsed.items;
  if (parsed && Array.isArray(parsed.grammar)) return parsed.grammar;
  throw new Error('Vertex response JSON is not an array');
}

function sanitizeAndValidate(rawItems, scene, joinedText) {
  const seenLabels = new Set();
  const valid = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const level = typeof item.level === 'string' ? item.level.trim().toUpperCase() : '';
    const label = typeof item.label === 'string' ? item.label.replace(/\s+/g, ' ').trim() : '';
    const zh = typeof item.zh === 'string' ? item.zh.replace(/\s+/g, ' ').trim() : '';

    if (!VALID_LEVELS.has(level)) continue;
    if (!label || label.length > 48) continue;
    if (!zh || zh.length < 8 || zh.length > 110) continue;
    if (BANNED_LABELS.has(label)) continue;

    // 针对此前高发误报的严格防线
    if (/より/.test(label) && !joinedText.includes('より')) continue;
    if (label === 'なさい' || /^〜?なさい$/.test(label)) {
      if (!/(?<!い)なさい(?!ま)/.test(joinedText)) continue;
    }

    const norm = normalizeLabel(label);
    if (!norm || norm.length < 2 || seenLabels.has(norm)) continue;
    seenLabels.add(norm);

    valid.push({ level, label, zh });
  }

  valid.sort((a, b) => {
    const aSelf = a.level === scene.level ? 0 : 1;
    const bSelf = b.level === scene.level ? 0 : 1;
    if (aSelf !== bSelf) return aSelf - bSelf;
    return LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level];
  });

  return valid.slice(0, 8).map((item, idx) => ({
    level: item.level,
    num: idx + 1,
    label: item.label,
    zh: item.zh,
  }));
}

async function curateScene(scene) {
  const plainLines = scene.lines.map((l) => stripFurigana(l.ja));
  const joinedText = plainLines.join('\n');
  const prompt = buildPrompt(scene, plainLines);

  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const model = MODELS[Math.min(attempt, MODELS.length - 1)];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const res = await vertexGenerateContent({
        model,
        body: {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 300);
        throw new Error(`HTTP ${res.status} (${model}): ${detail}`);
      }

      const payload = await res.json();
      const rawText = extractTextFromVertex(payload);
      if (!rawText) {
        throw new Error(`Empty response text (${model})`);
      }

      const parsed = parseJsonArray(rawText);
      const cleaned = sanitizeAndValidate(parsed, scene, joinedText);
      if (cleaned.length < 4) {
        throw new Error(`Too few valid grammar items (${cleaned.length}) for ${scene.id}`);
      }
      return cleaned;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const backoff = Math.min((attempt + 1) * 2000, 10_000) + Math.random() * 600;
      console.warn(`[${scene.id}] attempt ${attempt + 1} (${model}) failed: ${err?.message || err}`);
      await sleep(backoff);
    }
  }
  throw new Error(`Failed ${scene.id} after retries: ${lastErr?.message || lastErr}`);
}

async function main() {
  const scenarios = JSON.parse(readFileSync(SCENARIOS_PATH, 'utf8'));
  const existing = existsSync(GRAMMAR_PATH)
    ? JSON.parse(readFileSync(GRAMMAR_PATH, 'utf8'))
    : {};

  const targets = ONLY_SET
    ? scenarios.filter((s) => ONLY_SET.has(s.id))
    : scenarios;

  if (!targets.length) {
    console.log('没有匹配的场景。');
    return;
  }

  console.log(`准备精炼 ${targets.length} 个场景的语法讲义（concurrency=${CONCURRENCY}）...`);
  if (DRY_RUN) {
    console.log('Dry-run 结束，未调用 API。');
    return;
  }

  if (!isVertexConfigured()) {
    throw new Error('Vertex AI Proxy 未配置（检查 .env.local）');
  }

  const results = new Map();
  const failures = [];
  let cursor = 0;

  async function worker() {
    while (cursor < targets.length) {
      const idx = cursor++;
      const scene = targets[idx];
      try {
        const items = await curateScene(scene);
        results.set(scene.id, items);
        if ((results.size % 10 === 0) || results.size === targets.length) {
          console.log(`  ✓ 进度 ${results.size}/${targets.length}（最新：${scene.id}，${items.length} 条）`);
        }
      } catch (err) {
        failures.push(`${scene.id}: ${err?.message || err}`);
        console.error(`  ✗ ${scene.id}: ${err?.message || err}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker()));

  if (failures.length) {
    throw new Error(`有 ${failures.length} 个场景生成失败，已中止写入：\n${failures.join('\n')}`);
  }

  const out = {};
  let totalPoints = 0;
  for (const sc of scenarios) {
    const list = results.has(sc.id) ? results.get(sc.id) : existing[sc.id];
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error(`缺少场景语法数据：${sc.id}`);
    }
    out[sc.id] = list;
    totalPoints += list.length;
  }

  writeFileSync(GRAMMAR_PATH, `${JSON.stringify(out)}\n`, 'utf8');
  console.log(
    `已更新 src/data/grammar.json：${scenarios.length} 个场景，共 ${totalPoints} 条场景语境语法（平均 ${(totalPoints / scenarios.length).toFixed(1)} 条/场景）`,
  );
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
