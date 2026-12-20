import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { JlptLevel, Scenario, Settings } from '../types';
import { ThemeToggle } from './ThemeToggle';
import { ForceRefreshButton } from './ForceRefreshButton';
import { FullscreenToggle } from './FullscreenToggle';
import {
  CheckIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  KeyIcon,
  PlayIcon,
  RefreshIcon,
  ShuffleIcon,
  SparklesIcon,
  StarIcon,
  StopIcon,
  VolumeIcon,
} from './Icons';
import { Furigana } from '../lib/furigana';
import { copyText, stripFurigana } from '../lib/copy';
import { audioSrc } from '../lib/audio';
import { buildDictationTarget, evaluateDictation } from '../lib/dictation';
import { JLPT_LEVELS, type LevelFilter } from '../lib/jlptLevels';
import {
  TRANSLATE_REVIEW_SYSTEM_PROMPT,
  buildDrillPool,
  buildFirstWordHint,
  loadDrillProgress,
  markDrillResult,
  pickNextDrillItem,
  saveDrillProgress,
  type DrillItem,
  type DrillProgress,
  type TranslateDirection,
} from '../lib/translateDrill';
import { loadKey, loadModel, saveKey, streamChat } from '../lib/deepseek';
import { renderMarkdown } from '../lib/markdown';

interface Props {
  scenarios: Scenario[];
  settings: Settings;
  onSettingsChange: (patch: Partial<Settings>) => void;
  onOpenScene: (sceneId: string, lineId?: string) => void;
  isFavorite: (id: string) => boolean;
  favoriteCount: number;
}

const PREF_KEY = 'scene-lab:translate-pref:v1';

function loadDirectionPref(): TranslateDirection {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (raw === 'ja-to-zh' || raw === 'zh-to-ja') return raw;
  } catch {
    // 忽略。
  }
  return 'zh-to-ja';
}

function saveDirectionPref(dir: TranslateDirection): void {
  try {
    localStorage.setItem(PREF_KEY, dir);
  } catch {
    // 忽略。
  }
}

