import { useEffect, useRef, useState } from 'react';
import type { EditorSession } from '../types';
import { type Point, type Quad, clampQuadPoint, quadPointsString } from '../lib/geometry';
import { ArrowLeftIcon, CheckIcon, RotateIcon, SparkleIcon } from './Icons';

interface Props {
  session: EditorSession;
  pageLabel: string;
  onChangeQuad: (quad: Quad) => void;
  onRotate: () => void;
  onRedetect: () => void;
  onReset: () => void;
  onNext: () => void;
  onCancel: () => void;
}

const HANDLE_LABELS = ['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'];

export function CornerEditor({
  session,
  pageLabel,
  onChangeQuad,
  onRotate,
  onRedetect,
  onReset,
  onNext,
  onCancel,
}: Props) {
  const imgRef = useRef<HTMLImageElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragPos, setDragPos] = useState<Point | null>(null);

  const { source, quad } = session;

  const moveCorner = (index: number, clientX: number, clientY: number) => {
    const img = imgRef.current;
    if (!img) return;
    const rect = img.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const p = clampQuadPoint(
      {
        x: ((clientX - rect.left) / rect.width) * source.width,
        y: ((clientY - rect.top) / rect.height) * source.height,
      },
      source.width,
      source.height,
    );
    const next = [...quad] as Quad;
    next[index] = p;
    onChangeQuad(next);
    setDragPos(p);
  };

  useEffect(() => {
    if (dragIndex === null || !dragPos) return;
    const canvas = loupeRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const zoom = 3;
    const srcSize = size / zoom;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    try {
      ctx.drawImage(
        source,
        dragPos.x - srcSize / 2,
        dragPos.y - srcSize / 2,
        srcSize,
        srcSize,
        0,
        0,
        size,
        size,
      );
    } catch {
      /* 경계 밖은 무시 */
    }
    ctx.strokeStyle = 'rgba(47,107,255,0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, size - 2.5, size - 2.5);
  }, [dragIndex, dragPos, source]);

  const loupeClass =
    dragPos && dragIndex !== null
      ? `loupe ${dragPos.y < source.height / 2 ? 'bottom' : 'top'} ${
          dragPos.x < source.width / 2 ? 'right' : 'left'
        }`
      : 'loupe';

  return (
    <div className="screen editor-screen" data-testid="corner-screen">
      <header className="screen-head">
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="취소하고 나가기">
          <ArrowLeftIcon />
        </button>
        <div className="screen-head-text">
          <h1>꼭짓점 맞추기</h1>
          <span>{pageLabel}</span>
        </div>
        <button type="button" className="text-btn" onClick={onRedetect}>
          <SparkleIcon size={16} /> 자동 재감지
        </button>
      </header>

      <div className={`edge-banner ${session.detected ? 'ok' : 'warn'}`} data-testid="detect-banner">
        {session.detected ? (
          <>
            <CheckIcon size={16} />
            <span>종이 윤곽을 자동으로 찾았어요. 필요하면 꼭짓점을 끌어 맞춰 주세요.</span>
          </>
        ) : (
          <span>자동 감지가 어려워 기본 영역으로 표시했어요. 네 꼭짓점을 종이 모서리에 맞춰 주세요.</span>
        )}
      </div>

      <div className="stage-wrap">
        <div className="stage-image">
          <img ref={imgRef} src={session.imageUrl} alt="촬영한 서류 원본" draggable={false} />
          <svg
            className="quad-layer"
            viewBox={`0 0 ${source.width} ${source.height}`}
            preserveAspectRatio="none"
            aria-hidden
          >
            <polygon className="quad-fill" points={quadPointsString(quad)} />
            <polygon className="quad-line" points={quadPointsString(quad)} />
          </svg>
          {quad.map((p, i) => (
            <button
              key={i}
              type="button"
              className={`corner-handle${dragIndex === i ? ' active' : ''}`}
              style={{ left: `${(p.x / source.width) * 100}%`, top: `${(p.y / source.height) * 100}%` }}
              aria-label={`${HANDLE_LABELS[i]} 꼭짓점 조정`}
              data-testid={`corner-handle-${i}`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragIndex(i);
                setDragPos(p);
              }}
              onPointerMove={(e) => {
                if (dragIndex !== i) return;
                moveCorner(i, e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (dragIndex === i) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                  setDragIndex(null);
                  setDragPos(null);
                }
              }}
              onPointerCancel={() => {
                setDragIndex(null);
                setDragPos(null);
              }}
            >
              <span className="handle-dot" />
            </button>
          ))}
          {dragIndex !== null && dragPos && <canvas ref={loupeRef} width={136} height={136} className={loupeClass} />}
        </div>
      </div>

      <div className="editor-tools">
        <button type="button" className="tool-btn" onClick={onRotate} data-testid="rotate-image">
          <RotateIcon size={18} />
          <span>90° 회전</span>
        </button>
        <button type="button" className="tool-btn" onClick={onReset}>
          <span className="tool-dot" />
          <span>전체 영역</span>
        </button>
        <p className="editor-tip">네 점을 종이 모서리에 맞추면 그 안쪽만 반듯하게 펴서 저장해요.</p>
      </div>

      <footer className="sticky-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          취소
        </button>
        <button type="button" className="btn primary wide" onClick={onNext} data-testid="corner-next">
          다음 — 화질 선택
        </button>
      </footer>
    </div>
  );
}
