#!/usr/bin/env node
/**
 * 使用 Vertex AI Proxy（gemini-4-hydrogen / gemini-4-argon）为尚未配置盲听分镜的场景
 * 批量策划并生成 4 格水彩故事分镜脚本，写入 `scripts/data/blind-media-specs.json`（支持断点续传）。
 *
 * 用法：
 *   node scripts/plan-blind-media-specs.mjs
 *   node scripts/plan-blind-media-specs.mjs --only=remote-work-and-office,sleep-and-work-productivity
 *   node scripts/plan-blind-media-specs.mjs --force --concurrency=6
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isVertexConfigured, vertexGenerateContent } from './lib/vertex.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCENARIOS_PATH = join(ROOT, 'src/data/scenarios.json');
const BLIND_MEDIA_TS_PATH = join(ROOT, 'src/data/blindMedia.ts');
const OUT_SPECS_PATH = join(ROOT, 'scripts/data/blind-media-specs.json');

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
const FORCE = args.includes('--force');
const DRY_RUN = args.includes('--dry-run');
const onlyArg = args.find((a) => a.startsWith('--only='));
const ONLY_SET = onlyArg
  ? new Set(onlyArg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean))
  : null;
const concArg = args.find((a) => a.startsWith('--concurrency='));
const CONCURRENCY = concArg
  ? Math.max(1, Math.min(8, Number(concArg.slice('--concurrency='.length)) || 6))
  : 6;

const MODELS = ['gemini-4-hydrogen', 'gemini-4-argon'];
const FRAME_IDS = ['f1', 'f2', 'f3', 'f4'];

function stripFurigana(text) {
  return String(text || '').replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '$1');
}

function getManualBlindIds() {
  const src = readFileSync(BLIND_MEDIA_TS_PATH, 'utf8');
  const markerIdx = src.indexOf('// === AUTO-GENERATED ENTRIES START ===');
  const manualPart = markerIdx >= 0 ? src.slice(0, markerIdx) : src;
  return new Set([...manualPart.matchAll(/'([a-z0-9-]+)':\s*\{/g)].map((m) => m[1]));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function sanitizePositivePrompt(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(
      /,?\s*(?:with\s+)?(?:strictly\s+)?(?:no|zero|without)\s+(?:any\s+)?(?:text|words?|letters?|numbers?|writing|signs?|signboards?|banners?|labels?|lanterns?|logos?|watermarks?|captions?|clocks?)\b[^.,;]*/gi,
      '',
    )
    .replace(/\s+,/g, ',')
    .replace(/,{2,}/g, ',')
    .replace(/\s+\./g, '.')
    .trim();
}

