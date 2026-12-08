#!/usr/bin/env node
/**
 * 批量补充 src/data/glossary.json 中涉及「て形」词条的语法作用说明。
 *
 * 使用 Vertex AI Proxy（GCP Free Credit），保留已有语境释义，明确点明「て形」在当前句中所起的具体语法作用；
 * 若某个 entry key 被多个句子共享，自动拆分生成独立 `#N` key 避免互相覆盖。
 *
 * 用法：
 *   node scripts/enrich-te-glossary.mjs
 *   node scripts/enrich-te-glossary.mjs --all        # 强制重写所有て形候选，不仅限于未标注语法作用的词条
 *   node scripts/enrich-te-glossary.mjs --dry-run    # 仅统计候选，不调用 API 或写盘
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isVertexConfigured, vertexGenerateContent } from './lib/vertex.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GLOSSARY_PATH = join(ROOT, 'src/data/glossary.json');

// ── 加载 .env.local ──────────────────────────────────────────────────────────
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

const ARGS = new Set(process.argv.slice(2));
const FORCE_ALL = ARGS.has('--all');
const DRY_RUN = ARGS.has('--dry-run');

const MODELS = ['gemini-4-hydrogen', 'gemini-4-argon'];
const BATCH_SIZE = 25;
const CONCURRENCY = 6;
const MAX_RETRIES = 3;

const NON_TE_EXCLUDES = new Set([
  'さて', '全て', 'すべて', 'まるで', 'すでに', 'あとで', '後で', 'ところで',
  'それで', 'だって', 'どういたしまして', '初めまして', 'はじめまして', 'まして',
  'お陰で', 'おかげで', 'せいで', 'まで', 'だけで', 'なんで', 'なぜ',
  'ここで', 'そこで', 'あそこで', 'どこで', 'いつでも', 'なんでも',
  'それでも', 'それでいて', 'なんて', 'って', 'にて', 'ので', 'んで',
  'とても', 'かえって', '却って', 'よって',
]);

/**
 * 判断某个词条 Span 是否属于て形候选，并返回分类标签或 null。
 */
function classifyTeCandidate(surface, entry) {
  if (!surface || !entry) return null;
  if (NON_TE_EXCLUDES.has(surface)) return null;

  const p = entry.p || '';
  const l = entry.l || '';
  const z = entry.z || '';

  // 1. 动词 / 敬语 / 表达 て形
  if (
    ['動', '敬語', '表現'].includes(p) &&
    /[てで]$/.test(surface) &&
    (
      (l && l !== surface && !/[てで]$/.test(l)) ||
      /(って|んで|いて|いで|して|きて|えて|けて|げて|せて|ねて|べて|めて|れて|みて|おいて|くれて|あげて|もらって|しまって|まして|ないで|なくて|ていて|てきて|てみて|ておいて)$/.test(surface)
    )
  ) {
    return 'verbTe';
  }

  // 2. 形容词て形（くて / なくて / で）
  if (
    p === '形' &&
    /(くて|なくて|で)$/.test(surface) &&
    (l !== surface || /(くて|なくて)$/.test(surface))
  ) {
    return 'adjTe';
  }

  // 3. 接续助词 て / 中顿・原因助词 で
  if (p === '助' && surface === 'て') {
    return 'particleTe';
  }
  if (
    p === '助' &&
    surface === 'で' &&
    /(中顿|并列|连用|て形|断定|原因|接续|衔接|因为|表示状态)/.test(z) &&
    !/(地点|场所|工具|手段|材料|方式|范围|期限|金额|合计|人数|价格)/.test(z)
  ) {
    return 'naCopulaDe';
  }

  // 4. 复合 〜て 表达（ている / てある / ていく / てくる / ておく / てみる / てしまう / 授受 / ても / ては / ないで等）
  if (
    ['表現', '動', '敬語'].includes(p) &&
    /(てい|てお|てみ|てしま|てく|てあ|てくれ|てあげ|てもら|てくだ|てほし|てから|ても|ては|てばかり|てこそ|てまで|てすら|ないで|なくて|んでい|んでお|んでみ|んでしま|んでく|んでくれ|んでもら|んでくだ)/.test(surface) &&
    !/[てで]$/.test(surface)
  ) {
    return 'compoundTe';
  }

  return null;
}

/**
 * 判断现有中文释义是否已经明确点出了「て形」在此句中的语法作用。
 */
