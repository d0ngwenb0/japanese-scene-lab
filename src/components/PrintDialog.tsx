import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Scenario } from '../types';
import { CloseIcon, PrintIcon } from './Icons';
import { ScenePrintSheet, type PrintOptions } from './ScenePrintSheet';
import { ScenePrintNotes } from './ScenePrintNotes';

interface Props {
  scenario: Scenario;
  open: boolean;
  onClose: () => void;
}

// 96 CSS px/inch * mm / 25.4
const A4_PX_W = (210 * 96) / 25.4;
const A4_PX_H = (297 * 96) / 25.4;

export function PrintDialog({ scenario, open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [options, setOptions] = useState<PrintOptions>({
    furigana: true,
    translation: true,
    jlptAnswer: true,
    qrCode: true,
    notes: true,
  });
  const [previewMode, setPreviewMode] = useState<'width' | 'page'>('width');
  const [fittedScale, setFittedScale] = useState(1);
  const [fittedScaleNotes, setFittedScaleNotes] = useState(1);
  const [previewZoom, setPreviewZoom] = useState(0.9);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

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

  useEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    if (!stage) return;

    const pageCount = options.notes ? 2 : 1;
    const updateZoom = () => {
      if (previewMode === 'width') {
        const w = Math.max(180, stage.clientWidth - 36);
        setPreviewZoom(Math.max(0.35, Math.min(w / A4_PX_W, 1.05)));
      } else {
        const w = Math.max(120, stage.clientWidth - 24);
        const h = Math.max(160, stage.clientHeight - 24);
        setPreviewZoom(Math.max(0.2, Math.min(w / A4_PX_W, h / (A4_PX_H * pageCount), 0.95)));
      }
    };

    updateZoom();
    const ro = new ResizeObserver(updateZoom);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [open, previewMode, options.notes]);

  const isJlpt = scenario.kind === 'jlpt' && Boolean(scenario.jlpt);
  const scalePct = Math.round(fittedScale * 100);
  const page1Label = options.notes ? 'A4 · 1 / 2' : 'A4 · 1 / 1';

  const renderPage1 = (autoFit: boolean, scale: number, onScale?: (s: number) => void) => (
    <ScenePrintSheet
      scenario={scenario}
      options={options}
      autoFit={autoFit}
      scale={scale}
      onScaleChange={onScale}
      pageLabel={page1Label}
    />
  );

  return (
    <>
      {createPortal(
        <div
          className="print-portal"
          aria-hidden="true"
          {...({ inert: '' } as Record<string, string>)}
        >
          {renderPage1(true, fittedScale, setFittedScale)}
          {options.notes && (
            <ScenePrintNotes scenario={scenario} autoFit onScaleChange={setFittedScaleNotes} />
          )}
        </div>,
        document.body,
      )}

      <dialog
        ref={dialogRef}
        className="print-dialog"
        aria-labelledby={titleId}
        onClose={onClose}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="print-dialog-inner">
          <div className="print-dialog-head">
            <h1 className="print-dialog-title" id={titleId}>
              打印为 A4 讲义
            </h1>
            <button
              type="button"
              className="share-close-btn"
              onClick={() => dialogRef.current?.close()}
              aria-label="关闭打印预览"
            >
              <CloseIcon width={16} height={16} />
            </button>
          </div>

          <div className="print-controls" role="group" aria-label="打印内容选项">
            <button
              type="button"
              className={options.furigana ? 'pill is-on' : 'pill'}
              aria-pressed={options.furigana}
              onClick={() => setOptions((prev) => ({ ...prev, furigana: !prev.furigana }))}
            >
              假名注音
            </button>
            <button
              type="button"
              className={options.translation ? 'pill is-on' : 'pill'}
              aria-pressed={options.translation}
              onClick={() => setOptions((prev) => ({ ...prev, translation: !prev.translation }))}
            >
              中文译文
            </button>
            <button
              type="button"
              className={options.notes ? 'pill is-on' : 'pill'}
              aria-pressed={options.notes}
              onClick={() => setOptions((prev) => ({ ...prev, notes: !prev.notes }))}
            >
              单词与语法
            </button>
            <button
              type="button"
              className={options.qrCode ? 'pill is-on' : 'pill'}
              aria-pressed={options.qrCode}
              onClick={() => setOptions((prev) => ({ ...prev, qrCode: !prev.qrCode }))}
            >
              网页二维码
            </button>
            {isJlpt && (
              <button
                type="button"
                className={options.jlptAnswer ? 'pill is-on' : 'pill'}
                aria-pressed={options.jlptAnswer}
                onClick={() => setOptions((prev) => ({ ...prev, jlptAnswer: !prev.jlptAnswer }))}
              >
                答案与解析
              </button>
            )}
            <div className="print-mode-switch" role="group" aria-label="预览缩放">
              <button
                type="button"
                className={previewMode === 'width' ? 'pill is-on' : 'pill'}
                aria-pressed={previewMode === 'width'}
                onClick={() => setPreviewMode('width')}
              >
                适合宽度
              </button>
              <button
                type="button"
                className={previewMode === 'page' ? 'pill is-on' : 'pill'}
                aria-pressed={previewMode === 'page'}
                onClick={() => setPreviewMode('page')}
              >
                整页全览
              </button>
            </div>
          </div>

          <div
            className="print-preview-stage"
            ref={stageRef}
            data-preview-mode={previewMode}
          >
            <div className="print-preview-pages">
              <div
                className="print-preview-frame"
                style={{
                  width: `${Math.round(A4_PX_W * previewZoom)}px`,
                  height: `${Math.round(A4_PX_H * previewZoom)}px`,
                }}
              >
                <div className="print-preview-paper" style={{ transform: `scale(${previewZoom})` }}>
                  {renderPage1(false, fittedScale)}
                </div>
              </div>
              {options.notes && (
                <div
                  className="print-preview-frame"
                  style={{
                    width: `${Math.round(A4_PX_W * previewZoom)}px`,
                    height: `${Math.round(A4_PX_H * previewZoom)}px`,
                  }}
                >
                  <div className="print-preview-paper" style={{ transform: `scale(${previewZoom})` }}>
                    <ScenePrintNotes scenario={scenario} scale={fittedScaleNotes} />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="print-dialog-foot">
            <span className="print-fit-status">
              已自动适配 · 第 1 页字号比例 {scalePct}%{options.notes ? ' · 共 2 页' : ''}
            </span>
            <div className="print-dialog-actions">
              <button
                type="button"
                className="share-action-btn"
                onClick={() => dialogRef.current?.close()}
              >
                取消
              </button>
              <button
                type="button"
                className="share-action-btn is-primary"
                autoFocus
                onClick={() => window.print()}
              >
                <PrintIcon width={15} height={15} />
                <span>打印 / 存为 PDF</span>
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
