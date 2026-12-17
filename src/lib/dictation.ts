import { getSentenceSpans } from './glossary';

const FURIGANA_TOKEN_RE = /\{([^{}|]+)\|([^{}|]+)\}/g;
const SEPARATOR_RE = /[\s、。，．,.;；:：!！?？・/／「」『』（）()【】…―—]+/;
const PUNCT_STRIP_RE = /[\s、。，．,.;；:：!！?？・/／「」『』（）()【】〜～…―—'"`]+/g;

export interface DictationToken {
  text: string;
  matched: boolean;
}

interface TextUnit {
  base: string;
  reading: string;
}

interface ParsedSentence {
  plainNorm: string;
  readingNorm: string;
  units: TextUnit[];
}

export interface DictationTarget {
  sentences: ParsedSentence[];
  wordSet: Set<string>;
  sortedWords: string[];
}

export interface DictationResult {
  tokens: DictationToken[];
  hitCount: number;
  missCount: number;
}

function kataToHira(text: string): string {
  return text.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60),
  );
}

/** 统一假名大小写、全半角与标点（保留长音符号「ー」用于外来语比对）。 */
export function normalizeDictationText(text: string): string {
  return kataToHira(text.normalize('NFKC').toLowerCase()).replace(PUNCT_STRIP_RE, '');
}

const jaWordSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('ja', { granularity: 'word' })
    : null;

function segmentWords(text: string): Array<{ segment: string; index: number }> {
  if (!text) return [];
  if (jaWordSegmenter) {
    const out: Array<{ segment: string; index: number }> = [];
    for (const part of jaWordSegmenter.segment(text)) {
      if (part.isWordLike) {
        out.push({ segment: part.segment, index: part.index });
      }
    }
    return out;
  }
  return [{ segment: text, index: 0 }];
}

function parseSentenceForDictation(ja: string): {
  parsed: ParsedSentence;
  words: string[];
} {
  let plain = '';
  let readingFull = '';
  const units: TextUnit[] = [];
  const plainCharToReading = new Map<number, string>();
  const words: string[] = [];
  let last = 0;

  const pushPlainChunk = (chunk: string) => {
    for (const ch of chunk) {
      const idx = plain.length;
      plain += ch;
      readingFull += ch;
      plainCharToReading.set(idx, ch);
      const norm = normalizeDictationText(ch);
      if (norm) {
        units.push({ base: norm, reading: norm });
      }
    }
  };

  for (const match of ja.matchAll(FURIGANA_TOKEN_RE)) {
    const matchIdx = match.index ?? 0;
    if (matchIdx > last) {
      pushPlainChunk(ja.slice(last, matchIdx));
    }

    const base = match[1];
    const parts = match[2].trim().split(/[\s・]+/).filter(Boolean);
    const reading = parts.join('');
    const baseChars = [...base];

    const normBase = normalizeDictationText(base);
    const normReading = normalizeDictationText(reading);
    if (normBase) words.push(normBase);
    if (normReading) words.push(normReading);

    if (parts.length === baseChars.length) {
      for (let i = 0; i < baseChars.length; i += 1) {
        const ch = baseChars[i];
        const part = parts[i];
        const idx = plain.length;
        plain += ch;
        readingFull += part;
        plainCharToReading.set(idx, part);
        const ub = normalizeDictationText(ch);
        const ur = normalizeDictationText(part) || ub;
        if (ub) {
          units.push({ base: ub, reading: ur });
        }
      }
    } else {
      const startIdx = plain.length;
      for (let i = 0; i < baseChars.length; i += 1) {
        plain += baseChars[i];
        plainCharToReading.set(startIdx + i, i === 0 ? reading : '');
      }
      readingFull += reading;
      if (normBase) {
        units.push({ base: normBase, reading: normReading || normBase });
      }
    }

    last = matchIdx + match[0].length;
  }

  if (last < ja.length) {
    pushPlainChunk(ja.slice(last));
  }

  const pushSliceReadings = (start: number, end: number) => {
    const surf = normalizeDictationText(plain.slice(start, end));
    if (surf) words.push(surf);
    let r = '';
    for (let i = start; i < end; i += 1) {
      r += plainCharToReading.get(i) ?? '';
    }
    const readNorm = normalizeDictationText(r);
    if (readNorm) words.push(readNorm);
  };

  // 若词汇表已就绪，优先复用词库精确分词边界；同时叠加 Intl.Segmenter 与注音表层/读音。
  const spans = getSentenceSpans(plain);
  if (spans) {
    for (const [start, end] of spans) {
      if (end > start && end <= plain.length) {
        pushSliceReadings(start, end);
      }
    }
  }

  for (const seg of segmentWords(plain)) {
    pushSliceReadings(seg.index, seg.index + seg.segment.length);
  }

  return {
    parsed: {
      plainNorm: normalizeDictationText(plain),
      readingNorm: normalizeDictationText(readingFull),
      units,
    },
    words,
  };
}

