import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Scenario } from '../types';
import { stripFurigana } from '../lib/copy';
import { sceneLevel } from '../lib/jlptLevels';
import { categoryLabel, sceneCategory } from '../lib/sceneCategories';
import { buildShareUrl } from '../lib/share';
import { buildQrSvgPath } from '../lib/qr';

export interface PrintOptions {
  furigana: boolean;
  translation: boolean;
  jlptAnswer: boolean;
  qrCode: boolean;
  /** 第二页：单词 + 语法讲义 */
  notes: boolean;
}

const RUBY_TOKEN = /\{([^{}|]+)\|([^{}|]+)\}/g;

/**
 * 在打印专用的轻量渲染器中输出标准 `<ruby><rt>...</rt></ruby>` 文本，
 * 避免依赖伪元素 `attr(data-reading)`，确保各浏览器与系统 PDF 驱动稳定印出振假名。
 */
function PrintFurigana({ text, showFurigana }: { text: string; showFurigana: boolean }) {
  if (!showFurigana) {
    return <>{stripFurigana(text)}</>;
  }

  const nodes: ReactNode[] = [];
  let last = 0;
  let idx = 0;
  for (const match of text.matchAll(RUBY_TOKEN)) {
    const start = match.index ?? 0;
    if (start > last) {
      nodes.push(text.slice(last, start));
    }
    const base = match[1];
    const parts = match[2].trim().split(/[\s・]+/).filter(Boolean);
    const baseChars = [...base];
    if (parts.length === baseChars.length) {
      nodes.push(
        <ruby key={`r-${idx++}`}>
          {baseChars.map((ch, i) => (
            <Fragment key={i}>
              {ch}
              <rt>{parts[i]}</rt>
            </Fragment>
          ))}
        </ruby>,
      );
    } else {
      nodes.push(
        <ruby key={`r-${idx++}`}>
          {base}
          <rt>{parts.join('')}</rt>
        </ruby>,
      );
    }
    last = start + match[0].length;
  }
  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return <>{nodes}</>;
}

interface FitOptions {
  enabled: boolean;
  keyDeps: string;
  onScaleChange?: (scale: number) => void;
}

/**
 * 通过 8 步二分查找自动计算 `--print-scale`，
 * 确保从最短 6 句到最长 N1 JLPT（1,333 字）的所有场景均恰好适配在单页 A4 内。
 */
export function useFitA4Scale(
  sheetRef: React.RefObject<HTMLElement | null>,
  contentRef: React.RefObject<HTMLDivElement | null>,
  footRef: React.RefObject<HTMLElement | null>,
  { enabled, keyDeps, onScaleChange }: FitOptions,
) {
  const [scale, setScale] = useState(1);

  const measureAndFit = useCallback(() => {
    const sheet = sheetRef.current;
    const content = contentRef.current;
    if (!sheet || !content || !enabled) return;

    const totalHeight = sheet.clientHeight;
    if (totalHeight <= 0) return;

    const footHeight = footRef.current?.offsetHeight ?? 24;
    const targetHeight = Math.max(100, (totalHeight - footHeight - 6) * 0.985);

    let lo = 0.50;
    let hi = 1.18;
    let best = lo;

    for (let step = 0; step < 9; step += 1) {
      const mid = (lo + hi) / 2;
      sheet.style.setProperty('--print-scale', mid.toFixed(4));
      if (content.scrollHeight <= targetHeight) {
        best = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const finalScale = Math.round(best * 1000) / 1000;
    sheet.style.setProperty('--print-scale', String(finalScale));
    setScale(finalScale);
    onScaleChange?.(finalScale);
  }, [contentRef, enabled, footRef, onScaleChange, sheetRef]);

  useLayoutEffect(() => {
    measureAndFit();
  }, [measureAndFit, keyDeps]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (!cancelled) measureAndFit();
    });
    const onBeforePrint = () => measureAndFit();
    window.addEventListener('beforeprint', onBeforePrint);
    return () => {
      cancelled = true;
      window.removeEventListener('beforeprint', onBeforePrint);
    };
  }, [enabled, measureAndFit]);

  return scale;
}

function sceneKindLabel(scenario: Scenario): string {
  if (scenario.kind === 'passage') return '精读短文';
  if (scenario.kind === 'jlpt') return 'JLPT 听力';
  return '情景对话';
}

