import { useEffect, useMemo, useRef } from 'react';
import type { EditorSession } from '../types';
import { A4_RATIO, warpToA4 } from '../lib/geometry';
import { FILTERS, type FilterKind, filteredCopy } from '../lib/filters';
import { downscaleCanvas } from '../lib/image';
import { ArrowLeftIcon, CheckIcon } from './Icons';

interface Props {
  session: EditorSession;
  filter: FilterKind;
  pageLabel: string;
  busy: boolean;
  onChangeFilter: (kind: FilterKind) => void;
  onAdd: () => void;
  onBack: () => void;
}

export function FilterStep({ session, filter, pageLabel, busy, onChangeFilter, onAdd, onBack }: Props) {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const preview = useMemo(() => {
    const width = 760;
    return warpToA4(session.source, session.quad, width, Math.round(width * A4_RATIO));
  }, [session.source, session.quad]);

  const thumbs = useMemo(() => {
    const small = downscaleCanvas(preview, 150);
    return FILTERS.map((meta) => ({
      ...meta,
      url: filteredCopy(small, meta.kind).toDataURL('image/jpeg', 0.82),
    }));
  }, [preview]);

  useEffect(() => {
    const target = previewCanvasRef.current;
    if (!target) return;
    target.width = preview.width;
    target.height = preview.height;
    const ctx = target.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(filteredCopy(preview, filter), 0, 0);
  }, [preview, filter]);

  return (
    <div className="screen filter-screen" data-testid="filter-screen">
      <header className="screen-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="꼭짓점 다시 맞추기">
          <ArrowLeftIcon />
        </button>
        <div className="screen-head-text">
          <h1>화질 선택</h1>
          <span>{pageLabel}</span>
        </div>
      </header>

      <div className="filter-body">
        <div className="filter-preview">
          <canvas ref={previewCanvasRef} className="preview-canvas" data-testid="filter-preview" />
          {busy && <div className="preview-busy">페이지를 만드는 중…</div>}
        </div>

        <div className="filter-chips" role="radiogroup" aria-label="스캔 화질">
          {thumbs.map((item) => (
            <button
              key={item.kind}
              type="button"
              role="radio"
              aria-checked={filter === item.kind}
              className={`filter-chip${filter === item.kind ? ' selected' : ''}`}
              onClick={() => onChangeFilter(item.kind)}
              data-testid={`filter-${item.kind}`}
            >
              <span className="chip-thumb">
                <img src={item.url} alt="" />
                {filter === item.kind && (
                  <span className="chip-check">
                    <CheckIcon size={14} />
                  </span>
                )}
              </span>
              <span className="chip-text">
                <strong>{item.label}</strong>
                <small>{item.hint}</small>
              </span>
            </button>
          ))}
        </div>
      </div>

      <footer className="sticky-actions">
        <button type="button" className="btn ghost" onClick={onBack}>
          이전
        </button>
        <button type="button" className="btn primary wide" onClick={onAdd} disabled={busy} data-testid="add-page">
          {session.editingId ? '페이지 수정 저장' : '페이지로 추가'}
        </button>
      </footer>
    </div>
  );
}