function matchesUnits(query: string, units: TextUnit[]): boolean {
  if (!query || units.length === 0) return false;

  const memo = new Map<number, boolean>();
  const matchFrom = (unitIdx: number, qOffset: number): boolean => {
    if (qOffset === query.length) return true;
    if (unitIdx >= units.length) return false;

    const key = unitIdx * (query.length + 1) + qOffset;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;

    const unit = units[unitIdx];
    let ok = false;
    if (unit.base && query.startsWith(unit.base, qOffset)) {
      ok = matchFrom(unitIdx + 1, qOffset + unit.base.length);
    }
    if (!ok && unit.reading && unit.reading !== unit.base && query.startsWith(unit.reading, qOffset)) {
      ok = matchFrom(unitIdx + 1, qOffset + unit.reading.length);
    }
    memo.set(key, ok);
    return ok;
  };

  for (let start = 0; start < units.length; start += 1) {
    memo.clear();
    if (matchFrom(start, 0)) return true;
  }
  return false;
}

export function buildDictationTarget(jaTexts: string[]): DictationTarget {
  const sentences: ParsedSentence[] = [];
  const wordSet = new Set<string>();

  for (const ja of jaTexts) {
    const { parsed, words } = parseSentenceForDictation(ja);
    sentences.push(parsed);
    for (const w of words) {
      if (w) wordSet.add(w);
    }
  }

  const sortedWords = [...wordSet].sort((a, b) => b.length - a.length);
  return { sentences, wordSet, sortedWords };
}

function isNormalizedInTarget(normQuery: string, target: DictationTarget): boolean {
  if (!normQuery) return false;
  if (target.wordSet.has(normQuery)) return true;

  for (const sent of target.sentences) {
    if (normQuery.length === 1) {
      if (sent.plainNorm.includes(normQuery)) return true;
      continue;
    }
    if (
      sent.plainNorm.includes(normQuery) ||
      sent.readingNorm.includes(normQuery) ||
      matchesUnits(normQuery, sent.units)
    ) {
      return true;
    }
  }
  return false;
}

interface NormalizedMap {
  norm: string;
  normToOrigStart: number[];
  normToOrigEnd: number[];
  segmenterBounds: Set<string>;
}

function mapChunkWithBoundaries(chunk: string): NormalizedMap {
  let norm = '';
  const normToOrigStart: number[] = [];
  const normToOrigEnd: number[] = [];
  const origToNormPos: number[] = new Array(chunk.length + 1).fill(0);

  let i = 0;
  while (i < chunk.length) {
    origToNormPos[i] = norm.length;
    const code = chunk.codePointAt(i);
    const step = code !== undefined && code > 0xffff ? 2 : 1;
    const ch = chunk.slice(i, i + step);
    const n = normalizeDictationText(ch);
    for (let k = 0; k < n.length; k += 1) {
      norm += n[k];
      normToOrigStart.push(i);
      normToOrigEnd.push(i + step);
    }
    if (step === 2) origToNormPos[i + 1] = norm.length;
    i += step;
  }
  origToNormPos[chunk.length] = norm.length;

  const segmenterBounds = new Set<string>();
  for (const seg of segmentWords(chunk)) {
    const ns = origToNormPos[seg.index] ?? 0;
    const ne = origToNormPos[seg.index + seg.segment.length] ?? norm.length;
    if (ne > ns) {
      segmenterBounds.add(`${ns}:${ne}`);
    }
  }

  return { norm, normToOrigStart, normToOrigEnd, segmenterBounds };
}

