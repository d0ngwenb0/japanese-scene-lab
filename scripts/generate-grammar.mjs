#!/usr/bin/env node
/**
 * 生成 src/data/grammar.json：按场景聚合「有讲义价值」的 JLPT 语法点。
 *
 * 过滤：仅保留清洗后长度 ≥ 3 字（剔除で/か/が/から 等单字助词与基本助动词），
 *       并排除だ/です・お/ご・でしょう・だろう 等几乎每句都命中的套话。
 * 排序：先场景本级，再等级升序，同级内更长的（更具体）优先；每场景最多 14 条。
 * 输出：{ "<sceneId>": [{ "level","num","label","zh" }] }
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMatchers } from './lib/grammar-matchers.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const grammarData = JSON.parse(readFileSync(join(root, 'scripts/data/jlpt-grammar.json'), 'utf8'));
const scenarios = JSON.parse(readFileSync(join(root, 'src/data/scenarios.json'), 'utf8'));

const strip = (s) => s.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '$1');
const clean = (s) =>
  s
    .replace(/[（(][^)）]*[)）]/g, '')
    .replace(/[～〜~[\]]/g, '')
    .replace(/\s+/g, '')
    .trim();
const TRIVIAL = new Set(['だ / です', 'お / ご', 'でしょう', 'だろう']);
const LEVEL_ORDER = { N5: 0, N4: 1, N3: 2, N2: 3, N1: 4 };
const MAX_PER_SCENE = 14;

const matchers = buildMatchers(grammarData);

const out = {};
let total = 0;
for (const sc of scenarios) {
  const texts = sc.lines.map((l) => strip(l.ja));
  const sceneRank = LEVEL_ORDER[sc.level] ?? 2;
  const hits = [];
  for (const m of matchers) {
    if (clean(m.jp).length < 3 || TRIVIAL.has(m.jp)) continue;
    if (texts.some((t) => m.re.test(t))) {
      hits.push({ level: m.level, num: m.num, label: m.label, zh: m.zh });
    }
  }
  hits.sort((a, b) => {
    const aT = a.level === sc.level ? 0 : 1;
    const bT = b.level === sc.level ? 0 : 1;
    if (aT !== bT) return aT - bT;
    if (LEVEL_ORDER[a.level] !== LEVEL_ORDER[b.level]) {
      return LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level];
    }
    return clean(b.label).length - clean(a.label).length;
  });
  out[sc.id] = hits.slice(0, MAX_PER_SCENE);
  total += out[sc.id].length;
}

writeFileSync(join(root, 'src/data/grammar.json'), `${JSON.stringify(out)}\n`, 'utf8');
console.log(
  `已生成 src/data/grammar.json：${scenarios.length} 个场景，共 ${total} 条语法（平均 ${(total / scenarios.length).toFixed(1)} 条/场景）`,
);
