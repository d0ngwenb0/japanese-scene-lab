#!/usr/bin/env node
/**
 * 语料巡检的机械检查（对应 docs/corpus-review.md 第 5 节第 1 步）。
 *
 * 只做能可靠自动判定的部分：
 *   E4 中文译文里出现未加引号的假名
 *   E5 数量词/日期读音命中已知错误白名单
 *   E6 日文正文含多余分词空格
 *   E7 场景句数或短文段数超出规定范围（对话 5–8 句；短文 5–6 段；JLPT 4–12 句）
 *   E8 敬语红线（误用/二重敬语/语体割裂）
 *   E9 数字+量词未整体包裹在同一注音花括号内（如 2{人|ふたり} 应为 {2人|ふたり}）
 *   E10 熟字训/当て字被空格误拆（如 {大丈夫|だい じょう ぶ} 应为 {大丈夫|だいじょうぶ}）
 *   W1 跨场景实质重复台词（≥12 字，需人工判定为 B 类）
 *   W2 中文相同但日文不同的台词（疑似复制）
 *   W3 句末缺标点或单句逗号过多（影响 TTS 韵律）
 *
 * 错误（E）返回 1；警告（W）只提示，不阻塞。
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scenarios = JSON.parse(readFileSync(join(root, 'src/data/scenarios.json'), 'utf8'));

const strip = (text) => text.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '$1');
const toKana = (text) => text.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '$2');
const squash = (text) => strip(text).replace(/\s/g, '');
const kana = /[\u3040-\u30ff]/;
// 中文里允许用「」『』引用日语词
const removeQuotedJa = (text) => text.replace(/「[^」]*」/g, '').replace(/『[^』]*』/g, '');

if (process.argv.includes('--kana')) {
  for (const scene of scenarios) {
    console.log(`\n=== ${scene.id} ===`);
    console.log(`T: ${strip(scene.title)}\n   ${toKana(scene.title)}`);
    for (const line of scene.lines) {
      console.log(`${line.id}: ${strip(line.ja)}\n    ${toKana(line.ja)}`);
    }
    if (scene.jlpt) {
      console.log(`Q: ${strip(scene.jlpt.question)}\n   ${toKana(scene.jlpt.question)}`);
      scene.jlpt.options.forEach((o, i) => console.log(`O${i}: ${strip(o)} -> ${toKana(o)}`));
    }
  }
  process.exit(0);
}

const errors = [];
const warnings = [];

// E5：已知必须读成某音的写法
const READING_RULES = {
  一階: 'いっかい',
  二階: 'にかい',
  三階: 'さんがい',
  六階: 'ろっかい',
  四時: 'よじ',
  七時: 'しちじ',
  九時: 'くじ',
  二十歳: 'はたち',
  一人: 'ひとり',
  二人: 'ふたり',
  二日: 'ふつか',
  三日: 'みっか',
  四日: 'よっか',
  五日: 'いつか',
  六日: 'むいか',
  七日: 'なのか',
  八日: 'ようか',
  九日: 'ここのか',
  十日: 'とおか',
  十四日: 'じゅうよっか',
  二十日: 'はつか',
  二十四日: 'にじゅうよっか',
  三百: 'さんびゃく',
  六百: 'ろっぴゃく',
  八百: 'はっぴゃく',
  三千: 'さんぜん',
  八千: 'はっせん',
  土産: 'みやげ',
  風邪: 'かぜ',
};

// E5b：带送假名的常见易错读音（检查 {漢字|かんじ} + 紧随的送假名；避免对可能形等合法多读规则误判）
const OKURIGANA_RULES = [
  { surface: '膨', next: /^ら/, expected: 'ふく' },
  { surface: '少', next: /^な/, expected: 'すく' },
  { surface: '少', next: /^し/, expected: 'すこ' },
  { surface: '行', next: /^っ/, expected: 'い' },
  { surface: '入', next: /^っ/, expected: 'はい' },
  { surface: '開', next: /^け/, expected: 'あ' },
  { surface: '閉', next: /^め/, expected: 'し' },
  { surface: '出', next: /^[すしせ]/, expected: 'だ' },
  { surface: '出', next: /^[てたる]/, expected: 'で' },
  { surface: '何', next: /^(?:だ|です|で|と|の)/, expected: 'なん' },
];

// E10：熟字训 / 当て字应整词注音、不用空格拆分（仅今年在「ことし」读音下适用，排除「こん ねん ど」）
const JUKUJIKUN_NO_SPLIT = new Set([
  '今日', '昨日', '明日', '今朝', '大人', '一人', '二人', '友達',
  '上手', '下手', '田舎', '土産', '風邪', '時計', '部屋', '眼鏡',
  '二十歳', '大丈夫', '真面目', '冗談', '一昨日', '明後日', '素敵', '姉弟', '心地',
]);
const MISALIGNED_MONO_RUBY = new Map([
  ['間違', 'まち が'],
  ['芝居', 'し ばい'],
]);
const DIGIT_COUNTER_UNWRAPPED_RE = /[0-9０-９,]+(?:つ|\{(?:人|日|分|時|円|円玉|番|冊|枚|名|食|年)\|)/;
const removeFuriganaTags = (text) => text.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '');

// E8：常见敬语误用、二重敬语与语体割裂红线（真实服务业高频的「〜になります」打工敬语已放开，不再拦截）
const KEIGO_RULES = [
  {
    re: /(?:の?(?:拝見|頂戴|拝受|拝聴)[を]?お願)/,
    reason: '谦让语名词不应接「をお願いします」（主客错位，应用「〜を拝見いたします」等）',
  },
  {
    re: /(?:ご覧|お越し|お見え|お召し上がり)になられ|(?:おっしゃられ|いらっしゃられ|召し上がられ)/,
    reason: '疑似二重敬语，请改用标准尊敬语',
  },
  {
    re: /承知(?:しました|いたしました)[。、\s]*じゃあ/,
    reason: '高阶商务谦让语「承知しました」与口语「じゃあ」同句混用，语体不统一',
  },
  {
    re: /お預けして.*てもいいですか/,
    reason: '高阶谦让语「お預けして」与口语「〜てもいいですか」同句混用，建议改用「預けて」',
  },
];

// E4 / E5 / E6 / E7 + W3
for (const scene of scenarios) {
  const isPassage = scene.kind === 'passage';
  const isJlpt = scene.kind === 'jlpt';
  if (isPassage && (scene.lines.length < 5 || scene.lines.length > 6)) {
    errors.push(`E7 ${scene.id}: 短文段数应为 5–6 段（当前 ${scene.lines.length} 段）`);
  } else if (isJlpt && (scene.lines.length < 4 || scene.lines.length > 12)) {
    errors.push(`E7 ${scene.id}: JLPT 听力句数应为 4–12 句（当前 ${scene.lines.length} 句）`);
  } else if (!isPassage && !isJlpt && (scene.lines.length < 5 || scene.lines.length > 8)) {
    errors.push(`E7 ${scene.id}: 对话句数应为 5–8 句（当前 ${scene.lines.length} 句）`);
  }
  if (kana.test(removeQuotedJa(scene.titleZh ?? ''))) {
    errors.push(`E4 ${scene.id}/titleZh: 中文标题里有未加「」的假名 → ${scene.titleZh}`);
  }
  if (scene.jlpt?.questionZh && kana.test(removeQuotedJa(scene.jlpt.questionZh))) {
    errors.push(`E4 ${scene.id}/jlpt.questionZh: 中文里有未加「」的假名 → ${scene.jlpt.questionZh}`);
  }
  if (scene.jlpt?.explanation) {
    const cleanExpl = removeQuotedJa(scene.jlpt.explanation).replace(/・/g, '');
    if (kana.test(cleanExpl)) {
      errors.push(`E4 ${scene.id}/jlpt.explanation: 题目解析里有未加「」的假名 → ${scene.jlpt.explanation}`);
    }
    if (/[0-9０-９]\s*時|(?:月|火|水|木|金|土|日)曜日/.test(cleanExpl)) {
      errors.push(`E4 ${scene.id}/jlpt.explanation: 题目解析里存在未加「」的日语时刻或星期写法 → ${scene.jlpt.explanation}`);
    }
  }
  for (const line of scene.lines) {
    const plain = strip(line.ja).trim();
    if (kana.test(removeQuotedJa(line.zh))) {
      errors.push(`E4 ${scene.id}/${line.id}: 中文里有未加「」的假名 → ${line.zh}`);
    }
    if (!/[。？！…]$/.test(plain)) {
      warnings.push(`W3 ${scene.id}/${line.id}: 句末缺少标点（。/？/！/…），可能影响 TTS 语调收束`);
    }
    if ((plain.match(/、/g) || []).length >= 4) {
      warnings.push(`W3 ${scene.id}/${line.id}: 单句逗号过多（≥4 处），可能导致 TTS 停顿破碎`);
    }
  }
  const texts = [
    { where: `${scene.id}/title`, ja: scene.title },
    ...scene.lines.map((line) => ({ where: `${scene.id}/${line.id}`, ja: line.ja })),
    ...(scene.jlpt
      ? [
          { where: `${scene.id}/jlpt.question`, ja: scene.jlpt.question },
          ...scene.jlpt.options.map((opt, idx) => ({ where: `${scene.id}/jlpt.options[${idx}]`, ja: opt })),
        ]
      : []),
  ];
  for (const { where, ja } of texts) {
    if (!where.endsWith('/title') && /\s/.test(strip(ja))) {
      errors.push(`E6 ${where}: 日文正文含多余空格 → ${strip(ja)}`);
    }
    const plainText = strip(ja);
    for (const rule of KEIGO_RULES) {
      if (rule.re.test(plainText)) {
        errors.push(`E8 ${where}: ${rule.reason} → ${plainText}`);
      }
    }
    if (DIGIT_COUNTER_UNWRAPPED_RE.test(removeFuriganaTags(ja)) || /[0-9０-９,]+\{(?:人|日|分|時|円|円玉|番|冊|枚|名|食|年)\|/.test(ja)) {
      errors.push(`E9 ${where}: 数字与量词未整体包入注音花括号（如 2{人|ふたり} 应为 {2人|ふたり}） → ${ja}`);
    }
    if (plainText.includes('貸り')) {
      errors.push(`E5 ${where}: 「貸り」为错别字（借入应用「借り」） → ${plainText}`);
    }
    if (/本日\{中\|([^}]+)\}/.test(ja) && RegExp.$1 !== 'じゅう') {
      errors.push(`E5 ${where}: 本日中 应读 じゅう，实际标注 ${RegExp.$1}`);
    }
    if (/仕事\{帰\|([^}]+)\}り/.test(ja) && RegExp.$1 !== 'がえ') {
      errors.push(`E5 ${where}: 仕事帰り 应连浊读 がえり，实际标注 ${RegExp.$1}`);
    }
    if (/管理\{会社\|([^}]+)\}/.test(ja) && RegExp.$1.replace(/\s+/g, '') !== 'がいしゃ') {
      errors.push(`E5 ${where}: 管理会社 应连浊读 がいしゃ，实际标注 ${RegExp.$1}`);
    }
    for (const match of ja.matchAll(/\{([^{}|]+)\|([^{}|]+)\}([ぁ-んー]*)/g)) {
      const [, surface, reading, following] = match;
      const normalizedReading = reading.replace(/[\s・]+/g, '');
      if (
        /\s/.test(reading.trim()) &&
        (JUKUJIKUN_NO_SPLIT.has(surface) || (surface === '今年' && normalizedReading === 'ことし'))
      ) {
        errors.push(`E10 ${where}: 熟字训 ${surface} 不应按字拆分注音 → ${match[0]}`);
      }
      if (MISALIGNED_MONO_RUBY.get(surface) === reading.trim()) {
        errors.push(`E10 ${where}: 逐字注音音节边界错位 → ${match[0]}`);
      }
      const expected = READING_RULES[surface];
      if (expected && normalizedReading !== expected) {
        errors.push(`E5 ${where}: ${surface} 应读 ${expected}，实际标注 ${reading}`);
      }
      for (const rule of OKURIGANA_RULES) {
        if (surface === rule.surface && rule.next.test(following) && normalizedReading !== rule.expected) {
          errors.push(`E5 ${where}: ${surface}${following.slice(0, 2)} 应读 ${rule.expected}，实际标注 ${reading}`);
        }
      }
    }
  }
}

// 会话套话：不算「承载具体信息」，跨场景重复允许（见 docs/corpus-review.md 第 4 节）
const STOCK = [
  'ありがとうございます', 'ありがとうございました', 'わかりました', 'お願いします',
  '助かりました', 'すみません', 'はい', 'いいえ', 'そうですか', 'なるほど',
  '気をつけます', 'では', 'じゃあ', 'どうぞ', 'かしこまりました',
];
const substantive = (text) => {
  let rest = squash(text);
  for (const token of STOCK) rest = rest.split(token).join('');
  return rest.replace(/[、。！？…\s]/g, '').length;
};

// W1
const lineIndex = new Map();
for (const scene of scenarios) {
  for (const line of scene.lines) {
    const key = squash(line.ja);
    if (substantive(line.ja) < 8) continue;
    if (lineIndex.has(key)) {
      warnings.push(`W1 实质重复台词：${lineIndex.get(key)} = ${scene.id}/${line.id}「${strip(line.ja)}」`);
    } else {
      lineIndex.set(key, `${scene.id}/${line.id}`);
    }
  }
}

// W2
const zhIndex = new Map();
for (const scene of scenarios) {
  for (const line of scene.lines) {
    const key = line.zh.trim();
    if (key.length < 6) continue;
    if (zhIndex.has(key) && zhIndex.get(key).ja !== line.ja) {
      warnings.push(`W2 中文相同、日文不同：${zhIndex.get(key).where} = ${scene.id}/${line.id}「${key}」`);
    } else {
      zhIndex.set(key, { where: `${scene.id}/${line.id}`, ja: line.ja });
    }
  }
}

for (const warning of warnings) console.warn(`⚠ ${warning}`);
for (const error of errors) console.error(`✗ ${error}`);
console.log(
  `语料巡检：${errors.length} 个错误，${warnings.length} 个警告（${scenarios.length} 个场景）`,
);
if (errors.length) process.exitCode = 1;
