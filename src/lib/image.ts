/** 이미지 로딩·축소·회전 같은 캔버스 유틸리티 */

const MAX_SOURCE_SIDE = 2400;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** 이미지(또는 비디오 프레임)를 최대 변 기준으로 줄여 캔버스에 담습니다. */
export function downscaleCanvas(
  source: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement | ImageBitmap,
  maxSide = MAX_SOURCE_SIDE,
): HTMLCanvasElement {
  const sw = 'videoWidth' in source ? source.videoWidth : source.width;
  const sh = 'videoHeight' in source ? source.videoHeight : source.height;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const c = makeCanvas(sw * scale, sh * scale);
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('캔버스 2D 컨텍스트를 만들 수 없습니다');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

export function rotateCanvas90(canvas: HTMLCanvasElement, clockwise = true): HTMLCanvasElement {
  const out = makeCanvas(canvas.height, canvas.width);
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('캔버스 2D 컨텍스트를 만들 수 없습니다');
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((clockwise ? 1 : -1) * (Math.PI / 2));
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
}

/** 파일에서 캔버스로 (EXIF 회전 반영). */
export async function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const canvas = downscaleCanvas(bitmap);
      bitmap.close();
      return canvas;
    } catch {
      // 아래 <img> 경로로 재시도
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('이미지를 읽지 못했습니다'));
      el.src = url;
    });
    return downscaleCanvas(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('이미지를 변환하지 못했습니다'))),
      'image/jpeg',
      quality,
    );
  });
}

export function formatTodayFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `스캔문서_${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.pdf$/i, '');
  return cleaned.length > 0 ? cleaned : formatTodayFileName();
}
