import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Scenario } from '../types';
import { BLIND_SCENE_MEDIA, blindMediaUrl } from '../data/blindMedia';
import { EyeIcon, HeadphonesIcon, PauseIcon, PlayIcon } from './Icons';

interface Props {
  scenario: Scenario;
  index: number;
  playing: boolean;
  isPassage: boolean;
  speakerColors: Map<string, string>;
  transcriptRegionId: string;
  onTogglePlay: () => void;
  onSelect: (index: number) => void;
  onRevealTranscript: () => void;
}

type VisualMode = 'ambient' | 'storyboard';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function BlindListeningStage({
  scenario,
  index,
  playing,
  isPassage,
  speakerColors,
  transcriptRegionId,
  onTogglePlay,
  onSelect,
  onRevealTranscript,
}: Props) {
  const total = scenario.lines.length;
  const currentLine = scenario.lines[index];
  const speakerInfo = currentLine
    ? scenario.speakers.find((s) => s.id === currentLine.speaker)
    : undefined;
  const speakerLabel = speakerInfo?.label ?? currentLine?.speaker ?? '';
  const speakerColor = currentLine
    ? speakerColors.get(currentLine.speaker) ?? 'var(--accent)'
    : 'var(--accent)';
  const unit = isPassage ? '段' : '句';

  const media = BLIND_SCENE_MEDIA[scenario.id];
  const [visualMode, setVisualMode] = useState<VisualMode>(() =>
    prefersReducedMotion() ? 'storyboard' : 'ambient',
  );
  const [ambientPaused, setAmbientPaused] = useState(() => prefersReducedMotion());
  const [manualFrameIndex, setManualFrameIndex] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // 切换场景或推进句号时恢复分镜与当前台词同步
  useEffect(() => {
    setManualFrameIndex(null);
  }, [scenario.id, index]);

  // 同步视频元素播放/暂停状态
  useEffect(() => {
    const video = videoRef.current;
    if (!video || visualMode !== 'ambient') return;
    if (ambientPaused) {
      video.pause();
    } else {
      video.play().catch(() => {});
    }
  }, [ambientPaused, visualMode, scenario.id]);

  let syncedFrameIndex = 0;
  if (media) {
    for (let i = 0; i < media.frames.length; i += 1) {
      if (media.frames[i].fromLine <= index) {
        syncedFrameIndex = i;
      }
    }
  }
  const activeFrameIndex =
    media && manualFrameIndex !== null && manualFrameIndex < media.frames.length
      ? manualFrameIndex
      : syncedFrameIndex;
  const activeFrame = media ? media.frames[activeFrameIndex] : null;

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

        <div className={media ? 'blind-center has-media' : 'blind-center'}>
          {media ? (
            <div className="blind-visual-stage">
              {visualMode === 'ambient' ? (
                <video
                  ref={videoRef}
                  key={scenario.id}
                  className="blind-visual-media"
                  src={blindMediaUrl(scenario.id, media.ambientVideo)}
                  poster={blindMediaUrl(scenario.id, media.ambientPoster)}
                  autoPlay={!ambientPaused}
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  aria-label={media.ambientAlt}
                />
              ) : (
                <div className="blind-storyboard-stack">
                  {media.frames.map((frame, i) => {
                    const isActive = i === activeFrameIndex;
                    return (
                      <img
                        key={frame.id}
                        className={isActive ? 'blind-visual-img is-active' : 'blind-visual-img'}
                        src={blindMediaUrl(scenario.id, frame.file)}
                        alt={frame.alt}
                        width={960}
                        height={540}
                        fetchPriority={isActive ? 'high' : 'low'}
                        loading={isActive ? undefined : 'lazy'}
                        aria-hidden={!isActive}
                      />
                    );
                  })}
                </div>
              )}

              <div className="blind-visual-scrim" aria-hidden="true" />

              <div className="blind-visual-controls">
                {visualMode === 'ambient' ? (
                  <button
                    type="button"
                    className="blind-motion-btn"
                    onClick={() => setAmbientPaused((prev) => !prev)}
                    aria-label={ambientPaused ? '播放氛围动画' : '暂停氛围动画'}
                    title={ambientPaused ? '播放氛围动画' : '暂停氛围动画'}
                  >
                    {ambientPaused ? (
                      <PlayIcon width={12} height={12} />
                    ) : (
                      <PauseIcon width={12} height={12} />
                    )}
                  </button>
                ) : null}

                <div className="blind-mode-switch" role="group" aria-label="画面模式">
                  <button
                    type="button"
                    className={
                      visualMode === 'ambient' ? 'blind-mode-btn is-active' : 'blind-mode-btn'
                    }
                    onClick={() => setVisualMode('ambient')}
                    aria-pressed={visualMode === 'ambient'}
                  >
                    氛围
                  </button>
                  <button
                    type="button"
                    className={
                      visualMode === 'storyboard' ? 'blind-mode-btn is-active' : 'blind-mode-btn'
                    }
                    onClick={() => setVisualMode('storyboard')}
                    aria-pressed={visualMode === 'storyboard'}
                  >
                    分镜
                  </button>
                </div>
              </div>

              <div className="blind-visual-bar">
                <span className="blind-visual-caption">
                  {visualMode === 'storyboard' && activeFrame
                    ? `${String(activeFrameIndex + 1).padStart(2, '0')}/${String(media.frames.length).padStart(2, '0')} · ${activeFrame.caption}`
                    : `氛围循环 · ${media.ambientLabel}`}
                </span>

                {visualMode === 'storyboard' ? (
                  <div className="blind-frame-dots" role="group" aria-label="切换分镜">
                    {media.frames.map((frame, i) => {
                      const active = i === activeFrameIndex;
                      return (
                        <button
                          key={frame.id}
                          type="button"
                          className={active ? 'blind-frame-dot is-active' : 'blind-frame-dot'}
                          onClick={() => setManualFrameIndex(i)}
                          aria-label={`查看第 ${i + 1} 张分镜：${frame.caption}`}
                          aria-current={active ? 'true' : undefined}
                        />
                      );
                    })}
                  </div>
                ) : null}
              </div>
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
              return (
                <button
                  key={item.id}
                  type="button"
                  className={active ? 'blind-step is-active' : 'blind-step'}
                  onClick={() => onSelect(i)}
                  aria-current={active ? 'true' : undefined}
                  aria-label={`跳到第 ${i + 1} ${unit}`}
                >
                  {String(i + 1).padStart(2, '0')}
                </button>
              );
            })}
          </div>
        </div>

        <div className="blind-bottom">
          <div className="blind-footer">
            <span className="blind-hint">专注聆听语音节奏 · 快捷键 T 随时切换</span>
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
      </section>
    </div>
  );
}
