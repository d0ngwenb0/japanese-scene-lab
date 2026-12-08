import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Scenario } from '../types';
import { BLIND_SCENE_MEDIA, blindMediaUrl } from '../data/blindMedia';
import { EyeIcon, HeadphonesIcon } from './Icons';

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

function getPrefersReducedMotion(): boolean {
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
  const [reducedMotion, setReducedMotion] = useState(getPrefersReducedMotion);
  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);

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

        <div className={media ? 'blind-center has-media' : 'blind-center'}>
          {media ? (
            <div className="blind-visual-stage">
              {reducedMotion
                ? media.frames.map((frame, i) => {
                    const isActive = i === activeFrameIndex;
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
                  })
                : media.frames.map((frame, i) => {
                    const isActive = i === activeFrameIndex;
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