type TurnRole = 'left' | 'right' | 'narrator';

function resolveTurnSides(scenario: Scenario): {
  sideBySpeaker: Map<string, TurnRole>;
  isMonologue: boolean;
} {
  const sideBySpeaker = new Map<string, TurnRole>();
  const hasExplicitSelf = scenario.speakers.some((s) => s.self);
  if (hasExplicitSelf) {
    for (const s of scenario.speakers) {
      sideBySpeaker.set(s.id, s.self ? 'right' : 'left');
    }
    return { sideBySpeaker, isMonologue: false };
  }

  const narratorIds = new Set<string>();
  for (const s of scenario.speakers) {
    if (s.id === 'narrator' || stripFurigana(s.label).includes('ナレーター')) {
      narratorIds.add(s.id);
      sideBySpeaker.set(s.id, 'narrator');
    }
  }

  const nonNarratorOrder: string[] = [];
  for (const line of scenario.lines) {
    if (narratorIds.has(line.speaker)) continue;
    if (!nonNarratorOrder.includes(line.speaker)) {
      nonNarratorOrder.push(line.speaker);
    }
  }

  nonNarratorOrder.forEach((speakerId, idx) => {
    sideBySpeaker.set(speakerId, idx % 2 === 1 ? 'right' : 'left');
  });

  return {
    sideBySpeaker,
    isMonologue: nonNarratorOrder.length <= 1,
  };
}

interface Props {
  scenario: Scenario;
  options: PrintOptions;
  autoFit?: boolean;
  scale?: number;
  onScaleChange?: (scale: number) => void;
  /** 页脚页码标签，例如「A4 · 1 / 2」 */
  pageLabel?: string;
}