export function TranslateView({
  scenarios,
  settings,
  onSettingsChange,
  onOpenScene,
  isFavorite,
  favoriteCount,
}: Props) {
  const [direction, setDirection] = useState<TranslateDirection>(loadDirectionPref);
  const [level, setLevel] = useState<LevelFilter>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyReview, setOnlyReview] = useState(false);
  const [progress, setProgress] = useState<DrillProgress>(loadDrillProgress);

  const [currentKey, setCurrentKey] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showPromptFurigana, setShowPromptFurigana] = useState(true);
  const [copiedRef, setCopiedRef] = useState(false);
  const [playingAudio, setPlayingAudio] = useState(false);

  const [apiKey, setApiKey] = useState<string>(() => loadKey());
  const [keyInputOpen, setKeyInputOpen] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiError, setAiError] = useState('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const recentKeysRef = useRef<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  const allPool = useMemo(() => buildDrillPool(scenarios), [scenarios]);

  const reviewSet = useMemo(() => new Set(progress.review), [progress.review]);
  const masteredSet = useMemo(() => new Set(progress.mastered), [progress.mastered]);

  const levelCounts = useMemo(() => {
    const counts = Object.fromEntries(JLPT_LEVELS.map((lv) => [lv, 0])) as Record<JlptLevel, number>;
    for (const item of allPool) {
      if (item.level) counts[item.level] += 1;
    }
    return counts;
  }, [allPool]);

  const filteredPool = useMemo(() => {
    return allPool.filter((item) => {
      if (level !== 'all' && item.level !== level) return false;
      if (onlyFavorites && !isFavorite(item.scene.id)) return false;
      if (onlyReview && !reviewSet.has(item.key)) return false;
      return true;
    });
  }, [allPool, level, onlyFavorites, onlyReview, isFavorite, reviewSet]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingAudio(false);
  }, []);

  const stopAi = useCallback(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiBusy(false);
    setAiThinking(false);
  }, []);

  const resetCardState = useCallback(() => {
    stopAudio();
    stopAi();
    setAnswer('');
    setRevealed(false);
    setShowHint(false);
    setCopiedRef(false);
    setAiText('');
    setAiError('');
  }, [stopAi, stopAudio]);

  const selectNextItem = useCallback(
    (pool: DrillItem[], prog: DrillProgress) => {
      const next = pickNextDrillItem(pool, prog, recentKeysRef.current);
      resetCardState();
      if (!next) {
        setCurrentKey(null);
        return;
      }
      recentKeysRef.current = [...recentKeysRef.current.slice(-14), next.key];
      setCurrentKey(next.key);
      window.setTimeout(() => textareaRef.current?.focus(), 0);
    },
    [resetCardState],
  );

  // 确保当前题始终在筛选池内
  useEffect(() => {
    if (!filteredPool.length) {
      resetCardState();
      setCurrentKey(null);
      return;
    }
    if (!currentKey || !filteredPool.some((item) => item.key === currentKey)) {
      selectNextItem(filteredPool, progress);
    }
  }, [filteredPool, currentKey, progress, resetCardState, selectNextItem]);

  useEffect(() => {
    saveDrillProgress(progress);
  }, [progress]);

  useEffect(() => {
    return () => {
      stopAudio();
      stopAi();
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, [stopAi, stopAudio]);

  const currentItem = useMemo(
    () => filteredPool.find((item) => item.key === currentKey) ?? null,
    [filteredPool, currentKey],
  );

  const hintText = useMemo(
    () => (currentItem ? buildFirstWordHint(currentItem.line.ja) : ''),
    [currentItem],
  );

  const dictationEval = useMemo(() => {
    if (!currentItem || direction !== 'zh-to-ja' || !revealed || !answer.trim()) return null;
    const target = buildDictationTarget([currentItem.line.ja]);
    return evaluateDictation(answer, target);
  }, [answer, currentItem, direction, revealed]);

  const handleDirectionChange = (next: TranslateDirection) => {
    if (next === direction) return;
    setDirection(next);
    saveDirectionPref(next);
    resetCardState();
  };

  const handlePlayAudio = () => {
    if (!currentItem) return;
    if (playingAudio) {
      stopAudio();
      return;
    }
    stopAudio();
    const audio = new Audio(audioSrc(currentItem.scene.id, currentItem.line.id));
    audio.playbackRate = settings.rate || 1;
    audio.volume = settings.volume ?? 1;
    audio.onended = () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingAudio(false);
      }
    };
    audio.onerror = () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingAudio(false);
      }
    };
    audioRef.current = audio;
    setPlayingAudio(true);
    void audio.play().catch(() => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingAudio(false);
      }
    });
  };

  const handleCopyReference = async () => {
    if (!currentItem) return;
    const text = stripFurigana(currentItem.line.ja);
    const ok = await copyText(text);
    if (!ok) return;
    setCopiedRef(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedRef(false), 1500);
  };

  const handleGrade = (result: 'mastered' | 'review') => {
    if (!currentItem) return;
    const nextProgress = markDrillResult(progress, currentItem.key, result);
    setProgress(nextProgress);
    selectNextItem(filteredPool, nextProgress);
  };

  const handleReveal = () => {
    setRevealed(true);
  };

  const handleRunAiReview = useCallback(
    async (explicitKey?: string) => {
      if (!currentItem || !answer.trim()) return;
      if (aiBusy) {
        stopAi();
        return;
      }
      const activeKey = (explicitKey ?? loadKey() ?? apiKey).trim();
      if (!activeKey) {
        setKeyInputOpen(true);
        return;
      }

      setKeyInputOpen(false);
      setAiError('');
      setAiText('');
      setAiBusy(true);
      setAiThinking(true);

      const controller = new AbortController();
      aiAbortRef.current = controller;

      const refJa = stripFurigana(currentItem.line.ja);
      const userPrompt = [
        `【翻译方向】${direction === 'zh-to-ja' ? '中译日' : '日译中'}`,
        `【所属场景】${stripFurigana(currentItem.scene.title)}（${currentItem.scene.titleZh}）· 说话人：${currentItem.speakerLabel}`,
        `【题目原文】${direction === 'zh-to-ja' ? currentItem.line.zh : refJa}`,
        `【参考译文】${direction === 'zh-to-ja' ? refJa : currentItem.line.zh}`,
        `【用户作答】${answer.trim()}`,
      ].join('\n');

      try {
        await streamChat({
          key: activeKey,
          model: loadModel(),
          systemInstruction: TRANSLATE_REVIEW_SYSTEM_PROMPT,
          messages: [{ role: 'user', content: userPrompt }],
          signal: controller.signal,
          onThinking: () => {
            setAiThinking(true);
          },
          onDelta: (delta) => {
            setAiThinking(false);
            setAiText((prev) => prev + delta);
          },
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setAiError(err instanceof Error ? err.message : '批改失败，请稍后重试。');
        }
      } finally {
        if (aiAbortRef.current === controller) aiAbortRef.current = null;
        setAiBusy(false);
        setAiThinking(false);
      }
    },
    [aiBusy, answer, apiKey, currentItem, direction, stopAi],
  );

  const handleSaveInlineKey = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = keyDraft.trim();
    if (!trimmed) return;
    saveKey(trimmed);
    setApiKey(trimmed);
    setKeyDraft('');
    setKeyInputOpen(false);
    void handleRunAiReview(trimmed);
  };

  const statusBadge = currentItem
    ? reviewSet.has(currentItem.key)
      ? 'review'
      : masteredSet.has(currentItem.key)
        ? 'mastered'
        : null
    : null;

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            あ
          </span>
          <span className="brand-name">Scene Lab</span>
          <span className="brand-sub">场景日语</span>
        </div>

        <nav className="top-nav" aria-label="主导航">
          <a href="#/" className="top-nav-link">
            场景
          </a>
          <a href="#/translate" className="top-nav-link is-active" aria-current="page">
            中日互译
          </a>
        </nav>

        <div className="topbar-actions">
          <ThemeToggle
            mode={settings.theme}
            onChange={(theme) => onSettingsChange({ theme })}
          />
          <ForceRefreshButton />
          <FullscreenToggle />
        </div>
      </header>

      <main className="tr-page">
        <section className="tr-bar" aria-label="练习筛选与进度">
          <div className="tr-bar-top">
            <div className="mode-segment" role="group" aria-label="翻译方向">
              <button
                type="button"
                className={direction === 'zh-to-ja' ? 'mode-seg-btn is-active' : 'mode-seg-btn'}
                aria-pressed={direction === 'zh-to-ja'}
                onClick={() => handleDirectionChange('zh-to-ja')}
              >
                中 → 日
              </button>
              <button
                type="button"
                className={direction === 'ja-to-zh' ? 'mode-seg-btn is-active' : 'mode-seg-btn'}
                aria-pressed={direction === 'ja-to-zh'}
                onClick={() => handleDirectionChange('ja-to-zh')}
              >
                日 → 中
              </button>
            </div>

            <div className="tr-stats" aria-live="polite">
              <span>今日已练 <strong>{progress.todayCount}</strong> 题</span>
              <span className="tr-stats-sep" aria-hidden="true">·</span>
              <span>已掌握 <strong>{progress.mastered.length}</strong> / {allPool.length}</span>
            </div>
          </div>

          <div className="filter-row tr-filter-row">
            <div className="filter-group" role="group" aria-label="等级筛选">
              <span className="filter-label">等级</span>
              <button
                type="button"
                className={level === 'all' ? 'filter-chip is-on' : 'filter-chip'}
                aria-pressed={level === 'all'}
                onClick={() => setLevel('all')}
              >
                全部
              </button>
              {JLPT_LEVELS.filter((lv) => levelCounts[lv] > 0).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  className={level === lv ? 'filter-chip level-chip is-on' : 'filter-chip level-chip'}
                  data-level={lv}
                  aria-pressed={level === lv}
                  onClick={() => setLevel(lv)}
                >
                  {lv}
                </button>
              ))}
            </div>

            <div className="filter-group" role="group" aria-label="范围筛选">
              <button
                type="button"
                className={onlyFavorites ? 'filter-chip fav-filter-chip is-on' : 'filter-chip fav-filter-chip'}
                aria-pressed={onlyFavorites}
                onClick={() => setOnlyFavorites((v) => !v)}
              >
                <StarIcon width={12} height={12} filled={onlyFavorites} />
                <span>收藏{favoriteCount > 0 ? ` (${favoriteCount})` : ''}</span>
              </button>
              <button
                type="button"
                className={onlyReview ? 'filter-chip tr-review-chip is-on' : 'filter-chip tr-review-chip'}
                aria-pressed={onlyReview}
                onClick={() => setOnlyReview((v) => !v)}
              >
                <RefreshIcon width={12} height={12} />
                <span>待复习{progress.review.length > 0 ? ` (${progress.review.length})` : ''}</span>
              </button>
            </div>
          </div>
        </section>

        {!currentItem ? (
          <div className="empty-state tr-empty">
            <strong>当前筛选下没有可练习的句子</strong>
            <p>
              {onlyReview
                ? '暂时没有标记为「待复习」的题目，先取消筛选继续练吧。'
                : onlyFavorites
                  ? '你还没有收藏场景，先去场景列表收藏几个，或关闭「收藏」筛选。'
                  : '换个等级筛选试试。'}
            </p>
            <button
              type="button"
              onClick={() => {
                setLevel('all');
                setOnlyFavorites(false);
                setOnlyReview(false);
              }}
            >
              重置筛选
            </button>
          </div>
        ) : (
          <article className="tr-card">
            <header className="tr-card-head">
              <div className="tr-context">
                <span className="tr-emoji" aria-hidden="true">
                  {currentItem.scene.emoji}
                </span>
                <span className="tr-scene-name">{currentItem.scene.titleZh}</span>
                <span className="tr-speaker">· {currentItem.speakerLabel}</span>
                {currentItem.level ? (
                  <span className="kind-badge level-badge" data-level={currentItem.level}>
                    {currentItem.level}
                  </span>
                ) : null}
                {statusBadge === 'review' ? (
                  <span className="tr-status-badge is-review">待复习</span>
                ) : statusBadge === 'mastered' ? (
                  <span className="tr-status-badge is-mastered">已掌握</span>
                ) : null}
              </div>

              <button
                type="button"
                className="tr-scene-link"
                onClick={() => onOpenScene(currentItem.scene.id, currentItem.line.id)}
              >
                查看原场景 ↗
              </button>
            </header>

            <div className="tr-prompt">
              <span className="tr-prompt-kicker">
                {direction === 'zh-to-ja' ? '请把下面这句话翻成日语' : '请把下面这句话翻成中文'}
              </span>
              {direction === 'zh-to-ja' ? (
                <p className="tr-prompt-text is-zh">{currentItem.line.zh}</p>
              ) : (
                <p className="tr-prompt-text is-ja" lang="ja">
                  {showPromptFurigana ? (
                    <Furigana text={currentItem.line.ja} glossary />
                  ) : (
                    stripFurigana(currentItem.line.ja)
                  )}
                </p>
              )}

              <div className="tr-prompt-actions">
                <button
                  type="button"
                  className={playingAudio ? 'tr-mini-btn is-on' : 'tr-mini-btn'}
                  onClick={handlePlayAudio}
                >
                  {playingAudio ? <StopIcon width={12} height={12} /> : <VolumeIcon level="high" width={14} height={14} />}
                  <span>{playingAudio ? '停止' : '听原声'}</span>
                </button>

                {direction === 'zh-to-ja' ? (
                  <button
                    type="button"
                    className={showHint ? 'tr-mini-btn is-on' : 'tr-mini-btn'}
                    aria-pressed={showHint}
                    onClick={() => setShowHint((v) => !v)}
                  >
                    <span>{showHint ? '隐藏提示' : '首词提示'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="tr-mini-btn"
                    aria-pressed={!showPromptFurigana}
                    onClick={() => setShowPromptFurigana((v) => !v)}
                  >
                    {showPromptFurigana ? <EyeOffIcon width={13} height={13} /> : <EyeIcon width={13} height={13} />}
                    <span>{showPromptFurigana ? '隐藏假名' : '显示假名'}</span>
                  </button>
                )}
              </div>

              {direction === 'zh-to-ja' && showHint && hintText ? (
                <p className="tr-hint" lang="ja">
                  句首提示：<strong>{hintText}</strong>
                </p>
              ) : null}
            </div>

            <div className="tr-input-box">
              <div className="ai-textarea-wrap" data-replicated-value={answer}>
                <textarea
                  ref={textareaRef}
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                      event.preventDefault();
                      if (!revealed) {
                        handleReveal();
                      }
                    }
                  }}
                  rows={2}
                  lang={direction === 'zh-to-ja' ? 'ja' : 'zh-CN'}
                  placeholder={
                    direction === 'zh-to-ja'
                      ? '输入你的日语翻译（Enter 对照答案，Shift+Enter 换行）…'
                      : '输入你的中文理解（Enter 对照答案，Shift+Enter 换行）…'
                  }
                  aria-label="输入你的译文"
                />
              </div>

              <div className="tr-input-actions">
                <button
                  type="button"
                  className="tr-btn-secondary"
                  onClick={() => selectNextItem(filteredPool, progress)}
                >
                  <ShuffleIcon width={14} height={14} />
                  <span>换一题</span>
                </button>
                <button
                  type="button"
                  className="tr-btn-primary"
                  onClick={handleReveal}
                >
                  <CheckIcon width={15} height={15} />
                  <span>{revealed ? '已对照答案' : answer.trim() ? '对照答案' : '看参考答案'}</span>
                </button>
              </div>
            </div>

            {revealed ? (
              <div className="tr-result">
                {dictationEval && dictationEval.tokens.length > 0 ? (
                  <div className="tr-diff-box">
                    <div className="tr-box-head">
                      <span>用词对照（离线比对原句）</span>
                      <small>
                        命中 {dictationEval.hitCount} · 未匹配 {dictationEval.missCount}
                      </small>
                    </div>
                    <p className="tr-diff-tokens" lang="ja">
                      {dictationEval.tokens.map((tok, i) => (
                        <span
                          key={i}
                          className={tok.matched ? 'dictation-tok is-hit' : 'dictation-tok is-miss'}
                        >
                          {tok.text}
                        </span>
                      ))}
                    </p>
                    <p className="tr-diff-note">
                      若用了其他同样自然的说法，可点下方「DeepSeek 批改润色」判断对错。
                    </p>
                  </div>
                ) : null}

                <div className="tr-ref-box">
                  <div className="tr-box-head">
                    <span>参考表达</span>
                    <div className="tr-ref-actions">
                      <button
                        type="button"
                        className="tr-inline-action"
                        onClick={handlePlayAudio}
                      >
                        {playingAudio ? <StopIcon width={11} height={11} /> : <PlayIcon width={11} height={11} />}
                        <span>{playingAudio ? '停止' : '听原声'}</span>
                      </button>
                      <button
                        type="button"
                        className="tr-inline-action"
                        onClick={() => void handleCopyReference()}
                      >
                        <CopyIcon width={12} height={12} />
                        <span>{copiedRef ? '已复制' : '复制'}</span>
                      </button>
                    </div>
                  </div>
                  <p className="tr-ref-ja" lang="ja">
                    <Furigana text={currentItem.line.ja} glossary />
                  </p>
                  <p className="tr-ref-zh">{currentItem.line.zh}</p>
                </div>

                {answer.trim() ? (
                  <div className="tr-ai-box">
                    <div className="tr-ai-head">
                      <button
                        type="button"
                        className={aiBusy ? 'tr-btn-ai is-busy' : 'tr-btn-ai'}
                        onClick={() => void handleRunAiReview()}
                      >
                        {aiBusy ? <StopIcon width={13} height={13} /> : <SparklesIcon width={14} height={14} />}
                        <span>{aiBusy ? '停止批改' : aiText ? '重新批改润色' : 'DeepSeek 批改润色'}</span>
                      </button>
                      {!apiKey ? (
                        <button
                          type="button"
                          className="tr-inline-action"
                          onClick={() => setKeyInputOpen((v) => !v)}
                        >
                          <KeyIcon width={12} height={12} />
                          <span>配置 Key</span>
                        </button>
                      ) : null}
                    </div>

                    {keyInputOpen ? (
                      <form className="tr-ai-key-inline" onSubmit={handleSaveInlineKey}>
                        <input
                          type="password"
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          placeholder="粘贴 DeepSeek API Key（sk-...）"
                          autoComplete="off"
                          spellCheck={false}
                        />
                        <button type="submit" className="tr-btn-primary" disabled={!keyDraft.trim()}>
                          保存并批改
                        </button>
                        <a
                          href="https://platform.deepseek.com/api_keys"
                          target="_blank"
                          rel="noreferrer"
                          className="ai-key-link"
                        >
                          获取 Key ↗
                        </a>
                      </form>
                    ) : null}

                    {aiThinking ? (
                      <div className="ai-thinking" role="status" aria-live="polite">
                        <span className="ai-dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        DeepSeek 正在批改你的译文…
                      </div>
                    ) : null}

                    {aiError ? (
                      <p className="ai-error" role="alert">
                        {aiError}
                      </p>
                    ) : null}

                    {aiText ? (
                      <div className="tr-ai-output">{renderMarkdown(aiText)}</div>
                    ) : null}
                  </div>
                ) : null}

                <div className="tr-grade-bar">
                  <button
                    type="button"
                    className="tr-grade-btn is-review"
                    onClick={() => handleGrade('review')}
                  >
                    <RefreshIcon width={14} height={14} />
                    <span>待再练 · 下一题</span>
                  </button>
                  <button
                    type="button"
                    className="tr-grade-btn is-mastered"
                    onClick={() => handleGrade('mastered')}
                  >
                    <CheckIcon width={15} height={15} />
                    <span>已掌握 · 下一题</span>
                  </button>
                </div>
              </div>
            ) : null}
          </article>
        )}
      </main>
    </div>
  );
}
