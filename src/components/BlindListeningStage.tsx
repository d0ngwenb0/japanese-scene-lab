import type { CSSProperties } from 'react';
import type { Scenario } from '../types';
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

  return (
    <section className="blind-stage" aria-label="盲听训练">
      <div className="blind-card">
        <div className="blind-head">
          <span className="blind-badge">
            <HeadphonesIcon width={14} height={14} />
            <span>盲听模式</span>
          </span>
          <span className="blind-count">
            第 {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')} {unit}
          </span>
        </div>

        <button
          type="button"
          className={playing ? 'blind-orb is-playing' : 'blind-orb'}
          onClick={onTogglePlay}
          aria-label={playing ? '暂停播放' : '开始播放'}
        >
          {playing ? <PauseIcon width={26} height={26} /> : <PlayIcon width={26} height={26} />}
        </button>

        <div className="blind-status" style={{ '--speaker-color': speakerColor } as CSSProperties}>
          {isPassage ? (
            <span className="blind-status-label">
              {scenario.seamless ? '歌曲盲听' : '短文盲听'} ·{' '}
              {playing ? '正在播放音频' : '点击上方按钮或按空格播放'}
            </span>
          ) : (
            <span className="blind-speaker">
              <i className="blind-speaker-dot" aria-hidden="true" />
              <span>当前发言：</span>
              <strong lang="ja">{speakerLabel}</strong>
            </span>
          )}
        </div>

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

        <button
          type="button"
          className="blind-reveal-btn"
          onClick={onRevealTranscript}
          aria-controls={transcriptRegionId}
        >
          <EyeIcon width={16} height={16} />
          <span>开启原文</span>
        </button>

        <p className="blind-hint">先专注听完再对照原文，可随时切换显示</p>
      </div>
    </section>
  );
}