export function ScenePrintSheet({
  scenario,
  options,
  autoFit = false,
  scale = 1,
  onScaleChange,
  pageLabel = 'A4 · 1 / 1',
}: Props) {
  const sheetRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLElement>(null);

  const kind = scenario.kind ?? 'dialogue';
  const isPassage = kind === 'passage';
  const isJlpt = kind === 'jlpt' && Boolean(scenario.jlpt);
  const unit = isPassage ? '段' : '句';
  const speakerMap = new Map(scenario.speakers.map((s) => [s.id, stripFurigana(s.label)]));
  const { sideBySpeaker, isMonologue } = resolveTurnSides(scenario);

  const keyDeps = `${scenario.id}|${options.furigana}|${options.translation}|${options.jlptAnswer}|${options.qrCode}`;
  const fittedScale = useFitA4Scale(sheetRef, contentRef, footRef, {
    enabled: autoFit,
    keyDeps,
    onScaleChange,
  });

  const pageUrl = useMemo(
    () => (options.qrCode && typeof window !== 'undefined' ? buildShareUrl(scenario.id) : ''),
    [options.qrCode, scenario.id],
  );
  const qrData = useMemo(() => (pageUrl ? buildQrSvgPath(pageUrl) : null), [pageUrl]);

  const appliedScale = autoFit ? fittedScale : scale;

  return (
    <article
      ref={sheetRef}
      className="print-sheet"
      data-kind={kind}
      data-furigana={options.furigana ? 'on' : 'off'}
      style={{ '--print-scale': String(appliedScale) } as CSSProperties}
    >
      <div className="print-sheet-content" ref={contentRef}>
        <header className="print-head">
          <div className="print-head-main">
            <div className="print-meta">
              <span className="print-badge">{sceneLevel(scenario)}</span>
              <span className="print-meta-text">{categoryLabel(sceneCategory(scenario))}</span>
              <span className="print-meta-sep" aria-hidden="true">
                ·
              </span>
              <span className="print-meta-text">{sceneKindLabel(scenario)}</span>
              <span className="print-meta-sep" aria-hidden="true">
                ·
              </span>
              <span className="print-meta-text">
                共 {scenario.lines.length} {unit}
              </span>
            </div>
            <h1 className="print-title" lang="ja">
              <PrintFurigana text={scenario.title} showFurigana={options.furigana} />
            </h1>
            {options.translation && <p className="print-title-zh">{scenario.titleZh}</p>}
          </div>
          {options.qrCode && qrData && (
            <div className="print-head-qr">
              <svg
                className="print-qr-svg"
                viewBox={`0 0 ${qrData.size} ${qrData.size}`}
                shapeRendering="crispEdges"
                role="img"
                aria-label="本场景网页二维码"
              >
                <rect width="100%" height="100%" fill="#ffffff" />
                <path d={qrData.path} fill="#09090b" />
              </svg>
              <span className="print-qr-caption">扫码精听</span>
            </div>
          )}
        </header>

        <section className="print-body" aria-label="场景正文">
          {isPassage ? (
            <div className="print-passage-list">
              {scenario.lines.map((item, i) => (
                <div key={item.id} className="print-passage-row">
                  <span className="print-index">{String(i + 1).padStart(2, '0')}</span>
                  <div className="print-text-col">
                    <p className="print-ja" lang="ja">
                      <PrintFurigana text={item.ja} showFurigana={options.furigana} />
                    </p>
                    {options.translation && <p className="print-zh">{item.zh}</p>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={isMonologue ? 'print-dialogue-list is-monologue' : 'print-dialogue-list'}>
              {scenario.lines.map((item, i) => {
                const speakerLabel = speakerMap.get(item.speaker) ?? stripFurigana(item.speaker);
                const role = sideBySpeaker.get(item.speaker) ?? 'left';
                const num = String(i + 1).padStart(2, '0');
                if (role === 'narrator') {
                  return (
                    <div key={item.id} className="print-turn is-narrator">
                      <div className="print-narrator-box">
                        <div className="print-bubble-meta">
                          <span className="print-index">{num}</span>
                          <span className="print-speaker" lang="ja">
                            {speakerLabel}
                          </span>
                        </div>
                        <p className="print-ja" lang="ja">
                          <PrintFurigana text={item.ja} showFurigana={options.furigana} />
                        </p>
                        {options.translation && <p className="print-zh">{item.zh}</p>}
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={item.id} className={`print-turn is-${role}`}>
                    <div className="print-bubble">
                      <div className="print-bubble-meta">
                        <span className="print-avatar" aria-hidden="true">
                          {speakerLabel.slice(0, 1)}
                        </span>
                        <span className="print-speaker" lang="ja">
                          {speakerLabel}
                        </span>
                        <span className="print-index">{num}</span>
                      </div>
                      <p className="print-ja" lang="ja">
                        <PrintFurigana text={item.ja} showFurigana={options.furigana} />
                      </p>
                      {options.translation && <p className="print-zh">{item.zh}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {isJlpt && scenario.jlpt && (
          <section className="print-jlpt" aria-label="听力题目与选项">
            <div className="print-jlpt-head">
              <span className="print-jlpt-tag">問題</span>
              <span className="print-jlpt-type">{scenario.jlpt.type}</span>
            </div>
            <p className="print-jlpt-q" lang="ja">
              <PrintFurigana text={scenario.jlpt.question} showFurigana={options.furigana} />
            </p>
            {options.translation && scenario.jlpt.questionZh && (
              <p className="print-jlpt-q-zh">{scenario.jlpt.questionZh}</p>
            )}
            <ol className="print-jlpt-options">
              {scenario.jlpt.options.map((opt, idx) => {
                const isAnswer = options.jlptAnswer && idx === scenario.jlpt!.answer;
                return (
                  <li key={idx} className={isAnswer ? 'print-jlpt-option is-answer' : 'print-jlpt-option'}>
                    <span className="print-opt-num">{idx + 1}.</span>
                    <span className="print-opt-text" lang="ja">
                      <PrintFurigana text={opt} showFurigana={options.furigana} />
                    </span>
                  </li>
                );
              })}
            </ol>
            {options.jlptAnswer && (
              <div className="print-jlpt-answer">
                <strong className="print-answer-label">
                  解答・解説（正解 {scenario.jlpt.answer + 1}）：
                </strong>
                <span>{scenario.jlpt.explanation}</span>
              </div>
            )}
          </section>
        )}
      </div>

      <footer className="print-foot" ref={footRef}>
        <span>Scene Lab · 场景日语精听讲义</span>
        <span>{pageLabel}</span>
      </footer>
    </article>
  );
}
