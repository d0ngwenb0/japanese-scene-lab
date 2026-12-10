#!/usr/bin/env node
/**
 * 用 Vertex AI 把 scripts/data/jlpt-grammar.json 里每条语法点的英文释义翻译成中文，
 * 写入每个条目的 `zh` 字段（供打印讲义「语法」栏显示中文）。
 *
 * 用法：node scripts/translate-grammar-zh.mjs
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
const pending = [];
for (const lv of LEVELS) {
  for (const it of grammarData[lv]) {
    if (!it.zh) pending.push({ level: lv, num: it.num, jp: it.jp, en: it.en });
  }
}

if (!pending.length) {
  console.log('所有条目已含 zh，跳过。');
  process.exit(0);
}

const CHUNK = 80;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function translateChunk(chunk) {
  const itemsJson = JSON.stringify(
    chunk.map((it) => ({ jp: it.jp, en: it.en })),
  );
  const prompt = [
    '你是日语语法讲义译者。把下面每个日语语法点的英文释义，翻译成简洁、准确的中文释义（面向中文日语学习者）。规则：',
    '1. 保持简短，通常 6~14 个字，必要时可用括号补充语体/语气。',
    '2. 英文里的 "~" 占位符，翻译时保留为 "～"。',
    '3. 只返回一个 JSON 数组，长度与条目数一致，每个元素是对应条目的中文释义字符串；不要任何多余文字、解释或 markdown。',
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
      return arr.map((s) => String(s).trim());
    } catch (err) {
      if (attempt === 3) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw new Error('unreachable');
}

const zhByKey = new Map();
let offset = 0;
while (offset < pending.length) {
  const chunk = pending.slice(offset, offset + CHUNK);
  const zh = await translateChunk(chunk);
  chunk.forEach((it, i) => {
    zhByKey.set(`${it.level}#${it.num}`, zh[i].trim());
  });
  offset += chunk.length;
  console.log(`已翻译 ${offset}/${pending.length}`);
  await sleep(400);
}

for (const lv of LEVELS) {
  for (const it of grammarData[lv]) {
    const zh = zhByKey.get(`${lv}#${it.num}`);
    if (zh) it.zh = zh;
  }
}

writeFileSync(grammarPath, `${JSON.stringify(grammarData, null, 2)}\n`, 'utf8');
console.log(`已写入 zh：共 ${pending.length} 条`);
