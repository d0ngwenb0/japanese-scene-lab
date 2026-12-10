import QRCode from 'qrcode';

export interface QrSvgData {
  size: number;
  path: string;
}

/**
 * 将文本同步编码为单 <path> 矢量 SVG 二维码，带 2 模块安静区。
 * 打印与 PDF 导出时无论缩放比例如何都保持锐利。
 */
export function buildQrSvgPath(text: string): QrSvgData | null {
  if (!text) return null;
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const quiet = 2;
    const parts: string[] = [];

    for (let y = 0; y < count; y += 1) {
      for (let x = 0; x < count; x += 1) {
        if (qr.modules.get(y, x)) {
          parts.push(`M${x + quiet} ${y + quiet}h1v1h-1z`);
        }
      }
    }

    return {
      size: count + quiet * 2,
      path: parts.join(''),
    };
  } catch {
    return null;
  }
}
