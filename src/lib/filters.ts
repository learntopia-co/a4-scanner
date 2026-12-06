/** 스캔 화질 필터 — 배경 그림자·조명 불균일 보정 */

export type FilterKind = 'bw' | 'color' | 'gray' | 'original';

export interface FilterMeta {
  kind: FilterKind;
  label: string;
  hint: string;
}

export const FILTERS: FilterMeta[] = [
  { kind: 'bw', label: '문서 선명', hint: '흑백 · 글자 또렷하게' },
  { kind: 'color', label: '컬러 선명', hint: '도장·형광펜 색 유지' },
  { kind: 'gray', label: '그레이스케일', hint: '회색조로 차분하게' },
  { kind: 'original', label: '원본', hint: '원근 보정만 적용' },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function boxBlurFloat(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  if (radius <= 0) return src;
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      rowSum += src[y * w + x];
      integral[(y + 1) * (w + 1) + (x + 1)] = integral[y * (w + 1) + (x + 1)] + rowSum;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const a = integral[(y1 + 1) * (w + 1) + (x1 + 1)];
      const b = integral[y0 * (w + 1) + (x1 + 1)];
      const c = integral[(y1 + 1) * (w + 1) + x0];
      const d = integral[y0 * (w + 1) + x0];
      out[y * w + x] = (a - b - c + d) / ((x1 - x0 + 1) * (y1 - y0 + 1));
    }
  }
  return out;
}

/** 워프된 A4 이미지에 필터를 제자리(in-place) 적용합니다. */
export function applyFilter(img: ImageData, kind: FilterKind): void {
  if (kind === 'original') return;
  const { data, width: w, height: h } = img;
  const n = w * h;

  const lum = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  if (kind === 'gray') {
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const v = clamp255((lum[i] - 12) * (255 / 233));
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
    }
    return;
  }

  // 조명 불균일(그림자) 성분을 넓은 블러로 추정해 나눕니다.
  const radius = Math.max(12, Math.round(Math.min(w, h) * 0.035));
  const background = boxBlurFloat(lum, w, h, radius);
  const out = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);

  if (kind === 'color') {
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const gain = Math.min(2.6, 250 / Math.max(40, background[i]));
      let r = data[p] * gain;
      let g = data[p + 1] * gain;
      let b = data[p + 2] * gain;
      // 흰 지점을 눌러 종이 배경을 깨끗한 흰색으로
      r = (r - 6) * (255 / 235);
      g = (g - 6) * (255 / 235);
      b = (b - 6) * (255 / 235);
      // 색(도장·형광펜)이 바래지 않도록 채도 살짝 보강
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      out[p] = clamp255(l + (r - l) * 1.18);
      out[p + 1] = clamp255(l + (g - l) * 1.18);
      out[p + 2] = clamp255(l + (b - l) * 1.18);
    }
    return;
  }

  // kind === 'bw' : 배경을 1.0으로 정규화한 뒤 부드러운 이진화로 글자를 살립니다.
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const flat = lum[i] / Math.max(30, background[i]);
    const v = 255 * smoothstep(0.62, 0.93, flat);
    const adjusted = 255 - v; // 종이=0, 글자=255
    const ink = smoothstep(24, 120, adjusted);
    const val = 255 - ink * 255;
    out[p] = val;
    out[p + 1] = val;
    out[p + 2] = val;
  }
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/** 미리보기용: 캔버스를 복사해 필터를 적용한 캔버스를 돌려줍니다. */
export function filteredCopy(source: HTMLCanvasElement, kind: FilterKind): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = source.width;
  c.height = source.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('캔버스 2D 컨텍스트를 만들 수 없습니다');
  ctx.drawImage(source, 0, 0);
  if (kind === 'original') return c;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  applyFilter(img, kind);
  ctx.putImageData(img, 0, 0);
  return c;
}