function hasExplicitTeRole(gloss) {
  if (!gloss) return false;
  return /((?:て|で|くて|なくて)(?:形|型|中顿|接续|连接|连用|表)|(?:〜|～)(?:て|で|んで|ないで|くて|なくて)|接续助词[：:]?「?[てで]|授受补助动词)/.test(gloss);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function buildPrompt(batch) {
  const payload = batch.map((item) => ({
    id: String(item.id),
    sentence: item.sentence,
    target: item.surface,
    reading: item.entry.r || item.surface,
    pos: item.entry.p || '',
    lemma: item.entry.l || '',
    category: item.category,
    currentGloss: item.entry.z || '',
  }));

  return [
    '你是资深日语教师与词典编辑。请为下面日语例句中涉及「て形」（包括动词て形、形容词くて/なくて、名词/な形容词+で中顿/原因、接续助词て，以及〜ていく/てくる/ている/てある/ておく/てみる/てしまう/てあげる・くれる・もらう/てください/ても/ては/ないで等）的词条补充“て形在该句中所起的具体语法作用”。',
    '',
    '要求：',
    '1. 保留 `currentGloss` 的准确语境译义，不丢失场景语气或引申义，也不编造原句没有的信息。',
    '2. 在释义中用简洁自然的简体中文（16–44 字为宜）明确指出「て形」在这里的具体语法作用，例如：',
    '   - 动词て形：`て形表动作先后继起「…」` / `て形表方式手段「…」` / `て形表原因理由「…」` / `て形表并列列举「…」` / `て形表状态伴随「…」` / `て形表委婉请求「…」` / `て形连接后续补助动词…「…」`',
    '   - 形容词くて/なくて：`い形容词て形表并列累加「…」` / `い形容词て形表原因理由「…」`',
    '   - 名词/な形容词+で：`で（て形）表中顿并列「…」` / `で（て形）表原因「…」`',
    '   - 接续助词て：`接续助词て连接前后，表…「…」`',
    '   - 复合て形表达：`「〜ている」表动作持续/结果状态「…」` / `「〜ておく」表事先准备「…」` / `「〜てみる」表尝试「…」` / `「〜てしまう」表彻底完成/遗憾「…」` / `「〜ていく」表趋势延续「…」` / `「〜てくる」表变化渐显/由来「…」` / `「〜てくれる/あげる/もらう」て形+授受补助动词表…「…」` / `「〜ても」て形+も表让步「…」` / `「〜ては」て形+は表触发消极后果「…」` / `「〜ないで/なくて」否定て形表未做某事的伴随状态/原因「…」`',
    '3. 若某一项实际上并非「て形」或「〜て」相关语法（如固定副词、纯格助词/提示助词、与て形无关的偶合词），请返回 `null` 以便保持原词条不变。',
    '4. 禁止在汉字后用括号夹注假名，不要输出 Markdown 代码块或额外解释，只返回 JSON 对象 `{ "<id>": "<新中文释义或null>" }`。',
    '',
    '待处理条目：',
    JSON.stringify(payload, null, 2),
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

function parseJsonResponse(text) {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

async function callBatchWithRetry(batch, batchIdx) {
  const prompt = buildPrompt(batch);
  let lastErr;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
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
        throw new Error(`HTTP ${res.status} on batch ${batchIdx} (${model}): ${detail}`);
      }
      const payload = await res.json();
      const rawText = extractTextFromVertex(payload);
      if (!rawText) {
        throw new Error(`Empty Vertex response on batch ${batchIdx} (${model})`);
      }
      const parsed = parseJsonResponse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`Unexpected JSON root type on batch ${batchIdx}`);
      }
      return parsed;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const backoff = 1200 * (attempt + 1);
      console.warn(
        `[batch ${batchIdx}] attempt ${attempt + 1} (${model}) failed: ${err?.message || err}. Retrying in ${backoff}ms...`
      );
      await sleep(backoff);
    }
  }
  throw lastErr;
}

function sanitizeGloss(val) {
  if (val === null) return null;
  if (typeof val !== 'string') return undefined;
  const trimmed = val.replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length > 85) return undefined;
  if (trimmed.includes('```') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return undefined;
  }
  return trimmed;
}

