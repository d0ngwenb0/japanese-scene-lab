#!/usr/bin/env node
/**
 * 用 Vertex AI 为 scripts/data/jlpt-grammar.json 的每条语法点：
 *   1. 生成 `label`：干净的中文友好标签（保留日语语法点，去掉罗马字/英文元语言）；
 *   2. 直接解释并写出 `zh`：面向中文学习者的中文释义（不翻译英文，而是直接说明用法）。
 *
 * 用法：node scripts/explain-grammar-zh.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { vertexGenerateContent } from './lib/vertex.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

for (const file of ['.env.local', '.env']) {
  const envPath = join(root, file);
  if (existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // 忽略格式问题，继续用现有环境变量
    }
  }
}

const grammarPath = join(root, 'scripts/data/jlpt-grammar.json');
const grammarData = JSON.parse(readFileSync(grammarPath, 'utf8'));

const LEVELS = ['n5', 'n4', 'n3', 'n2', 'n1'];
const items = [];
for (const lv of LEVELS) {
  for (const it of grammarData[lv]) {
    items.push({ level: lv, num: it.num, jp: it.jp, en: it.en });
  }
}

const CHUNK = 60;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function explainChunk(chunk) {
  const itemsJson = JSON.stringify(chunk.map((it) => ({ jp: it.jp, en: it.en })));
  const prompt = [
    '你是面向中文日语学习者的语法讲解。下面是一批 JLPT 语法点（给出日语写法 jp 与英文参考 en）。请对每条输出两个字段：',
    '1. label：整理成干净的中文友好标签——保留日语语法点本身，去掉罗马字读音与英文，把英文元语言转成中文。',
    '   例："い-adjectives"→"い形容詞"；"な-adjectives"→"な形容詞"；"他動詞 & 自動詞（たどうし & じどうし）"→"他動詞・自動詞"；"意向形（いこうけい）"→"意志形"；像"〜てもいい"这类直接原样保留。label 里不得出现罗马字或英文。',
    '2. zh：不要翻译英文 en，而是直接用你自己的中文，简洁解释这个语法的含义与用法（面向中文学习者，通常 6~16 字，必要时加括号补充语体/语气；保留 "～" 作为接续占位）。zh 里也不得出现英文。',
    '只返回一个 JSON 数组，每个元素为 { "label": "...", "zh": "..." }，顺序与输入一致；不要任何多余文字、解释或 markdown。',
    '',
    '条目（顺序保持不变）：',
    itemsJson,
  ].join('\n');

  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await vertexGenerateContent({
        model: 'gemini-4-hydrogen',
        body: {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        },
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 200);
        throw new Error(`HTTP ${res.status}: ${detail}`);
      }
      const payload = await res.json();
      const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('no text');
      const clean = text.replace(/```json|```/g, '').trim();
      const arr = JSON.parse(clean);
      if (!Array.isArray(arr) || arr.length !== chunk.length) {
        throw new Error(`length mismatch ${arr.length} vs ${chunk.length}`);
      }
      return arr.map((o) => ({
        label: String(o?.label ?? o?.jp ?? '').trim(),
        zh: String(o?.zh ?? '').trim(),
      }));
    } catch (err) {
      if (attempt === 3) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw new Error('unreachable');
}

const byKey = new Map();
let offset = 0;
while (offset < items.length) {
  const chunk = items.slice(offset, offset + CHUNK);
  const out = await explainChunk(chunk);
  chunk.forEach((it, i) => {
    byKey.set(`${it.level}#${it.num}`, out[i]);
  });
  offset += chunk.length;
  console.log(`已解释 ${offset}/${items.length}`);
  await sleep(300);
}

for (const lv of LEVELS) {
  for (const it of grammarData[lv]) {
    const got = byKey.get(`${lv}#${it.num}`);
    if (got) {
      if (got.label) it.label = got.label;
      if (got.zh) it.zh = got.zh;
    }
  }
}

writeFileSync(grammarPath, `${JSON.stringify(grammarData, null, 2)}\n`, 'utf8');
console.log(`已写入 label + zh：共 ${items.length} 条`);