function splitUnmatchedText(text: string, target: DictationTarget): DictationToken[] {
  const segs = segmentWords(text);
  if (segs.length <= 1) {
    const n = normalizeDictationText(text);
    return n ? [{ text, matched: isNormalizedInTarget(n, target) }] : [];
  }
  const tokens: DictationToken[] = [];
  for (const seg of segs) {
    const n = normalizeDictationText(seg.segment);
    if (!n) continue;
    tokens.push({
      text: seg.segment,
      matched: isNormalizedInTarget(n, target),
    });
  }
  return tokens;
}

function evaluateChunk(chunk: string, target: DictationTarget): DictationToken[] {
  const mapped = mapChunkWithBoundaries(chunk);
  if (!mapped.norm) return [];

  if (isNormalizedInTarget(mapped.norm, target)) {
    return [{ text: chunk, matched: true }];
  }

  const tokens: DictationToken[] = [];
  const { norm, normToOrigStart, normToOrigEnd, segmenterBounds } = mapped;
  let pos = 0;
  let unmatchedStart: number | null = null;
  let multiCharHitCount = 0;
  let matchedCharCount = 0;

  const flushUnmatched = (endPos: number) => {
    if (unmatchedStart === null || endPos <= unmatchedStart) {
      unmatchedStart = null;
      return;
    }
    const origSlice = chunk.slice(normToOrigStart[unmatchedStart], normToOrigEnd[endPos - 1]);
    tokens.push(...splitUnmatchedText(origSlice, target));
    unmatchedStart = null;
  };

  while (pos < norm.length) {
    let matchedWord: string | null = null;

    for (const word of target.sortedWords) {
      if (pos + word.length > norm.length) continue;
      if (word.length === 1 && !segmenterBounds.has(`${pos}:${pos + 1}`)) {
        continue;
      }
      if (norm.startsWith(word, pos)) {
        matchedWord = word;
        break;
      }
    }

    if (matchedWord) {
      flushUnmatched(pos);
      const origSlice = chunk.slice(
        normToOrigStart[pos],
        normToOrigEnd[pos + matchedWord.length - 1],
      );
      tokens.push({ text: origSlice, matched: true });
      if (matchedWord.length >= 2) multiCharHitCount += 1;
      matchedCharCount += matchedWord.length;
      pos += matchedWord.length;
    } else {
      if (unmatchedStart === null) unmatchedStart = pos;
      pos += 1;
    }
  }
  flushUnmatched(norm.length);

  // 防止单个错误词（例如「はまっていて」）因首字恰好是常见助词「は」而被拆碎
  if (multiCharHitCount === 0 && matchedCharCount < norm.length * 0.5) {
    return [{ text: chunk, matched: false }];
  }

  return tokens;
}

export function evaluateDictation(input: string, target: DictationTarget): DictationResult {
  const chunks = input
    .split(SEPARATOR_RE)
    .map((part) => part.trim())
    .filter((part) => normalizeDictationText(part).length > 0);

  const tokens: DictationToken[] = [];
  for (const chunk of chunks) {
    tokens.push(...evaluateChunk(chunk, target));
  }

  let hitCount = 0;
  let missCount = 0;
  for (const token of tokens) {
    if (token.matched) hitCount += 1;
    else missCount += 1;
  }

  return { tokens, hitCount, missCount };
}
