#!/usr/bin/env node
/**
 * 核对全站语料对 JLPT Sensei N5（84）/ N4（132）/ N3（182）/ N2（197）/ N1（253）共 848 项语法点的真实覆盖。
 *
 * 用法：
 *   node scripts/check-grammar-coverage.mjs             # 仅输出统计与缺失检查
 *   node scripts/check-grammar-coverage.mjs --write-doc # 同时生成 docs/grammar-coverage.md 对照清单
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMatchers } from './lib/grammar-matchers.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const grammarData = JSON.parse(readFileSync(join(root, 'scripts/data/jlpt-grammar.json'), 'utf8'));
const scenarios = JSON.parse(readFileSync(join(root, 'src/data/scenarios.json'), 'utf8'));

const strip = (s) => s.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '$1');
const lines = scenarios.flatMap((sc) =>
  sc.lines.map((l) => ({
    sceneId: sc.id,
    lineId: l.id,
    ref: `${sc.id}/${l.id}`,
    text: strip(l.ja),
  })),
);

const matchers = buildMatchers(grammarData);

const results = {};
let totalItems = 0;
let totalHit = 0;
const misses = [];

const LEVELS = [
  { key: 'n5', label: 'N5' },
  { key: 'n4', label: 'N4' },
  { key: 'n3', label: 'N3' },
  { key: 'n2', label: 'N2' },
  { key: 'n1', label: 'N1' },
];

for (const { key: level } of LEVELS) {
  results[level] = [];
  for (const m of matchers) {
    if (m.level !== level.toUpperCase()) continue;
    const match = lines.find((l) => m.re.test(l.text));
    totalItems += 1;
    const item = { num: m.num, jp: m.jp, en: m.en };
    if (match) {
      totalHit += 1;
      results[level].push({ ...item, hit: match });
    } else {
      misses.push({ level, ...item });
      results[level].push({ ...item, hit: null });
    }
  }
}

for (const { key: level } of LEVELS) {
  const hitCount = results[level].filter((r) => r.hit).length;
  console.log(`${level.toUpperCase()}: ${hitCount}/${results[level].length}`);
}
console.log(`TOTAL: ${totalHit}/${totalItems} (${((totalHit / totalItems) * 100).toFixed(1)}%)`);

if (misses.length) {
  console.error('\nMissing items:');
  for (const m of misses) {
    console.error(`- [${m.level.toUpperCase()} #${m.num}] ${m.jp} (${m.en})`);
  }
  process.exitCode = 1;
}

if (process.argv.includes('--write-doc') && misses.length === 0) {
  const md = [
    '# JLPT N5–N1 全五级语法覆盖对照表',
    '',
    '本表以 [JLPT Sensei](https://jlptsensei.com/) 公开整理的 N5（84 项）、N4（132 项）、N3（182 项）、N2（197 项）、N1（253 项）共 **848 项完整语法目录** 为对照基准，由 `node scripts/check-grammar-coverage.mjs --write-doc` 对 [scenarios.json](../src/data/scenarios.json) 逐句扫描生成。',
    '',
    `当前状态：**${totalHit} / ${totalItems}（${((totalHit / totalItems) * 100).toFixed(1)}%）命中** · 覆盖全站 ${scenarios.length} 个场景 / ${lines.length} 句（每条均绑定至少一条真实原句）。`,
    '',
  ];

  for (const { key: level, label } of LEVELS) {
    md.push(`## JLPT ${label}（${results[level].length}/${results[level].length}）`);
    md.push('');
    md.push('| # | 语法点 | 含义 | 命中场景/句号 | 真实原句示例 |');
    md.push('| --- | --- | --- | --- | --- |');
    for (const r of results[level]) {
      const jpSafe = r.jp.replace(/\|/g, '\\|');
      const enSafe = r.en.replace(/\|/g, '\\|');
      const textSafe = r.hit.text.replace(/\|/g, '\\|');
      md.push(`| ${r.num} | ${jpSafe} | ${enSafe} | \`${r.hit.ref}\` | ${textSafe} |`);
    }
    md.push('');
  }

  writeFileSync(join(root, 'docs/grammar-coverage.md'), `${md.join('\n')}\n`, 'utf8');
  console.log('已生成 docs/grammar-coverage.md');
}
