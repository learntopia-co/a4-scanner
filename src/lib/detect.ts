/**
 * A4 종이 네 꼭짓점 자동 검출 — 순수 TypeScript.
 *
 * 1차(밝기 기반) 파이프라인
 *  1) 검출용으로 축소(긴 변 560px)
 *  2) 그레이스케일 + 박스 블러
 *  3) Otsu 임계값으로 '밝은 종이' 영역 이진화  (조명이 고른 사진에 강함)
 *  4) 가장 큰 연결 요소(종이 후보) 추출
 *  5) 외곽선의 볼록 껍질(convex hull) 계산
 *  6) 껍질 위에서 최대 면적 사각형(4점) 탐색
 *  7) 타당성 검사 후 살짝 바깥으로 확장
 *
 * 2차(윤곽선 기반) 폴백 — 종이와 배경 밝기가 비슷해 1차가 실패했을 때
 *  1) Sobel 그래디언트로 윤곽선 추출
 *  2) 윤곽선을 잇고 가장 큰 덩어리의 볼록 껍질 → 최대 면적 사각형
 *  3) 사각형 안쪽이 바깥보다 확실히 밝은지 검사
 *
 * 둘 다 실패하면 null을 돌려주고, 호출부가 안전한 기본 사각형으로 대체합니다.
 */

import {
  type Point,
  type Quad,
  expandQuad,
  isConvexQuad,
  orderQuad,
  polygonArea,
  distance,
} from './geometry';

const DETECT_MAX_SIDE = 560;

export interface DetectResult {
  quad: Quad;
  /** 0~1, 검출 신뢰도(종이 후보 영역에서 사각형이 차지한 비율) */
  confidence: number;
  detected: boolean;
  /** 어떤 방식으로 찾았는지 (진단·표시용) */
  source?: 'brightness' | 'edges';
}

