import type { Line, Scenario } from '../types';
import { stripFurigana } from './copy';
import { sceneLevel } from './jlptLevels';
import { categoryLabel, sceneCategory } from './sceneCategories';

export function buildShareUrl(sceneId: string, lineId?: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const query = lineId ? `?l=${encodeURIComponent(lineId)}` : '';
  return `${base}#/s/${encodeURIComponent(sceneId)}${query}`;
}

export function buildShareText(
  scenario: Scenario,
  options?: { line?: Line; lineIndex?: number; url?: string },
): string {
  const titleJa = stripFurigana(scenario.title);
  const level = sceneLevel(scenario);
  const cat = categoryLabel(sceneCategory(scenario));
  const kindText =
    scenario.kind === 'jlpt'
      ? `JLPT 听力`
      : scenario.kind === 'passage'
        ? '短文精读'
        : '情景对话';
  const tags = [level, kindText, cat].filter(Boolean).join(' · ');

  const lines: string[] = [
    `${titleJa}`,
    `${scenario.titleZh}（${tags} · ${scenario.lines.length}${scenario.kind === 'passage' ? '段' : '句'}）`,
  ];

  const featured = options?.line ?? scenario.lines[0];
  if (featured) {
    const label = options?.line
      ? `第 ${(options.lineIndex ?? 0) + 1} ${scenario.kind === 'passage' ? '段' : '句'}`
      : '精选句';
    lines.push('', `「${stripFurigana(featured.ja)}」`, `${label}：${featured.zh}`);
  }

  lines.push('', `在线跟读练习：${options?.url ?? buildShareUrl(scenario.id, options?.line?.id)}`);
  return lines.join('\n');
}

export function canNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

function loadCoverImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const result: string[] = [];
  let current = '';
  for (const ch of [...text]) {
    if (ch === '\n') {
      result.push(current);
      current = '';
      if (result.length >= maxLines) break;
      continue;
    }
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current) {
      result.push(current);
      current = ch;
      if (result.length >= maxLines) break;
    } else {
      current = next;
    }
  }
  if (current && result.length < maxLines) {
    result.push(current);
  } else if (current && result.length === maxLines) {
    const last = result[maxLines - 1];
    result[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : '…';
  }
  return result;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * 渲染适合社交平台转发的场景学习明信片（1080x1350 PNG）。
 */
export async function renderShareCardBlob(
  scenario: Scenario,
  options?: { line?: Line; lineIndex?: number; url?: string },
): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 绘图');

  const accent = scenario.accent || '#8c5a3c';
  const coverSrc = `${import.meta.env.BASE_URL}covers/${scenario.id}.webp`;
  const coverImg = await loadCoverImage(coverSrc);

  // 纸感暖底色
  ctx.fillStyle = '#f8f4eb';
  ctx.fillRect(0, 0, W, H);

  // 主卡片白底
  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 36);
  ctx.fillStyle = '#fffdf9';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.08)';
  ctx.stroke();

  // 封面插画区（16:9 顶部圆角裁剪）
  const imgX = 76;
  const imgY = 76;
  const imgW = W - 152;
  const imgH = Math.round((imgW * 9) / 16); // 522px

  ctx.save();
  drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 24);
  ctx.clip();
  if (coverImg) {
    ctx.drawImage(coverImg, imgX, imgY, imgW, imgH);
  } else {
    const grad = ctx.createLinearGradient(imgX, imgY, imgX + imgW, imgY + imgH);
    grad.addColorStop(0, '#efe6d5');
    grad.addColorStop(1, '#e4d5be');
    ctx.fillStyle = grad;
    ctx.fillRect(imgX, imgY, imgW, imgH);
  }
  ctx.restore();

  // 级别 / 类型 / 分类标签
  const level = sceneLevel(scenario);
  const cat = categoryLabel(sceneCategory(scenario));
  const kindWord =
    scenario.kind === 'jlpt' ? 'JLPT 听力' : scenario.kind === 'passage' ? '短文精读' : '情景对话';
  const badgeParts = [level, kindWord, cat].filter(Boolean).join(' · ');

  let y = imgY + imgH + 56;
  ctx.font = '600 25px "Hiragino Sans", "PingFang SC", system-ui, sans-serif';
  const badgeText = `${badgeParts} · ${scenario.lines.length}${scenario.kind === 'passage' ? '段' : '句'}`;
  const badgeWidth = Math.min(imgW, ctx.measureText(badgeText).width + 44);
  drawRoundedRect(ctx, 84, y - 34, badgeWidth, 48, 24);
  ctx.fillStyle = 'rgba(140, 90, 60, 0.12)';
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillText(badgeText, 106, y);

  // 日文标题
  y += 66;
  ctx.fillStyle = '#1c1917';
  ctx.font = '700 44px "Hiragino Sans", "Yu Gothic", system-ui, sans-serif';
  const titleLines = wrapLines(ctx, stripFurigana(scenario.title), imgW - 16, 2);
  for (const tLine of titleLines) {
    ctx.fillText(tLine, 84, y);
    y += 58;
  }

  // 中文副标题
  y += 6;
  ctx.fillStyle = '#6b655d';
  ctx.font = '500 29px "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif';
  const zhLines = wrapLines(ctx, scenario.titleZh, imgW - 16, 2);
  for (const zLine of zhLines) {
    ctx.fillText(zLine, 84, y);
    y += 42;
  }

  // 精选台词卡片
  const featured = options?.line ?? scenario.lines[0];
  if (featured) {
    const boxY = Math.max(y + 18, 920);
    const boxH = 260;
    drawRoundedRect(ctx, 84, boxY, W - 168, boxH, 24);
    ctx.fillStyle = '#f5efe2';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(140, 90, 60, 0.16)';
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.fillRect(108, boxY + 32, 6, boxH - 64);

    ctx.fillStyle = '#1c1917';
    ctx.font = '600 32px "Hiragino Sans", "Yu Gothic", system-ui, sans-serif';
    const jaLines = wrapLines(ctx, stripFurigana(featured.ja), W - 248, 3);
    let fy = boxY + 66;
    for (const jl of jaLines) {
      ctx.fillText(jl, 134, fy);
      fy += 46;
    }

    ctx.fillStyle = '#57534e';
    ctx.font = '400 25px "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif';
    const zhSnippet = wrapLines(ctx, featured.zh, W - 248, 2);
    fy += 6;
    for (const zl of zhSnippet) {
      ctx.fillText(zl, 134, fy);
      fy += 36;
    }
  }

  // 底部页脚
  ctx.fillStyle = '#78716c';
  ctx.font = '600 24px "PingFang SC", system-ui, sans-serif';
  ctx.fillText('场景日语 · Japanese Scene', 84, H - 96);

  ctx.textAlign = 'right';
  ctx.font = '400 21px ui-monospace, SFMono-Regular, Menlo, monospace';
  const shortUrl = (options?.url ?? buildShareUrl(scenario.id, options?.line?.id)).replace(/^https?:\/\//, '');
  ctx.fillText(shortUrl.slice(0, 44), W - 84, H - 96);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('生成分享卡片失败'))),
      'image/png',
    );
  });
}
