import { A4_OUT_HEIGHT, A4_OUT_WIDTH } from './geometry';
import { makeCanvas } from './image';

/** 보정된 이미지를 회전해 A4 세로 페이지(흰 배경) 안에 맞춰 그립니다. */
export function renderA4Page(
  corrected: HTMLCanvasElement,
  rotation: 0 | 90 | 180 | 270,
): HTMLCanvasElement {
  const out = makeCanvas(A4_OUT_WIDTH, A4_OUT_HEIGHT);
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('캔버스 2D 컨텍스트를 만들 수 없습니다');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  if (rotation === 0) {
    ctx.drawImage(corrected, 0, 0, A4_OUT_WIDTH, A4_OUT_HEIGHT);
    return out;
  }
  const rad = (rotation * Math.PI) / 180;
  const rotatedW = rotation % 180 === 0 ? corrected.width : corrected.height;
  const rotatedH = rotation % 180 === 0 ? corrected.height : corrected.width;
  const scale = Math.min(A4_OUT_WIDTH / rotatedW, A4_OUT_HEIGHT / rotatedH);
  ctx.translate(A4_OUT_WIDTH / 2, A4_OUT_HEIGHT / 2);
  ctx.rotate(rad);
  ctx.scale(scale, scale);
  ctx.drawImage(corrected, -corrected.width / 2, -corrected.height / 2);
  return out;
}

/** 목록용 작은 미리보기(JPEG data URL) */
export function makeThumb(corrected: HTMLCanvasElement, rotation: 0 | 90 | 180 | 270): string {
  const page = renderA4Page(corrected, rotation);
  const width = 320;
  const thumb = makeCanvas(width, Math.round((width * page.height) / page.width));
  const ctx = thumb.getContext('2d');
  if (!ctx) return page.toDataURL('image/jpeg', 0.7);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(page, 0, 0, thumb.width, thumb.height);
  return thumb.toDataURL('image/jpeg', 0.78);
}