async function main() {
  const glossary = JSON.parse(readFileSync(GLOSSARY_PATH, 'utf8'));
  const { entries, spans } = glossary;

  if (!entries || !spans) {
    throw new Error('Invalid src/data/glossary.json structure');
  }

  // 统计每个 entry key 在所有 spans 中的引用次数
  const keyRefs = new Map();
  for (const spanList of Object.values(spans)) {
    for (const [, , key] of spanList) {
      keyRefs.set(key, (keyRefs.get(key) || 0) + 1);
    }
  }

  // 追踪 baseKey 最大后缀，确保拆分共享 key 时永不冲突
  const maxSuffixByBase = new Map();
  for (const key of Object.keys(entries)) {
    const match = key.match(/^(.*)#(\d+)$/);
    const base = match ? match[1] : key;
    const num = match ? Number(match[2]) : 1;
    const prev = maxSuffixByBase.get(base) || 1;
    if (num > prev) maxSuffixByBase.set(base, num);
  }

  function allocateFreshKey(existingKey) {
    const base = existingKey.replace(/#\d+$/, '');
    const nextNum = (maxSuffixByBase.get(base) || 1) + 1;
    maxSuffixByBase.set(base, nextNum);
    return `${base}#${nextNum}`;
  }

  const allCandidates = [];
  const toEnrich = [];
  const countsByCat = {
    verbTe: 0,
    adjTe: 0,
    particleTe: 0,
    naCopulaDe: 0,
    compoundTe: 0,
  };
  let alreadyHasRoleCount = 0;

  for (const [sentence, spanList] of Object.entries(spans)) {
    for (let spanIdx = 0; spanIdx < spanList.length; spanIdx++) {
      const [start, end, key] = spanList[spanIdx];
      const entry = entries[key];
      if (!entry) continue;
      const surface = sentence.slice(start, end);
      const category = classifyTeCandidate(surface, entry);
      if (!category) continue;

      countsByCat[category]++;
      const candidate = {
        id: allCandidates.length,
        sentence,
        spanIdx,
        start,
        end,
        key,
        surface,
        entry,
        category,
      };
      allCandidates.push(candidate);

      if (!FORCE_ALL && hasExplicitTeRole(entry.z)) {
        alreadyHasRoleCount++;
      } else {
        toEnrich.push(candidate);
      }
    }
  }

  console.log(
    `Scanned ${Object.keys(spans).length} sentences: ${allCandidates.length} て形 candidates`,
    countsByCat
  );
  console.log(
    `Already explicit: ${alreadyHasRoleCount}, queued for enrichment: ${toEnrich.length}`
  );

  if (DRY_RUN || toEnrich.length === 0) {
    return;
  }

  if (!isVertexConfigured()) {
    throw new Error('Vertex proxy is not configured in environment/.env.local');
  }

  const batches = [];
  for (let i = 0; i < toEnrich.length; i += BATCH_SIZE) {
    batches.push(toEnrich.slice(i, i + BATCH_SIZE));
  }

  console.log(
    `Running ${batches.length} batches (batchSize=${BATCH_SIZE}, concurrency=${CONCURRENCY})...`
  );

  const results = new Map(); // id -> gloss | null
  let nextBatchIdx = 0;
  let failedBatches = 0;

  async function worker() {
    while (nextBatchIdx < batches.length) {
      const idx = nextBatchIdx++;
      const batch = batches[idx];
      try {
        const parsed = await callBatchWithRetry(batch, idx + 1);
        for (const item of batch) {
          const val = parsed[String(item.id)];
          if (val !== undefined) {
            const sanitized = sanitizeGloss(val);
            if (sanitized !== undefined) {
              results.set(item.id, sanitized);
            }
          }
        }
        console.log(
          `[batch ${idx + 1}/${batches.length}] done (${Object.keys(parsed).length} keys)`
        );
      } catch (err) {
        failedBatches++;
        console.error(`[batch ${idx + 1}/${batches.length}] FAILED: ${err?.message || err}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  let updatedCount = 0;
  let splitKeyCount = 0;
  let skippedNullCount = 0;
  let missingResultCount = 0;

  for (const item of toEnrich) {
    if (!results.has(item.id)) {
      missingResultCount++;
      continue;
    }
    const newGloss = results.get(item.id);
    if (newGloss === null) {
      skippedNullCount++;
      continue;
    }

    const oldKey = item.key;
    const refs = keyRefs.get(oldKey) || 1;
    if (refs > 1) {
      // 共享 key：为当前句单独拆出新 key，避免污染其他句子
      const newKey = allocateFreshKey(oldKey);
      entries[newKey] = { ...entries[oldKey], z: newGloss };
      spans[item.sentence][item.spanIdx][2] = newKey;
      keyRefs.set(oldKey, refs - 1);
      keyRefs.set(newKey, 1);
      splitKeyCount++;
      updatedCount++;
    } else {
      entries[oldKey] = { ...entries[oldKey], z: newGloss };
      updatedCount++;
    }
  }

  // 按 key 排序保持输出稳定
  const sortedEntries = {};
  for (const k of Object.keys(entries).sort()) {
    sortedEntries[k] = entries[k];
  }

  writeFileSync(
    GLOSSARY_PATH,
    `${JSON.stringify({ entries: sortedEntries, spans }, null, 2)}\n`,
    'utf8'
  );

  console.log('Enrichment complete:', {
    totalCandidates: allCandidates.length,
    queued: toEnrich.length,
    updated: updatedCount,
    splitSharedKeys: splitKeyCount,
    skippedNull: skippedNullCount,
    missingResult: missingResultCount,
    failedBatches,
  });

  if (failedBatches > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