/** 축소된 캔버스의 픽셀에서 종이 네 꼭짓점을 찾습니다. 좌표는 원본(source) 기준입니다. */
export function detectDocumentCorners(source: HTMLCanvasElement): DetectResult | null {
  const scale = Math.min(1, DETECT_MAX_SIDE / Math.max(source.width, source.height));
  const w = Math.max(8, Math.round(source.width * scale));
  const h = Math.max(8, Math.round(source.height * scale));

  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const ctx = small.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const gray = new Float32Array(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  const blurred = boxBlur(gray, w, h, 2);

  let quadSmall: Quad | null = null;
  let fill = 0;
  let sourceKind: DetectResult['source'] = 'brightness';

  // ---------- 1차: 밝기 기반 ----------
  const threshold = otsuThreshold(blurred);
  const mask = new Uint8Array(w * h);
  let brightCount = 0;
  for (let i = 0; i < mask.length; i++) {
    if (blurred[i] > threshold) {
      mask[i] = 1;
      brightCount++;
    }
  }
  const brightRatio = brightCount / mask.length;
  // 거의 전체가 밝으면(종이가 화면을 다 채움) 밝기 분리로는 판단할 수 없습니다.
  if (brightRatio <= 0.985 && brightRatio >= 0.02) {
    const component = largestComponent(mask, w, h);
    if (component && component.area >= mask.length * 0.04) {
      const hull = hullOfComponent(component.pixels, mask, w, h);
      const candidate = hull.length >= 4 ? maxAreaQuad(hull) : null;
      if (candidate) {
        const hullArea = Math.abs(polygonArea(hull));
        const quadArea = Math.abs(polygonArea(candidate));
        const ratio = hullArea > 0 ? quadArea / hullArea : 0;
        if (ratio >= 0.62 && quadArea >= w * h * 0.04) {
          quadSmall = candidate;
          fill = ratio;
        }
      }
    }
  }

  // ---------- 2차: 윤곽선(Sobel) 기반 ----------
  if (!quadSmall) {
    const edgeQuad = detectByEdges(blurred, w, h);
    if (edgeQuad) {
      quadSmall = edgeQuad.quad;
      fill = edgeQuad.fill;
      sourceKind = 'edges';
    }
  }
  if (!quadSmall) return null;

  const inv = 1 / scale;
  const scaled: Quad = quadSmall.map((p) => ({
    x: Math.min(source.width, Math.max(0, p.x * inv)),
    y: Math.min(source.height, Math.max(0, p.y * inv)),
  })) as Quad;

  const ordered = orderQuad(scaled);
  if (!isConvexQuad(ordered)) return null;

  // 꼭짓점이 너무 가까우면(찌그러진 사각형) 폴백
  for (let i = 0; i < 4; i++) {
    const a = ordered[i];
    const b = ordered[(i + 1) % 4];
    if (distance(a, b) < Math.min(source.width, source.height) * 0.08) return null;
  }

  // 임계값 때문에 종이 테두리가 살짝 안쪽으로 잘리므로 0.4% 바깥으로 넓힙니다.
  const expanded = expandQuad(ordered, 1.004, source.width, source.height);
  return { quad: expanded, confidence: Math.min(1, fill), detected: true, source: sourceKind };
}

function hullOfComponent(pixels: number[], mask: Uint8Array, w: number, h: number): Point[] {
  const border: Point[] = [];
  for (const idx of pixels) {
    const x = idx % w;
    const y = (idx / w) | 0;
    if (
      (x > 0 && !mask[idx - 1]) ||
      (x < w - 1 && !mask[idx + 1]) ||
      (y > 0 && !mask[idx - w]) ||
      (y < h - 1 && !mask[idx + w])
    ) {
      border.push({ x, y });
    }
  }
  return border.length >= 8 ? convexHull(border) : [];
}

/** Sobel 그래디언트 → 윤곽선 덩어리 → 볼록 껍질 → 최대 면적 사각형 */
function detectByEdges(gray: Float32Array, w: number, h: number): { quad: Quad; fill: number } | null {
  const mag = new Float32Array(w * h);
  let sum = 0;
  let sumSq = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx =
        -gray[i - w - 1] - 2 * gray[i - 1] - gray[i + w - 1] +
        gray[i - w + 1] + 2 * gray[i + 1] + gray[i + w + 1];
      const gy =
        -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] +
        gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
      const m = Math.hypot(gx, gy);
      mag[i] = m;
      sum += m;
      sumSq += m * m;
    }
  }
  const n = w * h;
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  const thr = Math.max(24, mean + 1.6 * std);

  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (mag[i] > thr) mask[i] = 1;

  // 윤곽선을 살짝 굵게(4-이웃 확장) 해서 끊어진 선을 잇습니다.
  const grown = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      grown[i] = 1;
      if (x > 0) grown[i - 1] = 1;
      if (x < w - 1) grown[i + 1] = 1;
      if (y > 0) grown[i - w] = 1;
      if (y < h - 1) grown[i + w] = 1;
    }
  }

  const component = largestComponent(grown, w, h);
  if (!component || component.area < n * 0.004) return null;
  const hull = hullOfComponent(component.pixels, grown, w, h);
  if (hull.length < 4) return null;
  const quad = maxAreaQuad(hull);
  if (!quad) return null;

  const quadArea = Math.abs(polygonArea(quad));
  const hullArea = Math.abs(polygonArea(hull));
  const fill = hullArea > 0 ? quadArea / hullArea : 0;
  if (fill < 0.8) return null;
  if (quadArea < w * h * 0.08 || quadArea > w * h * 0.97) return null;

  // 사각형 안쪽이 바깥보다 확실히 밝아야 '종이'로 인정합니다.
  const inside = meanBrightnessInQuad(gray, w, h, quad, 0.8);
  const outside = meanBrightnessOutsideQuad(gray, w, h, quad);
  if (inside - outside < 18) return null;

  return { quad, fill };
}

function meanBrightnessInQuad(gray: Float32Array, w: number, h: number, quad: Quad, inset: number): number {
  let sum = 0;
  let count = 0;
  const steps = 24;
  for (let iy = 0; iy < steps; iy++) {
    for (let ix = 0; ix < steps; ix++) {
      const u = (ix + 0.5) / steps;
      const v = (iy + 0.5) / steps;
      const p = bilinearQuad(quad, inset + (u * (1 - 2 * inset)), inset + (v * (1 - 2 * inset)));
      const x = Math.min(w - 1, Math.max(0, Math.round(p.x)));
      const y = Math.min(h - 1, Math.max(0, Math.round(p.y)));
      sum += gray[y * w + x];
      count++;
    }
  }
  return count ? sum / count : 0;
}

