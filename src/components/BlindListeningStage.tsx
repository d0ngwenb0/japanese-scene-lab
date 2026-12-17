import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import type { Scenario } from '../types';
import { BLIND_SCENE_MEDIA, blindMediaUrl } from '../data/blindMedia';
import { buildDictationTarget, evaluateDictation } from '../lib/dictation';
import { isGlossaryReady, subscribeGlossary } from '../lib/glossary';
import {
  EyeIcon,
  HeadphonesIcon,
  LoopOneIcon,
  PenIcon,
  ReplayIcon,
  TrashIcon,
} from './Icons';

interface Props {
  scenario: Scenario;
  index: number;
  playing: boolean;
  isPassage: boolean;
  lineLoop: boolean;
  speakerColors: Map<string, string>;
  transcriptRegionId: string;
  onTogglePlay: () => void;
  onReplay: () => void;
  onToggleLineLoop: () => void;
  onSelect: (index: number) => void;
  onRevealTranscript: () => void;
}

function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function BlindListeningStage({
  scenario,
  index,
  playing,
  isPassage,
  lineLoop,
  speakerColors,
  transcriptRegionId,
  onTogglePlay,
  onReplay,
  onToggleLineLoop,
  onSelect,
  onRevealTranscript,
}: Props) {
  const total = scenario.lines.length;
  const currentLine = scenario.lines[index];
  const currentLineId = currentLine?.id ?? '';
  const speakerInfo = currentLine
    ? scenario.speakers.find((s) => s.id === currentLine.speaker)
    : undefined;
  const speakerLabel = speakerInfo?.label ?? currentLine?.speaker ?? '';
  const speakerColor = currentLine
    ? speakerColors.get(currentLine.speaker) ?? 'var(--accent)'
    : 'var(--accent)';
  const unit = isPassage ? '段' : '句';

  const media = BLIND_SCENE_MEDIA[scenario.id];
  const [reducedMotion, setReducedMotion] = useState(getPrefersReducedMotion);
  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);

  const [dictationOpen, setDictationOpen] = useState(true);
  const [scope, setScope] = useState<'line' | 'scene'>('line');
  const [draftsByLine, setDraftsByLine] = useState<Record<string, string>>({});
  const [sceneDraft, setSceneDraft] = useState('');
  const [committedText, setCommittedText] = useState('');
  const isComposingRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const prevScenarioIdRef = useRef(scenario.id);

  const dictationPanelId = useId();
  const dictationHeadingId = useId();
  const dictationInputId = useId();
  const dictationHintId = useId();

  const glossaryReady = useSyncExternalStore(subscribeGlossary, isGlossaryReady, isGlossaryReady);

  useEffect(() => {
    if (prevScenarioIdRef.current !== scenario.id) {
      prevScenarioIdRef.current = scenario.id;
      setDraftsByLine({});
      setSceneDraft('');
      isComposingRef.current = false;
      setCommittedText('');
      return;
    }
    isComposingRef.current = false;
    setCommittedText(scope === 'line' ? (draftsByLine[currentLineId] ?? '') : sceneDraft);
    // 仅在切换场景、句子或校对范围时同步已确认文本
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario.id, scope, currentLineId]);

  const activeDraft = scope === 'line' ? (draftsByLine[currentLineId] ?? '') : sceneDraft;

  const updateActiveDraft = (value: string) => {
    if (scope === 'line') {
      if (!currentLineId) return;
      setDraftsByLine((prev) => ({ ...prev, [currentLineId]: value }));
    } else {
      setSceneDraft(value);
    }
  };

  const handleClearDictation = () => {
    if (scope === 'line') {
      if (currentLineId) {
        setDraftsByLine((prev) => {
          if (!prev[currentLineId]) return prev;
          const next = { ...prev };
          delete next[currentLineId];
          return next;
        });
      }
    } else {
      setSceneDraft('');
    }
    isComposingRef.current = false;
    setCommittedText('');
    textareaRef.current?.focus();
  };

  const dictationTarget = useMemo(() => {
    void glossaryReady;
    const texts =
      scope === 'line'
        ? currentLine
          ? [currentLine.ja]
          : []
        : scenario.lines.map((item) => item.ja);
    return buildDictationTarget(texts);
  }, [glossaryReady, scope, currentLine, scenario.lines]);

  const dictationResult = useMemo(
    () => evaluateDictation(committedText, dictationTarget),
    [committedText, dictationTarget],
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  let activeFrameIndex = 0;
  if (media) {
    for (let i = 0; i < media.frames.length; i += 1) {
      if (media.frames[i].fromLine <= index) {
        activeFrameIndex = i;
      }
    }
  }

  // 播放当前幕视频并在柔和交叉淡入完成后暂停其余幕以节省功耗
  useEffect(() => {
    if (!media || reducedMotion) return;
    const activeVideo = videoRefs.current[activeFrameIndex];
    if (activeVideo) {
      activeVideo.play().catch(() => {});
    }
    const timer = window.setTimeout(() => {
      videoRefs.current.forEach((v, i) => {
        if (v && i !== activeFrameIndex) {
          v.pause();
        }
      });
    }, 950);
    return () => window.clearTimeout(timer);
  }, [media, scenario.id, activeFrameIndex, reducedMotion]);

  return (
    <div className="blind-stage">
      <section className="blind-sheet" aria-label="盲听训练">
        <div className="blind-kicker">
          <span className="blind-kicker-title">
            <HeadphonesIcon width={12} height={12} />
            <span>盲听模式</span>
          </span>
          <span className="blind-kicker-status">
            {playing ? <i className="passage-live-dot" aria-hidden="true" /> : null}
            {playing ? '聆听中 · 空格暂停' : '按空格或点击播放 · 点击句号跳转'}
          </span>
        </div>

        <div
          className={[
            'blind-center',
            media ? 'has-media' : '',
            dictationOpen ? 'has-dictation' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {media ? (
            <div className="blind-visual-stage">
              {media.frames.map((frame, i) => {
                const isActive = i === activeFrameIndex;
                if (reducedMotion || !frame.video) {
                  return (
                    <img
                      key={`${scenario.id}-${frame.id}`}
                      className={isActive ? 'blind-visual-layer is-active' : 'blind-visual-layer'}
                      src={blindMediaUrl(scenario.id, frame.poster)}
                      alt={frame.alt}
                      width={960}
                      height={540}
                      fetchPriority={isActive ? 'high' : 'low'}
                      loading={isActive ? undefined : 'lazy'}
                      aria-hidden={!isActive}
                    />
                  );
                }
                return (
                  <video
                    key={`${scenario.id}-${frame.id}`}
                    ref={(el) => {
                      videoRefs.current[i] = el;
                    }}
                    className={isActive ? 'blind-visual-layer is-active' : 'blind-visual-layer'}
                    src={blindMediaUrl(scenario.id, frame.video)}
                    poster={blindMediaUrl(scenario.id, frame.poster)}
                    autoPlay={isActive}
                    loop
                    muted
                    playsInline
                    preload={i === activeFrameIndex || i === activeFrameIndex + 1 ? 'auto' : 'metadata'}
                    aria-label={frame.alt}
                    aria-hidden={!isActive}
                  />
                );
              })}
            </div>
          ) : null}

          <div className={media ? 'blind-controls-row' : 'blind-controls-col'}>
            <button
              type="button"
              className={playing ? 'blind-emblem is-playing' : 'blind-emblem'}
              onClick={onTogglePlay}
              aria-label={playing ? '暂停播放' : '开始播放'}
            >
              {playing ? (
                <span className="playing-mark" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <span className="blind-emblem-emoji" aria-hidden="true">
                  {scenario.emoji}
                </span>
              )}
            </button>

            <div className="blind-status" style={{ '--speaker-color': speakerColor } as CSSProperties}>
              {isPassage ? (
                <span className="blind-genre-pill">
                  {scenario.seamless ? '歌曲盲听' : '短文盲听'} · 全篇 {total} {unit}
                </span>
              ) : (
                <span className="blind-speaker-pill">
                  <span className="bubble-avatar" aria-hidden="true">
                    {speakerLabel.slice(0, 1)}
                  </span>
                  <span className="bubble-speaker" lang="ja">
                    {speakerLabel}
                  </span>
                </span>
              )}
            </div>
          </div>

          {!media ? (
            <div
              className={playing ? 'blind-mask-lines is-playing' : 'blind-mask-lines'}
              aria-hidden="true"
            >
              <span />
              <span />
              <span />
            </div>
          ) : null}

          <div className="blind-rail" role="group" aria-label={isPassage ? '段落跳转' : '句子跳转'}>
            {scenario.lines.map((item, i) => {
              const active = i === index;
              const hasDraft = Boolean(draftsByLine[item.id]?.trim());
              const stepCls = [
                'blind-step',
                active ? 'is-active' : '',
                hasDraft ? 'has-dictation' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <button
                  key={item.id}
                  type="button"
                  className={stepCls}
                  onClick={() => onSelect(i)}
                  aria-current={active ? 'true' : undefined}
                  aria-label={`跳到第 ${i + 1} ${unit}${hasDraft ? '（已听写）' : ''}`}
                >
                  {String(i + 1).padStart(2, '0')}
                </button>
              );
            })}
          </div>

          {dictationOpen ? (
            <form
              id={dictationPanelId}
              className="blind-dictation"
              aria-labelledby={dictationHeadingId}
              onSubmit={(event) => event.preventDefault()}
            >
              <div className="blind-dictation-head">
                <label
                  id={dictationHeadingId}
                  htmlFor={dictationInputId}
                  className="blind-dictation-label"
                >
                  <PenIcon width={13} height={13} />
                  <span>边听边写</span>
                  <span className="blind-dictation-target">
                    {scope === 'line' ? `第 ${index + 1} ${unit}` : `全篇 ${total} ${unit}`}
                  </span>
                </label>

                <div className="blind-dictation-tools">
                  {dictationResult.tokens.length > 0 ? (
                    <span className="blind-dictation-stats" role="status" aria-live="polite">
                      <span className="blind-dictation-stat is-hit">
                        <span aria-hidden="true">✓</span> {dictationResult.hitCount}
                      </span>
                      <span className="blind-dictation-stat is-miss">
                        <span aria-hidden="true">×</span> {dictationResult.missCount}
                      </span>
                    </span>
                  ) : null}

                  <div className="blind-dictation-seg" role="group" aria-label="校对范围">
                    <button
                      type="button"
                      className={scope === 'line' ? 'blind-dictation-seg-btn is-active' : 'blind-dictation-seg-btn'}
                      aria-pressed={scope === 'line'}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setScope('line')}
                    >
                      本{unit}
                    </button>
                    <button
                      type="button"
                      className={scope === 'scene' ? 'blind-dictation-seg-btn is-active' : 'blind-dictation-seg-btn'}
                      aria-pressed={scope === 'scene'}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => setScope('scene')}
                    >
                      全篇
                    </button>
                  </div>

                  <button
                    type="button"
                    className="blind-dictation-btn"
                    title={`重听本${unit}（⌘/Ctrl + Enter）`}
                    aria-label={`重听本${unit}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={onReplay}
                  >
                    <ReplayIcon width={13} height={13} />
                    <span>重听</span>
                  </button>

                  <button
                    type="button"
                    className={lineLoop ? 'blind-dictation-btn is-active' : 'blind-dictation-btn'}
                    aria-pressed={lineLoop}
                    title={`单${unit}循环`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={onToggleLineLoop}
                  >
                    <LoopOneIcon width={13} height={13} />
                    <span>循环</span>
                  </button>

                  <button
                    type="button"
                    className="blind-dictation-btn"
                    disabled={!activeDraft}
                    title="清空当前听写内容"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={handleClearDictation}
                  >
                    <TrashIcon width={13} height={13} />
                    <span>清空</span>
                  </button>
                </div>
              </div>

              <textarea
                ref={textareaRef}
                id={dictationInputId}
                name="dictation"
                lang="ja"
                spellCheck={false}
                enterKeyHint="enter"
                className="blind-dictation-input"
                aria-describedby={dictationHintId}
                value={activeDraft}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={(event) => {
                  isComposingRef.current = false;
                  setCommittedText(event.currentTarget.value);
                }}
                onChange={(event) => {
                  const value = event.target.value;
                  updateActiveDraft(value);
                  const nativeComposing =
                    isComposingRef.current ||
                    ('isComposing' in event.nativeEvent && Boolean(event.nativeEvent.isComposing));
                  if (!nativeComposing) {
                    setCommittedText(value);
                  }
                }}
                onKeyDown={(event) => {
                  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                    event.preventDefault();
                    onReplay();
                    return;
                  }
                  if (event.key === 'Escape') {
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                    event.currentTarget.blur();
                  }
                }}
                placeholder={`输入听到的词（空格/换行分隔）或整${unit}日语，${scope === 'line' ? `原${unit}` : '全篇'}中有标绿，没有标红…`}
              />

              {dictationResult.tokens.length > 0 ? (
                <div className="blind-dictation-results" aria-label="听写校对结果">
                  {dictationResult.tokens.map((token, idx) => (
                    <span
                      key={`${idx}-${token.text}`}
                      className={
                        token.matched ? 'blind-dictation-chip is-hit' : 'blind-dictation-chip is-miss'
                      }
                      lang="ja"
                      aria-label={`${token.text}：${token.matched ? '原句中有' : '原句中未出现'}`}
                    >
                      <span className="blind-dictation-chip-mark" aria-hidden="true">
                        {token.matched ? '✓' : '×'}
                      </span>
                      <span>{token.text}</span>
                    </span>
                  ))}
                </div>
              ) : null}

              <p id={dictationHintId} className="blind-dictation-hint">
                支持汉字、假名及混合输入 · 输入中文/日语选词中自动防误判 · ⌘/Ctrl + Enter 重听本{unit}
              </p>
            </form>
          ) : null}
        </div>

        <div className="blind-bottom">
          <div className="blind-footer">
            <span className="blind-hint">专注聆听语音节奏 · 快捷键 T 随时切换</span>
            <div className="blind-footer-actions">
              <button
                type="button"
                className={dictationOpen ? 'blind-dictation-toggle is-active' : 'blind-dictation-toggle'}
                aria-expanded={dictationOpen}
                aria-controls={dictationPanelId}
                onClick={() => setDictationOpen((prev) => !prev)}
              >
                <PenIcon width={14} height={14} />
                <span>{dictationOpen ? '收起听写' : '边听边写'}</span>
              </button>
              <button
                type="button"
                className="blind-reveal-btn"
                onClick={onRevealTranscript}
                aria-controls={transcriptRegionId}
              >
                <EyeIcon width={14} height={14} />
                <span>开启原文</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
