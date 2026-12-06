import type { FilterKind } from './lib/filters';
import type { Quad } from './lib/geometry';

export interface ScanPage {
  id: string;
  /** 회전이 반영된 원본 캔버스 */
  source: HTMLCanvasElement;
  quad: Quad;
  filter: FilterKind;
  /** A4(1240×1754)로 원근 보정 + 필터 적용된 캔버스 */
  corrected: HTMLCanvasElement;
  rotation: 0 | 90 | 180 | 270;
  thumb: string;
  fileName: string;
}

export interface EditorSession {
  source: HTMLCanvasElement;
  imageUrl: string;
  quad: Quad;
  filter: FilterKind;
  fileName: string;
  detected: boolean;
  confidence: number;
  editingId: string | null;
}

export type Screen = 'home' | 'capture' | 'corners' | 'filter';
