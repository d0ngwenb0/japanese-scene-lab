import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { Line, Scenario } from '../types';
import { Furigana } from '../lib/furigana';
import { stripFurigana } from '../lib/copy';
import { getSpeakerColors } from '../lib/speakerColors';
import { resolveTurnSides } from '../lib/turnSides';
import { CopyIcon, EyeIcon, EyeOffIcon } from './Icons';

interface Props {
  scenario: Scenario;
  index: number;
  playing: boolean;
  showTranscript: boolean;
  transcriptRegionId: string;
  itemRefs: React.MutableRefObject<Array<HTMLElement | null>>;
  onSelect: (index: number) => void;
  onToggleTranscript: () => void;
  onCopySentence: (item: Line) => void;
}

export function JlptStage({
  scenario,
  index,
  playing,
  showTranscript,
  transcriptRegionId,
  itemRefs,
  onSelect,
  onToggleTranscript,
  onCopySentence,
}: Props) {
  const jlpt = scenario.jlpt;
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);

  const speakerColors = useMemo(() => getSpeakerColors(scenario.speakers), [scenario.speakers]);
  const { sideBySpeaker } = useMemo(() => resolveTurnSides(scenario), [scenario]);

  useEffect(() => {
    setSelected(null);
    setChecked(false);
  }, [scenario.id]);

  return (
    <div className="jlpt-stage">
      {jlpt && (
        <section className="jlpt-card" aria-label="JLPT 听力题目">
          <div className="jlpt-card-head">
            <span className="jlpt-level-badge">{jlpt.level}</span>
            <span className="jlpt-type-label">{jlpt.type}</span>
            <span className="jlpt-status-dot">
              {playing ? <i className="passage-live-dot" aria-hidden="true" /> : null}
              <span>{playing ? '播放中' : `第 ${index + 1} / ${scenario.lines.length} 句`}</span>
            </span>
          </div>

          <div className="jlpt-question">
            <p className="jlpt-question-ja ja" lang="ja">
              <Furigana text={jlpt.question} glossary />
            </p>
            <p className="jlpt-question-zh zh">{jlpt.questionZh}</p>
          </div>

          <div className="jlpt-options" role="radiogroup" aria-label="听力选项">
            {jlpt.options.map((opt, i) => {
              const isSelected = selected === i;
              const isCorrect = checked && i === jlpt.answer;
              const isWrong = checked && isSelected && i !== jlpt.answer;
              const cls = [
                'jlpt-option',
                isSelected ? 'is-selected' : '',
                isCorrect ? 'is-correct' : '',
                isWrong ? 'is-wrong' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={cls}
                  onClick={() => {
                    if (checked) return;
                    setSelected(i);
                  }}
                >
                  <span className="jlpt-opt-num">{i + 1}</span>
                  <span className="jlpt-opt-text ja" lang="ja">
                    <Furigana text={opt} glossary />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="jlpt-actions">
            {!checked ? (
              <button
                type="button"
                className="jlpt-check-btn"
                disabled={selected === null}
                onClick={() => setChecked(true)}
              >
                核对答案
              </button>
            ) : (
              <button
                type="button"
                className="jlpt-reset-btn"
                onClick={() => {
                  setSelected(null);
                  setChecked(false);
                }}
              >
                重新作答
              </button>
            )}

            <button
              type="button"
              className="jlpt-transcript-toggle"
              onClick={onToggleTranscript}
              aria-expanded={showTranscript}
              aria-controls={transcriptRegionId}
            >
              {showTranscript ? (
                <>
                  <EyeOffIcon width={14} height={14} />
                  <span>收起原文</span>
                </>
              ) : (
                <>
                  <EyeIcon width={14} height={14} />
                  <span>开启原文</span>
                </>
              )}
            </button>
          </div>

          {checked && (
            <div className={selected === jlpt.answer ? 'jlpt-explain is-right' : 'jlpt-explain is-wrong'}>
              <p className="jlpt-explain-title">
                {selected === jlpt.answer
                  ? `回答正确（选项 ${jlpt.answer + 1}）`
                  : `正确答案是选项 ${jlpt.answer + 1}`}
              </p>
              <p className="jlpt-explain-body">{jlpt.explanation}</p>
            </div>
          )}
        </section>
      )}

      {showTranscript && (
        <section id={transcriptRegionId} className="jlpt-transcript" aria-label="听力原文">
          {scenario.lines.map((item, i) => {
            const active = i === index;
            const speakerInfo = scenario.speakers.find((s) => s.id === item.speaker);
            const spk = speakerInfo?.label ?? item.speaker;
            const spkPlain = stripFurigana(spk);
            const role = sideBySpeaker.get(item.speaker) ?? 'left';
            const turnSide = role === 'narrator' ? 'center' : role;
            return (
              <div
                key={item.id}
                className={active ? `turn ${turnSide} is-active` : `turn ${turnSide}`}
                style={
                  {
                    '--speaker-color': speakerColors.get(item.speaker) ?? 'var(--accent)',
                  } as CSSProperties
                }
              >
                <div
                  role="button"
                  tabIndex={0}
                  ref={(node) => {
                    itemRefs.current[i] = node;
                  }}
                  className={
                    active
                      ? playing
                        ? 'bubble is-active is-playing'
                        : 'bubble is-active'
                      : 'bubble'
                  }
                  onClick={(event) => {
                    const selection = window.getSelection();
                    if (
                      selection &&
                      !selection.isCollapsed &&
                      selection.toString().trim() &&
                      ((selection.anchorNode && event.currentTarget.contains(selection.anchorNode)) ||
                        (selection.focusNode && event.currentTarget.contains(selection.focusNode)))
                    ) {
                      return;
                    }
                    onSelect(i);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      onSelect(i);
                    } else if (event.key === ' ') {
                      event.preventDefault();
                    }
                  }}
                  onKeyUp={(event) => {
                    if (event.key === ' ') {
                      event.preventDefault();
                      onSelect(i);
                    }
                  }}
                  aria-current={active ? 'true' : undefined}
                >
                  <span className="bubble-meta">
                    {role !== 'narrator' ? (
                      <span className="bubble-avatar" aria-hidden="true">
                        {spkPlain.slice(0, 1)}
                      </span>
                    ) : null}
                    <span className="bubble-speaker" lang="ja">
                      <Furigana text={spk} />
                    </span>
                    <span className="bubble-index">{String(i + 1).padStart(2, '0')}</span>
                    {active && playing ? (
                      <span className="playing-mark" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : null}
                  </span>
                  <span className="bubble-ja" lang="ja">
                    <Furigana text={item.ja} glossary />
                  </span>
                  <span className="bubble-zh">{item.zh}</span>
                </div>
                <div className="bubble-actions">
                  <button
                    type="button"
                    className="bubble-copy"
                    onClick={() => onCopySentence(item)}
                    aria-label={`复制第 ${i + 1} 句`}
                    title="复制本句"
                  >
                    <CopyIcon width={16} height={16} strokeWidth={2} />
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