function meanBrightnessOutsideQuad(gray: Float32Array, w: number, h: number, quad: Quad): number {
  let sum = 0;
  let count = 0;
  const step = 4;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (!pointInQuad(x, y, quad)) {
        sum += gray[y * w + x];
        count++;
      }
    }
  }
  return count ? sum / count : 0;
}

/** 사각형 내부의 (u,v)(0~1) 좌표점을 실제 좌표로 변환 (쌍선형) */
function bilinearQuad(quad: Quad, u: number, v: number): Point {
  const top = { x: quad[0].x + (quad[1].x - quad[0].x) * u, y: quad[0].y + (quad[1].y - quad[0].y) * u };
  const bottom = { x: quad[3].x + (quad[2].x - quad[3].x) * u, y: quad[3].y + (quad[2].y - quad[3].y) * u };
  return { x: top.x + (bottom.x - top.x) * v, y: top.y + (bottom.y - top.y) * v };
}

function pointInQuad(x: number, y: number, quad: Quad): boolean {
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const xi = quad[i].x;
    const yi = quad[i].y;
    const xj = quad[j].x;
    const yj = quad[j].y;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function otsuThreshold(values: Float32Array): number {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < values.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i])));
    hist[v]++;
  }
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) {
      bestVar = between;
      best = t;
    }
  }
  return best;
}

function boxBlur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  if (radius <= 0) return src;
  const integralA = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      rowSum += src[y * w + x];
      integralA[(y + 1) * (w + 1) + (x + 1)] = integralA[y * (w + 1) + (x + 1)] + rowSum;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const a = integralA[(y1 + 1) * (w + 1) + (x1 + 1)];
      const b = integralA[y0 * (w + 1) + (x1 + 1)];
      const c = integralA[(y1 + 1) * (w + 1) + x0];
      const d = integralA[y0 * (w + 1) + x0];
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);
      out[y * w + x] = (a - b - c + d) / count;
    }
  }
  return out;
}

interface Component {
  pixels: number[];
  area: number;
}

function largestComponent(mask: Uint8Array, w: number, h: number): Component | null {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let bestPixels: number[] | null = null;
  let bestArea = 0;

  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    const pixels: number[] = [];
    while (head < tail) {
      const idx = queue[head++];
      pixels.push(idx);
      const x = idx % w;
      const y = (idx / w) | 0;
      if (x > 0) {
        const n = idx - 1;
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (x < w - 1) {
        const n = idx + 1;
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = idx - w;
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
      if (y < h - 1) {
        const n = idx + w;
        if (mask[n] && !visited[n]) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    if (pixels.length > bestArea) {
      bestArea = pixels.length;
      bestPixels = pixels;
    }
  }
  if (!bestPixels) return null;
  return { pixels: bestPixels, area: bestArea };
}

function convexHull(points: Point[]): Point[] {
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function distToLine(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return distance(p, a);
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
}

/** 볼록 껍질 위의 네 점으로 만드는 최대 면적 사각형을 찾습니다. */
function maxAreaQuad(hull: Point[]): Quad | null {
  let pts = hull;
  if (pts.length > 120) {
    const step = pts.length / 120;
    const sampled: Point[] = [];
    for (let i = 0; i < pts.length; i += step) sampled.push(pts[Math.floor(i)]);
    pts = sampled;
  }
  const m = pts.length;
  if (m < 4) return null;

  let best: Quad | null = null;
  let bestArea = -1;

  for (let i = 0; i < m; i++) {
    for (let j = i + 2; j < m; j++) {
      if (i === 0 && j === m - 1) continue;
      let k = -1;
      let kd = -1;
      for (let a = i + 1; a < j; a++) {
        const d = distToLine(pts[a], pts[i], pts[j]);
        if (d > kd) {
          kd = d;
          k = a;
        }
      }
      let l = -1;
      let ld = -1;
      for (let b = j + 1; b < m; b++) {
        const d = distToLine(pts[b], pts[i], pts[j]);
        if (d > ld) {
          ld = d;
          l = b;
        }
      }
      for (let b = 0; b < i; b++) {
        const d = distToLine(pts[b], pts[i], pts[j]);
        if (d > ld) {
          ld = d;
          l = b;
        }
      }
      if (k < 0 || l < 0) continue;
      const quad: Quad = [pts[i], pts[k], pts[j], pts[l]];
      const area = Math.abs(polygonArea(quad));
      if (area > bestArea) {
        bestArea = area;
        best = quad;
      }
    }
  }
  return best;
}
