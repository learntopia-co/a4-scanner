/**
 * 기하 유틸리티: 4점 정렬, 원근 변환(호모그래피), 워프.
 * 외부 라이브러리 없이 순수 TypeScript로 계산합니다.
 */

export interface Point {
  x: number;
  y: number;
}

/** 좌상 → 우상 → 우하 → 좌하 순서의 A4 종이 네 꼭짓점 */
export type Quad = [Point, Point, Point, Point];

export const A4_RATIO = 297 / 210; // 1.4142...
export const A4_OUT_WIDTH = 1240;
export const A4_OUT_HEIGHT = 1754; // 1240 * 1.41451 ≈ 1754 (A4 비율 유지)

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function polygonArea(pts: Point[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export function centroid(pts: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}

/**
 * 꼭짓점 네 개를 좌상·우상·우하·좌하로 정렬합니다.
 * (x + y)가 가장 작은 점이 좌상, 가장 큰 점이 우하.
 * (x - y)가 가장 큰 점이 우상, 가장 작은 점이 좌하.
 */
export function orderQuad(points: Point[]): Quad {
  if (points.length !== 4) throw new Error('orderQuad: 4개의 점이 필요합니다');
  const bySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y));
  const tl = bySum[0];
  const br = bySum[3];
  const rest = bySum.slice(1, 3);
  const [tr, bl] =
    rest[0].x - rest[0].y >= rest[1].x - rest[1].y ? [rest[0], rest[1]] : [rest[1], rest[0]];
  return [tl, tr, br, bl];
}

/** 사각형을 중심에서 바깥으로 scale 배만큼 넓힙니다(종이 테두리 잘림 방지). */
export function expandQuad(quad: Quad, scale: number, maxW: number, maxH: number): Quad {
  const c = centroid(quad);
  return quad.map((p) => ({
    x: Math.min(maxW - 0.5, Math.max(0.5, c.x + (p.x - c.x) * scale)),
    y: Math.min(maxH - 0.5, Math.max(0.5, c.y + (p.y - c.y) * scale)),
  })) as Quad;
}

/** 오목한(자기교차) 사각형인지 검사합니다. */
export function isConvexQuad(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * 목적 사각형(0,0)-(w,0)-(w,h)-(0,h) → 원본 네 점으로 가는 호모그래피를 구합니다.
 * 반환값은 3x3 행렬(길이 9, row-major)이며, 목적 좌표를 원본 좌표로 매핑합니다.
 */
export function homographyFromRect(w: number, h: number, quad: Quad): number[] {
  // (u,v) → (x,y) 대응 4쌍으로 8원 연립방정식 풀이
  const srcDst: Array<[number, number, number, number]> = [
    [0, 0, quad[0].x, quad[0].y],
    [w, 0, quad[1].x, quad[1].y],
    [w, h, quad[2].x, quad[2].y],
    [0, h, quad[3].x, quad[3].y],
  ];

  const A: number[][] = [];
  const b: number[] = [];
  for (const [u, v, x, y] of srcDst) {
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }
  const hvec = solveLinearSystem(A, b);
  return [hvec[0], hvec[1], hvec[2], hvec[3], hvec[4], hvec[5], hvec[6], hvec[7], 1];
}

/** 가우스 소거법(부분 피벗)으로 Ax = b를 풉니다. */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    }
    if (Math.abs(m[pivot][col]) < 1e-12) {
      throw new Error('homography: 특이 행렬');
    }
    [m[col], m[pivot]] = [m[pivot], m[col]];
    const pv = m[col][col];
    for (let c = col; c <= n; c++) m[col][c] /= pv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row) => row[n]);
}

/**
 * 원본 이미지를 네 점 기준으로 A4 비율 사각형으로 원근 보정합니다.
 * 역방향 매핑 + 쌍선형 보간.
 */
export function warpToA4(
  source: HTMLCanvasElement,
  quad: Quad,
  outWidth = A4_OUT_WIDTH,
  outHeight = A4_OUT_HEIGHT,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = outWidth;
  out.height = outHeight;
  const octx = out.getContext('2d');
  if (!octx) throw new Error('캔버스 2D 컨텍스트를 만들 수 없습니다');
  const sctx = source.getContext('2d', { willReadFrequently: true });
  if (!sctx) throw new Error('캔버스 2D 컨텍스트를 만들 수 없습니다');

  const src = sctx.getImageData(0, 0, source.width, source.height);
  const sw = source.width;
  const sh = source.height;
  const sd = src.data;
  const od = octx.createImageData(outWidth, outHeight);
  const dd = od.data;

  const H = homographyFromRect(outWidth, outHeight, quad);

  // 감지 오차로 남는 가장자리 배경(검은 테)을 조금 안쪽에서 샘플링해 잘라냅니다.
  const margin = Math.round(Math.min(outWidth, outHeight) * 0.008);
  const uScale = (outWidth - margin * 2) / outWidth;
  const vScale = (outHeight - margin * 2) / outHeight;

  for (let y = 0; y < outHeight; y++) {
    for (let x = 0; x < outWidth; x++) {
      const u = margin + (x + 0.5) * uScale;
      const v = margin + (y + 0.5) * vScale;
      const den = H[6] * u + H[7] * v + H[8];
      const sxRaw = (H[0] * u + H[1] * v + H[2]) / den;
      const syRaw = (H[3] * u + H[4] * v + H[5]) / den;

      const sx = Math.min(sw - 1.001, Math.max(0, sxRaw - 0.5));
      const sy = Math.min(sh - 1.001, Math.max(0, syRaw - 0.5));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x0 + 1) * 4;
      const i01 = ((y0 + 1) * sw + x0) * 4;
      const i11 = ((y0 + 1) * sw + x0 + 1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      const o = (y * outWidth + x) * 4;
      dd[o] = sd[i00] * w00 + sd[i10] * w10 + sd[i01] * w01 + sd[i11] * w11;
      dd[o + 1] = sd[i00 + 1] * w00 + sd[i10 + 1] * w10 + sd[i01 + 1] * w01 + sd[i11 + 1] * w11;
      dd[o + 2] = sd[i00 + 2] * w00 + sd[i10 + 2] * w10 + sd[i01 + 2] * w01 + sd[i11 + 2] * w11;
      dd[o + 3] = 255;
    }
  }
  octx.putImageData(od, 0, 0);
  return out;
}

export function quadPointsString(quad: Quad): string {
  return quad.map((p) => `${p.x},${p.y}`).join(' ');
}

export function clampQuadPoint(p: Point, w: number, h: number): Point {
  return { x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) };
}

/** 기본 사각형: 이미지 안쪽으로 여백을 둔 A4 비율 상자가 아니라, 프레임 전체에서 4% 안쪽 사각형 */
export function defaultQuad(w: number, h: number): Quad {
  const mx = w * 0.04;
  const my = h * 0.04;
  return [
    { x: mx, y: my },
    { x: w - mx, y: my },
    { x: w - mx, y: h - my },
    { x: mx, y: h - my },
  ];
}