function sanitizeAlt(raw) {
  return String(raw || '')
    .replace(/([\u4e00-\u9faf\u3005]+)[(（][\u3040-\u309f\u30a0-\u30ff・ー]+[)）]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function defaultBeats(lineCount) {
  const last = Math.max(3, lineCount - 1);
  if (lineCount <= 5) return [0, 1, 2, Math.min(3, last)];
  return [
    0,
    Math.max(1, Math.round(last * 0.28)),
    Math.max(2, Math.round(last * 0.58)),
    Math.max(3, Math.round(last * 0.85)),
  ];
}

function buildPrompt(scene) {
  const n = scene.lines.length;
  const suggestedBeats = defaultBeats(n);
  const linesBlock = scene.lines
    .map((l, idx) => `${idx}: [${l.speaker}] ${stripFurigana(l.ja)} | ${l.zh}`)
    .join('\n');

  return [
    '你是资深日本杂志水彩插画艺术总监与摄影分镜师。请为下面的日语听力场景策划恰好 4 格水彩故事分镜脚本（f1, f2, f3, f4）。',
    '',
    `场景 ID：${scene.id}`,
    `类型：${scene.kind || 'dialogue'} | 等级：${scene.level} | 总句数：${n}（行号 0..${n - 1}）`,
    `标题：${stripFurigana(scene.title)}（${scene.titleZh}）`,
    '完整台词：',
    linesBlock,
    '',
    '硬性 JSON 结构与校验要求：',
    '1. 返回 JSON 对象：`{ "frames": [ { "fromLine": 0, "caption": "四字标题", "alt": "18-45字中文画面描述", "prompt": "English scene description...", "motionPrompt": "Gentle seamless ambient animation..." }, ... ] }`，数组长度必须严格为 **4**。',
    `2. **fromLine 严格单调递增**：第 1 格必须为 \`0\`，随后三格必须满足 \`0 < f2 < f3 < f4 <= ${n - 1}\`（推荐对应剧情节拍：\`[${suggestedBeats.join(', ')}]\`），贴合真实情节转折。`,
    '3. **caption**：4 个汉字以内精准概括这一幕（如 `清晨启程`、`深入沟通`、`暖心收尾`）。',
    '4. **alt**：18–45 字自然中文无障碍画面描述（禁止在汉字后加括号注音）。',
    '5. **prompt（英文，每条 95–220 字符）**：',
    '   - 具体描述现代日本生活插画水彩画面，契合该节拍台词与人物心境，说明环境、光线、配色与景别。',
    '   - **4 格景别/机位/视角必须彼此有明显变化**（例如远景建筑/环境 → 中景人物互动 → 近景器物特写 → 温暖收尾景别），绝不能 4 格画成同构图重复街道/办公室。',
    '   - **必须满幅无白边**：明确让画面主体、木质地板/桌面/天空/建筑/植物延伸充满四条画布边缘（full-bleed extending off all four borders）。',
    '   - **只写正面可见元素，绝不在 prompt 中写否定词**（禁止出现 `no text`, `no sign`, `without ...`, `zero ...` 等字眼）；同时避免选择需要招牌、灯笼、海报、文字看板、电子大屏、多面镜子倒影的画面构图（用纯净木墙、素雅百叶窗、自然植物、纯色屏风、素面器皿替代）。',
    '6. **motionPrompt（英文）**：固定格式描述轻柔自然环境微动（如蒸汽袅袅、树叶微曳、光斑轻晃、窗外云影/街景微移、茶水轻漾），并以 `completely locked static camera, no sudden cuts, no text.` 结尾。',
    '',
    '只输出纯 JSON 对象，不要输出 Markdown 代码块或任何额外说明。',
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

function parseJsonObject(text) {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

function validateAndNormalizeSpec(parsed, scene) {
  const frames = parsed?.frames;
  if (!Array.isArray(frames) || frames.length !== 4) {
    throw new Error('frames must be an array of length 4');
  }

  const normalized = [];
  let prevLine = -1;
  for (let i = 0; i < 4; i++) {
    const f = frames[i];
    if (!f || typeof f !== 'object') {
      throw new Error(`frame ${i} is not object`);
    }
    const fromLine = i === 0 ? 0 : Number(f.fromLine);
    if (!Number.isInteger(fromLine) || fromLine < 0 || fromLine >= scene.lines.length) {
      throw new Error(`frame ${i} invalid fromLine: ${f.fromLine}`);
    }
    if (i > 0 && fromLine <= prevLine) {
      throw new Error(`frame ${i} fromLine ${fromLine} not strictly greater than ${prevLine}`);
    }
    prevLine = fromLine;

    const caption = String(f.caption || '').replace(/\s+/g, '').trim().slice(0, 12);
    const alt = sanitizeAlt(f.alt);
    const prompt = sanitizePositivePrompt(f.prompt);
    let motionPrompt = String(f.motionPrompt || '').replace(/\s+/g, ' ').trim();

    if (!caption || caption.length < 2) throw new Error(`frame ${i} missing caption`);
    if (!alt || alt.length < 12) throw new Error(`frame ${i} alt too short`);
    if (!prompt || prompt.length < 80) throw new Error(`frame ${i} prompt too short (${prompt.length})`);
    if (!motionPrompt || motionPrompt.length < 55) {
      throw new Error(`frame ${i} motionPrompt too short`);
    }
    if (!/locked static camera/i.test(motionPrompt)) {
      motionPrompt = `${motionPrompt.replace(/[.。]+$/, '')}, completely locked static camera, no sudden cuts, no text.`;
    }

    normalized.push({
      id: FRAME_IDS[i],
      fromLine,
      caption,
      alt,
      prompt,
      motionPrompt,
    });
  }

  return { frames: normalized };
}

async function generateSceneSpec(scene) {
  const prompt = buildPrompt(scene);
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
            temperature: 0.35,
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
      if (!rawText) throw new Error(`Empty response (${model})`);

      const parsed = parseJsonObject(rawText);
      return validateAndNormalizeSpec(parsed, scene);
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const backoff = Math.min((attempt + 1) * 2000, 10_000) + Math.random() * 600;
      console.warn(`[${scene.id}] attempt ${attempt + 1} (${model}) failed: ${err?.message || err}`);
      await sleep(backoff);
    }
  }
  throw new Error(`Spec generation failed for ${scene.id}: ${lastErr?.message || lastErr}`);
}

async function main() {
  const scenarios = JSON.parse(readFileSync(SCENARIOS_PATH, 'utf8'));
  const manualIds = getManualBlindIds();
  const existingSpecs = existsSync(OUT_SPECS_PATH)
    ? JSON.parse(readFileSync(OUT_SPECS_PATH, 'utf8'))
    : {};

  const targets = scenarios.filter((sc) => {
    if (manualIds.has(sc.id)) return false;
    if (ONLY_SET && !ONLY_SET.has(sc.id)) return false;
    if (!FORCE && existingSpecs[sc.id]) return false;
    return true;
  });

  console.log(
    `已有内置精选 ${manualIds.size} 个，已有自动策划 ${Object.keys(existingSpecs).length} 个，本次待策划 ${targets.length} 个（concurrency=${CONCURRENCY}）`,
  );

  if (DRY_RUN || targets.length === 0) {
    return;
  }

  if (!isVertexConfigured()) {
    throw new Error('Vertex AI Proxy 未配置（检查 .env.local）');
  }

  mkdirSync(dirname(OUT_SPECS_PATH), { recursive: true });

  const updated = { ...existingSpecs };
  const failures = [];
  let cursor = 0;
  let completed = 0;

  async function worker() {
    while (cursor < targets.length) {
      const idx = cursor++;
      const sc = targets[idx];
      try {
        const spec = await generateSceneSpec(sc);
        updated[sc.id] = spec;
        completed++;
        if (completed % 10 === 0 || completed === targets.length) {
          console.log(`  ✓ 策划进度 ${completed}/${targets.length}（最新：${sc.id}）`);
        }
      } catch (err) {
        failures.push(`${sc.id}: ${err?.message || err}`);
        console.error(`  ✗ ${sc.id}: ${err?.message || err}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker()));

  // 按 scenarios.json 顺序写出，保持 diff 干净稳定
  const ordered = {};
  for (const sc of scenarios) {
    if (updated[sc.id]) {
      ordered[sc.id] = updated[sc.id];
    }
  }
  writeFileSync(OUT_SPECS_PATH, `${JSON.stringify(ordered, null, 2)}\n`, 'utf8');

  console.log(
    `已保存 ${Object.keys(ordered).length} 个场景分镜脚本至 scripts/data/blind-media-specs.json`,
  );

  if (failures.length) {
    throw new Error(`有 ${failures.length} 个场景策划失败：\n${failures.join('\n')}`);
  }
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
