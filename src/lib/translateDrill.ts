import type { JlptLevel, Line, Scenario } from '../types';
import { sceneLevel } from './jlptLevels';
import { sceneCategory, type SceneCategory } from './sceneCategories';
import { stripFurigana } from './copy';

export type TranslateDirection = 'zh-to-ja' | 'ja-to-zh';

export interface DrillItem {
  key: string;
  scene: Scenario;
  line: Line;
  lineIndex: number;
  speakerLabel: string;
  level: JlptLevel | null;
  category: SceneCategory;
}

export interface DrillProgress {
  mastered: string[];
  review: string[];
  todayDate: string;
  todayCount: number;
}

const PROGRESS_KEY = 'scene-lab:translate-drill:v1';

function getTodayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function emptyDrillProgress(): DrillProgress {
  return {
    mastered: [],
    review: [],
    todayDate: getTodayKey(),
    todayCount: 0,
  };
}

export function loadDrillProgress(): DrillProgress {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return emptyDrillProgress();
    const parsed = JSON.parse(raw) as Partial<DrillProgress>;
    const mastered = Array.isArray(parsed.mastered)
      ? parsed.mastered.filter((x): x is string => typeof x === 'string')
      : [];
    const review = Array.isArray(parsed.review)
      ? parsed.review.filter((x): x is string => typeof x === 'string')
      : [];
    const isToday = parsed.todayDate === today;
    const todayCount =
      isToday && typeof parsed.todayCount === 'number' && Number.isFinite(parsed.todayCount)
        ? Math.max(0, Math.floor(parsed.todayCount))
        : 0;
    return {
      mastered,
      review: review.filter((k) => !mastered.includes(k)),
      todayDate: today,
      todayCount,
    };
  } catch {
    return emptyDrillProgress();
  }
}

export function saveDrillProgress(progress: DrillProgress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // 隐私模式或空间不足时忽略。
  }
}

export function markDrillResult(
  progress: DrillProgress,
  key: string,
  result: 'mastered' | 'review',
): DrillProgress {
  const today = getTodayKey();
  const mastered = progress.mastered.filter((k) => k !== key);
  const review = progress.review.filter((k) => k !== key);
  if (result === 'mastered') {
    mastered.push(key);
  } else {
    review.push(key);
  }
  const todayCount = progress.todayDate === today ? progress.todayCount + 1 : 1;
  return {
    mastered,
    review,
    todayDate: today,
    todayCount,
  };
}

export function buildDrillPool(scenarios: Scenario[]): DrillItem[] {
  const pool: DrillItem[] = [];
  for (const scene of scenarios) {
    const level = sceneLevel(scene);
    const category = sceneCategory(scene);
    scene.lines.forEach((line, lineIndex) => {
      const jaPlain = stripFurigana(line.ja).trim();
      const zh = line.zh.trim();
      if (!jaPlain || !zh) return;
      const speaker =
        scene.speakers.find((s) => s.id === line.speaker)?.label ?? line.speaker;
      pool.push({
        key: `${scene.id}:${line.id}`,
        scene,
        line,
        lineIndex,
        speakerLabel: speaker,
        level,
        category,
      });
    });
  }
  return pool;
}

function randomFrom<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * 优先抽取待复习（约 40% 概率）与未掌握题目，并尽量避免紧邻重复。
 */
export function pickNextDrillItem(
  pool: DrillItem[],
  progress: DrillProgress,
  recentKeys: string[] = [],
): DrillItem | null {
  if (!pool.length) return null;
  if (pool.length === 1) return pool[0];

  const recentSet = new Set(recentKeys);
  const freshPool = pool.filter((item) => !recentSet.has(item.key));
  const candidates = freshPool.length ? freshPool : pool;

  const masteredSet = new Set(progress.mastered);
  const reviewSet = new Set(progress.review);

  const reviewItems = candidates.filter((item) => reviewSet.has(item.key));
  const unmasteredItems = candidates.filter(
    (item) => !masteredSet.has(item.key) && !reviewSet.has(item.key),
  );
  const masteredItems = candidates.filter((item) => masteredSet.has(item.key));

  if (reviewItems.length && (Math.random() < 0.4 || !unmasteredItems.length)) {
    return randomFrom(reviewItems);
  }
  if (unmasteredItems.length) {
    return randomFrom(unmasteredItems);
  }
  if (reviewItems.length) {
    return randomFrom(reviewItems);
  }
  return randomFrom(masteredItems.length ? masteredItems : candidates);
}

/**
 * 为「中 → 日」提取句首提示（前 1–2 个词 + 若含汉字则附假名读音）。
 */
export function buildFirstWordHint(jaWithFurigana: string): string {
  const plain = stripFurigana(jaWithFurigana).trim();
  if (!plain) return '';
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter('ja', { granularity: 'word' });
    const parts: string[] = [];
    let wordCount = 0;
    for (const piece of seg.segment(plain)) {
      parts.push(piece.segment);
      if (piece.isWordLike) wordCount += 1;
      if (wordCount >= 2 || parts.join('').length >= 6) break;
    }
    const hint = parts.join('').replace(/[、。，．！？…]+$/, '');
    return hint ? `${hint}…` : plain.slice(0, 4) + '…';
  }
  return `${plain.slice(0, 4)}…`;
}

export const TRANSLATE_REVIEW_SYSTEM_PROMPT = [
  '你是一位耐心、精准的日语翻译批改教练，正在批改用户的中日互译自测作答。',
  '请使用简洁清晰的简体中文回答，先给出 1 句总体评价（准确 / 基本准确需微调 / 偏离原意）。',
  '紧接着按 3 点输出：',
  '1. **语义与自然度**：肯定用户写得好的地方；如果用户的表达和参考译文不同但同样自然正确，必须明确给予肯定，不要机械扣分。',
  '2. **细节纠错/优化**：逐条指出助词、活用、敬语/口语礼貌度或措辞问题。若参考句或用户句子涉及「て形」（含 〜ていて/〜てしまって/〜ておく/句尾て形留白等），必须讲清该处「て形」的具体作用与句内逻辑，遇到双层叠加要分两层讲清。',
  '3. **地道参考说法**：给出 1–2 个最自然的目标语表达（日语句子附关键汉字假名读音），简短说明语气差异。',
  '控制篇幅、避免套话，不要重复大段题干。',
].join('\n');
