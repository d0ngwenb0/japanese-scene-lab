import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Scenario } from '../types';
import { stripFurigana } from '../lib/copy';
import { sceneLevel } from '../lib/jlptLevels';
import {
  ensureGlossaryLoaded,
  getGlossaryEntry,
  getSentenceSpans,
  isGlossaryReady,
} from '../lib/glossary';
import {
  ensureGrammarLoaded,
  getScenarioGrammar,
  isGrammarReady,
  type GrammarPoint,
} from '../lib/grammar';
import { useFitA4Scale } from './ScenePrintSheet';

interface VocabItem {
  surface: string;
  reading: string | null;
  pos: string;
  meaning: string;
  lemma: string | null;
  lemmaReading: string | null;
}

/** 讲义里跳过的高频基础词（词性为助词/感叹词已在提取时排除）。 */
const VOCAB_STOP = new Set([
  'する', 'ある', 'いる', 'なる', 'できる', '行く', '来る', '見る', '聞く', '言う',
  '思う', '私', '僕', '今日', '明日', '昨日', '今', '何', 'これ', 'それ', 'あれ',
  'この', 'その', 'あの', 'いい', 'ない', 'ください', 'ありがとう', 'ございます',
  '人', '時', '日本', '大丈夫',
]);

function extractVocab(scenario: Scenario): VocabItem[] {
  const seen = new Set<string>();
  const items: VocabItem[] = [];
  for (const line of scenario.lines) {
    const plain = stripFurigana(line.ja);
    const spans = getSentenceSpans(plain);
    if (!spans) continue;
    for (const span of spans) {
      const entry = getGlossaryEntry(span[2]);
      if (!entry) continue;
      if (entry.p === '助' || entry.p === '感') continue;
      const dict = entry.l ?? entry.surface;
      if (VOCAB_STOP.has(dict)) continue;
      const dedupe = `${entry.surface}|${entry.r ?? ''}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      items.push({
        surface: entry.surface,
        reading: entry.r && entry.r !== entry.surface ? entry.r : null,
        pos: entry.p,
        meaning: entry.z,
        lemma: entry.l && entry.l !== entry.surface ? entry.l : null,
        lemmaReading: entry.lr ?? null,
      });
    }
  }
  return items.slice(0, 24);
}

interface Props {
  scenario: Scenario;
  autoFit?: boolean;
  scale?: number;
  onScaleChange?: (scale: number) => void;
}

export function ScenePrintNotes({ scenario, autoFit = false, scale = 1, onScaleChange }: Props) {
  const sheetRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(() => isGlossaryReady() && isGrammarReady());

  useEffect(() => {
    let mounted = true;
    Promise.all([ensureGlossaryLoaded(), ensureGrammarLoaded()]).then(() => {
      if (mounted) setReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const keyDeps = `${scenario.id}|${ready}`;
  const fittedScale = useFitA4Scale(sheetRef, contentRef, footRef, {
    enabled: autoFit,
    keyDeps,
    onScaleChange,
  });

  const appliedScale = autoFit ? fittedScale : scale;
  const vocab = ready ? extractVocab(scenario) : [];
  const grammar: readonly GrammarPoint[] = ready
    ? (getScenarioGrammar(scenario.id) ?? [])
    : [];

  return (
    <article
      ref={sheetRef}
      className="print-sheet print-sheet-notes"
      style={{ '--print-scale': String(appliedScale) } as CSSProperties}
    >
      <div className="print-sheet-content" ref={contentRef}>
        <header className="print-notes-head">
          <div className="print-meta">
            <span className="print-badge">{sceneLevel(scenario)}</span>
            <span className="print-meta-text">単語・文法</span>
          </div>
          <h1 className="print-notes-title" lang="ja">
            {scenario.titleZh}
          </h1>
        </header>

        {ready && (
          <>
            <section className="print-notes-section" aria-label="单词">
              <h2 className="print-notes-h">单词</h2>
              {vocab.length ? (
                <div className="print-vocab-grid">
                  {vocab.map((item, i) => (
                    <div key={i} className="print-vocab-item">
                      <span className="print-vocab-head">
                        <span className="print-vocab-term" lang="ja">
                          {item.surface}
                        </span>
                        {item.reading && (
                          <span className="print-vocab-reading" lang="ja">
                            （{item.reading}）
                          </span>
                        )}
                        <span className="print-vocab-pos">{item.pos}</span>
                      </span>
                      <span className="print-vocab-meaning">
                        {item.meaning}
                        {item.lemma && (
                          <span className="print-vocab-lemma" lang="ja">
                            〔{item.lemma}
                            {item.lemmaReading ? `・${item.lemmaReading}` : ''}〕
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="print-notes-empty">本场景暂无词表。</p>
              )}
            </section>

            <section className="print-notes-section" aria-label="语法">
              <h2 className="print-notes-h">语法</h2>
              {grammar.length ? (
                <div className="print-grammar-list">
                  {grammar.map((point) => (
                    <div key={`${point.level}-${point.num}`} className="print-grammar-item">
                      <span className="print-grammar-level">{point.level}</span>
                      <span className="print-grammar-jp" lang="ja">
                        {point.label}
                      </span>
                      <span className="print-grammar-zh">{point.zh}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="print-notes-empty">本场景暂无语法点。</p>
              )}
            </section>
          </>
        )}
      </div>

      <footer className="print-foot" ref={footRef}>
        <span>Scene Lab · 单词与语法讲义</span>
        <span>A4 · 2 / 2</span>
      </footer>
    </article>
  );
}
