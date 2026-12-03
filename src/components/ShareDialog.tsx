import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Line, Scenario } from '../types';
import { copyText, stripFurigana } from '../lib/copy';
import { Furigana } from '../lib/furigana';
import { sceneLevel } from '../lib/jlptLevels';
import { categoryLabel, sceneCategory } from '../lib/sceneCategories';
import {
  buildShareText,
  buildShareUrl,
  canNativeShare,
  renderShareCardBlob,
} from '../lib/share';
import { CheckIcon, CloseIcon, CopyIcon, DownloadIcon, ShareIcon } from './Icons';

interface Props {
  scenario: Scenario | null;
  currentLine?: Line;
  currentLineIndex?: number;
  onClose: () => void;
}

type ShareScope = 'scene' | 'line';
type CopyKind = 'link' | 'text';

let lastLiveMessage = '';

export function ShareDialog({ scenario, currentLine, currentLineIndex = 0, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [scope, setScope] = useState<ShareScope>('scene');
  const [copiedKind, setCopiedKind] = useState<CopyKind | null>(null);
  const [failedKind, setFailedKind] = useState<CopyKind | null>(null);
  const [statusText, setStatusText] = useState('');
  const [cardBusy, setCardBusy] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (scenario) {
      setScope('scene');
      setCopiedKind(null);
      setFailedKind(null);
      setStatusText('');
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [scenario]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  // Safari 等尚未支持 closedby="any" 的浏览器兜底轻触外部关闭
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    const onDown = (event: PointerEvent) => {
      if (!dialog.open) return;
      pressedOutside = isOutside(event);
    };
    const onUp = (event: PointerEvent) => {
      if (dialog.open && pressedOutside && isOutside(event)) {
        dialog.close();
      }
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const announce = useCallback((message: string) => {
    let nextMsg = message;
    if (nextMsg && nextMsg === lastLiveMessage) {
      nextMsg += '\u00A0';
    }
    lastLiveMessage = nextMsg;
    setStatusText(nextMsg);
  }, []);

  const clearFeedbackSoon = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setCopiedKind(null);
      setFailedKind(null);
      setStatusText('');
      resetTimerRef.current = null;
    }, 2200);
  }, []);

  const targetLine = scope === 'line' && currentLine ? currentLine : undefined;
  const shareUrl = scenario ? buildShareUrl(scenario.id, targetLine?.id) : '';
  const shareText = scenario
    ? buildShareText(scenario, {
        line: targetLine,
        lineIndex: currentLineIndex,
        url: shareUrl,
      })
    : '';

  const runCopy = async (kind: CopyKind, content: string, okLabel: string) => {
    if (!content) return;
    setCopiedKind(null);
    setFailedKind(null);
    const ok = await copyText(content);
    if (ok) {
      setCopiedKind(kind);
      announce(okLabel);
    } else {
      setFailedKind(kind);
      announce('复制失败');
    }
    clearFeedbackSoon();
  };

  const handleNativeShare = async () => {
    if (!scenario || !canNativeShare()) return;
    try {
      await navigator.share({
        title: `${stripFurigana(scenario.title)} · Scene Lab`,
        text: shareText,
        url: shareUrl,
      });
      announce('已调起系统分享');
      clearFeedbackSoon();
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      await runCopy('link', shareUrl, '已复制分享链接');
    }
  };

  const handleDownloadCard = async () => {
    if (!scenario || cardBusy) return;
    setCardBusy(true);
    try {
      const blob = await renderShareCardBlob(scenario, {
        line: targetLine ?? scenario.lines[0],
        lineIndex: targetLine ? currentLineIndex : 0,
        url: shareUrl,
      });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${scenario.id}${targetLine ? `-${targetLine.id}` : ''}-card.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      announce('已保存分享卡片');
      clearFeedbackSoon();
    } catch {
      announce('卡片生成失败');
      clearFeedbackSoon();
    } finally {
      setCardBusy(false);
    }
  };

  const level = scenario ? sceneLevel(scenario) : null;
  const showNativeShare = canNativeShare();

  return (
    <dialog
      ref={dialogRef}
      className="share-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => {
        const dialog = dialogRef.current;
        if (dialog) dialog.returnValue = '';
        onClose();
      }}
    >
      {scenario ? (
        <div className="share-dialog-inner">
          <header className="share-dialog-head">
            <h1 id={titleId} className="share-dialog-title">
              分享场景
            </h1>
            <button
              type="button"
              className="share-close-btn"
              onClick={() => dialogRef.current?.close()}
              aria-label="关闭分享窗口"
            >
              <CloseIcon width={16} height={16} />
            </button>
          </header>

          <div className="share-preview">
            <div className="share-preview-cover" aria-hidden="true">
              <img
                src={`${import.meta.env.BASE_URL}covers/${scenario.id}.webp`}
                alt=""
                width={640}
                height={360}
                onError={(e) => {
                  e.currentTarget.parentElement?.classList.add('is-broken');
                }}
              />
            </div>
            <div className="share-preview-meta">
              <div className="share-preview-badges">
                {level ? (
                  <span className="kind-badge level-badge" data-level={level}>
                    {level}
                  </span>
                ) : null}
                {scenario.kind === 'jlpt' ? <span className="kind-badge kind-jlpt">JLPT</span> : null}
                {scenario.kind === 'passage' ? <span className="kind-badge">短文</span> : null}
                <span className="kind-badge cat-badge">{categoryLabel(sceneCategory(scenario))}</span>
                <span className="share-count">
                  {scenario.lines.length} {scenario.kind === 'passage' ? '段' : '句'}
                </span>
              </div>
              <p className="share-preview-ja" lang="ja">
                <Furigana text={scenario.title} />
              </p>
              <p className="share-preview-zh">{scenario.titleZh}</p>
            </div>
          </div>

          {currentLine ? (
            <div className="share-scope" role="group" aria-label="分享定位范围">
              <button
                type="button"
                className={scope === 'scene' ? 'share-scope-btn is-active' : 'share-scope-btn'}
                aria-pressed={scope === 'scene'}
                onClick={() => setScope('scene')}
              >
                整个场景
              </button>
              <button
                type="button"
                className={scope === 'line' ? 'share-scope-btn is-active' : 'share-scope-btn'}
                aria-pressed={scope === 'line'}
                onClick={() => setScope('line')}
              >
                定位当前第 {currentLineIndex + 1} {scenario.kind === 'passage' ? '段' : '句'}
              </button>
            </div>
          ) : null}

          <div className="share-url-row">
            <input
              type="text"
              readOnly
              value={shareUrl}
              aria-label="分享链接"
              onFocus={(e) => e.currentTarget.select()}
            />
          </div>

          <div className="share-actions">
            {showNativeShare ? (
              <button
                type="button"
                className="share-action-btn is-primary"
                onClick={() => void handleNativeShare()}
              >
                <ShareIcon width={15} height={15} />
                系统分享
              </button>
            ) : null}
            <button
              type="button"
              className={showNativeShare ? 'share-action-btn' : 'share-action-btn is-primary'}
              autoFocus
              data-copied={copiedKind === 'link' ? '' : undefined}
              data-failed={failedKind === 'link' ? '' : undefined}
              onClick={() => void runCopy('link', shareUrl, '已复制分享链接')}
            >
              {copiedKind === 'link' ? <CheckIcon width={15} height={15} /> : <CopyIcon width={15} height={15} />}
              {copiedKind === 'link' ? '链接已复制' : failedKind === 'link' ? '复制失败' : '复制链接'}
            </button>
            <button
              type="button"
              className="share-action-btn"
              data-copied={copiedKind === 'text' ? '' : undefined}
              data-failed={failedKind === 'text' ? '' : undefined}
              onClick={() => void runCopy('text', shareText, '已复制分享文案')}
            >
              {copiedKind === 'text' ? <CheckIcon width={15} height={15} /> : <CopyIcon width={15} height={15} />}
              {copiedKind === 'text' ? '文案已复制' : failedKind === 'text' ? '复制失败' : '复制推荐文案'}
            </button>
            <button
              type="button"
              className="share-action-btn"
              disabled={cardBusy}
              onClick={() => void handleDownloadCard()}
            >
              <DownloadIcon width={15} height={15} />
              {cardBusy ? '生成卡片中…' : '保存卡片图'}
            </button>
          </div>

          <span className={statusText ? 'share-status is-visible' : 'share-status'} role="status">
            {statusText}
          </span>
        </div>
      ) : null}
    </dialog>
  );
}
