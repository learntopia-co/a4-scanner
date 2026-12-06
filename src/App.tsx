import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CameraCapture } from './components/CameraCapture';
import { CornerEditor } from './components/CornerEditor';
import { DocumentWorkspace } from './components/DocumentWorkspace';
import { FilterStep } from './components/FilterStep';
import { Home } from './components/Home';
import { ShieldIcon } from './components/Icons';
import type { EditorSession, ScanPage, Screen } from './types';
import { A4_OUT_HEIGHT, A4_OUT_WIDTH, defaultQuad, type Quad, warpToA4 } from './lib/geometry';
import { detectDocumentCorners } from './lib/detect';
import { applyFilter, type FilterKind } from './lib/filters';
import {
  fileToCanvas,
  formatTodayFileName,
  rotateCanvas90,
} from './lib/image';
import { makeThumb, renderA4Page } from './lib/render';
import { buildPdf, canShareFiles, downloadBlob, pdfFileName, sharePdf } from './lib/pdf';

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function createId(): string {
  return `page-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildCorrected(source: HTMLCanvasElement, quad: Quad, filter: FilterKind): HTMLCanvasElement {
  const warped = warpToA4(source, quad, A4_OUT_WIDTH, A4_OUT_HEIGHT);
  if (filter === 'original') return warped;
  const ctx = warped.getContext('2d', { willReadFrequently: true });
  if (!ctx) return warped;
  const img = ctx.getImageData(0, 0, warped.width, warped.height);
  applyFilter(img, filter);
  ctx.putImageData(img, 0, 0);
  return warped;
}

interface Toast {
  text: string;
  kind: 'info' | 'success' | 'error';
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [session, setSession] = useState<EditorSession | null>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [batch, setBatch] = useState<{ index: number; total: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [fileName, setFileName] = useState(() => formatTodayFileName());
  const [shareSupported, setShareSupported] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const probe = new File([new Blob(['x'], { type: 'application/pdf' })], 'probe.pdf', {
        type: 'application/pdf',
      });
      setShareSupported(canShareFiles(probe));
    } catch {
      setShareSupported(false);
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    setToast({ text, kind });
  }, []);

  const openImage = useCallback(
    async (file: File, rest: File[], editingId: string | null, batchInfo: { index: number; total: number } | null) => {
      setBusy('사진을 불러오는 중…');
      await delay(40);
      try {
        const source = await fileToCanvas(file);
        const detection = detectDocumentCorners(source);
        const quad = detection?.quad ?? defaultQuad(source.width, source.height);
        const imageUrl = source.toDataURL('image/jpeg', 0.86);
        setSession({
          source,
          imageUrl,
          quad,
          filter: 'bw',
          fileName: file.name,
          detected: Boolean(detection?.detected),
          confidence: detection?.confidence ?? 0,
          editingId,
        });
        setQueue(rest);
        setBatch(batchInfo);
        setScreen('corners');
      } catch {
        showToast('사진을 불러오지 못했어요. 다른 사진으로 시도해 주세요.', 'error');
      } finally {
        setBusy(null);
      }
    },
    [showToast],
  );

  const openFiles = useCallback(
    async (files: File[]) => {
      const images = files.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name));
      if (images.length === 0) {
        showToast('이미지 파일만 불러올 수 있어요.', 'error');
        return;
      }
      await openImage(images[0], images.slice(1), null, { index: 1, total: images.length });
    },
    [openImage, showToast],
  );

  const handleCapture = useCallback(
    async (canvas: HTMLCanvasElement) => {
      setBusy('촬영한 사진을 분석하는 중…');
      await delay(30);
      try {
        const detection = detectDocumentCorners(canvas);
        setSession({
          source: canvas,
          imageUrl: canvas.toDataURL('image/jpeg', 0.86),
          quad: detection?.quad ?? defaultQuad(canvas.width, canvas.height),
          filter: 'bw',
          fileName: '촬영',
          detected: Boolean(detection?.detected),
          confidence: detection?.confidence ?? 0,
          editingId: null,
        });
        setQueue([]);
        setBatch(null);
        setScreen('corners');
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const handleRotateSource = useCallback(() => {
    setSession((prev) => {
      if (!prev) return prev;
      const rotated = rotateCanvas90(prev.source);
      const detection = detectDocumentCorners(rotated);
      return {
        ...prev,
        source: rotated,
        imageUrl: rotated.toDataURL('image/jpeg', 0.86),
        quad: detection?.quad ?? defaultQuad(rotated.width, rotated.height),
        detected: Boolean(detection?.detected),
        confidence: detection?.confidence ?? 0,
      };
    });
  }, []);

  const handleRedetect = useCallback(() => {
    setSession((prev) => {
      if (!prev) return prev;
      const detection = detectDocumentCorners(prev.source);
      if (!detection) {
        showToast('종이 윤곽을 찾지 못했어요. 꼭짓점을 직접 맞춰 주세요.');
        return { ...prev, detected: false, confidence: 0 };
      }
      return { ...prev, quad: detection.quad, detected: true, confidence: detection.confidence };
    });
  }, [showToast]);

  const handleResetQuad = useCallback(() => {
    setSession((prev) =>
      prev ? { ...prev, quad: defaultQuad(prev.source.width, prev.source.height) } : prev,
    );
  }, []);

  const handleAddPage = useCallback(async () => {
    if (!session) return;
    setBusy('페이지를 만드는 중…');
    await delay(40);
    try {
      const corrected = buildCorrected(session.source, session.quad, session.filter);
      const existing = session.editingId ? pages.find((p) => p.id === session.editingId) : undefined;
      const rotation = existing?.rotation ?? 0;
      const page: ScanPage = {
        id: existing?.id ?? createId(),
        source: session.source,
        quad: session.quad,
        filter: session.filter,
        corrected,
        rotation,
        thumb: makeThumb(corrected, rotation),
        fileName: session.fileName.replace(/\.[^.]+$/, '') || '스캔',
      };

      if (existing) {
        setPages((prev) => prev.map((p) => (p.id === existing.id ? page : p)));
        showToast('페이지를 수정했어요.', 'success');
      } else {
        setPages((prev) => [...prev, page]);
        showToast(`${pages.length + 1}페이지를 추가했어요.`, 'success');
      }

      if (!existing && queue.length > 0) {
        await openImage(queue[0], queue.slice(1), null, {
          index: (batch?.index ?? 1) + 1,
          total: batch?.total ?? queue.length + 1,
        });
      } else {
        setSession(null);
        setQueue([]);
        setBatch(null);
        setScreen('home');
      }
    } catch {
      showToast('페이지를 만들지 못했어요. 다시 시도해 주세요.', 'error');
    } finally {
      setBusy(null);
    }
  }, [session, pages, queue, batch, openImage, showToast]);

  const handleCancelEditor = useCallback(() => {
    setSession(null);
    setQueue([]);
    setBatch(null);
    setScreen('home');
  }, []);

  const handleEditPage = useCallback(
    (id: string) => {
      const page = pages.find((p) => p.id === id);
      if (!page) return;
      setSession({
        source: page.source,
        imageUrl: page.source.toDataURL('image/jpeg', 0.86),
        quad: page.quad,
        filter: page.filter,
        fileName: page.fileName,
        detected: true,
        confidence: 1,
        editingId: page.id,
      });
      setQueue([]);
      setBatch(null);
      setScreen('corners');
    },
    [pages],
  );

  const handleMovePage = useCallback((id: string, direction: -1 | 1) => {
    setPages((prev) => {
      const index = prev.findIndex((p) => p.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }, []);

  const handleRotatePage = useCallback((id: string) => {
    setPages((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const rotation = ((p.rotation + 90) % 360) as ScanPage['rotation'];
        return { ...p, rotation, thumb: makeThumb(p.corrected, rotation) };
      }),
    );
  }, []);

  const handleDeletePage = useCallback((id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleClearAll = useCallback(() => {
    if (pages.length === 0) return;
    if (window.confirm('모든 페이지를 지울까요? 저장하지 않은 스캔은 사라져요.')) {
      setPages([]);
      setFileName(formatTodayFileName());
    }
  }, [pages.length]);

  const pageLabel = useMemo(() => {
    if (!session) return '';
    if (session.editingId) return '페이지 수정';
    if (batch && batch.total > 1) return `${batch.index} / ${batch.total}장`;
    return '새 페이지';
  }, [session, batch]);

  const makePdf = useCallback(() => {
    const sources = pages.map((p) => ({ canvas: renderA4Page(p.corrected, p.rotation) }));
    return buildPdf(sources, fileName);
  }, [pages, fileName]);

  const handleSavePdf = useCallback(() => {
    if (pages.length === 0) return;
    setBusy('PDF를 만드는 중…');
    window.setTimeout(() => {
      try {
        const blob = makePdf();
        downloadBlob(blob, pdfFileName(fileName));
        showToast(`PDF를 저장했어요 · ${pages.length}페이지`, 'success');
      } catch {
        showToast('PDF를 만들지 못했어요. 다시 시도해 주세요.', 'error');
      } finally {
        setBusy(null);
      }
    }, 60);
  }, [pages.length, makePdf, fileName, showToast]);

  const handleSharePdf = useCallback(() => {
    if (pages.length === 0) return;
    setBusy('공유할 PDF를 만드는 중…');
    window.setTimeout(async () => {
      try {
        const blob = makePdf();
        const name = pdfFileName(fileName);
        const outcome = await sharePdf(blob, name, fileName);
        if (outcome === 'shared') {
          showToast('PDF를 공유했어요.', 'success');
        } else if (outcome === 'cancelled') {
          showToast('공유를 취소했어요.');
        } else {
          downloadBlob(blob, name);
          showToast('이 브라우저는 공유를 지원하지 않아 PDF로 다운로드했어요.');
        }
      } catch {
        showToast('PDF를 만들지 못했어요. 다시 시도해 주세요.', 'error');
      } finally {
        setBusy(null);
      }
    }, 60);
  }, [pages.length, makePdf, fileName, showToast]);

  const openFileDialog = () => fileInputRef.current?.click();
  const openCameraApp = () => cameraInputRef.current?.click();

  return (
    <div className="app">
      {screen !== 'capture' && (
        <header className="app-header">
          <div className="brand">
            <span className="brand-mark">A4</span>
            <div className="brand-text">
              <strong>A4 스캔</strong>
              <small>서류만 반듯하게</small>
            </div>
          </div>
          <span className="local-badge">
            <ShieldIcon size={14} /> 기기 안에서만
          </span>
        </header>
      )}

      <main className="app-main">
        {screen === 'home' &&
          (pages.length === 0 ? (
            <Home
              onCapture={() => setScreen('capture')}
              onPickFiles={openFileDialog}
              onPickCameraApp={openCameraApp}
              onDropFiles={(files) => void openFiles(files)}
            />
          ) : (
            <DocumentWorkspace
              pages={pages}
              fileName={fileName}
              busy={busy !== null}
              shareSupported={shareSupported}
              onChangeFileName={setFileName}
              onCapture={() => setScreen('capture')}
              onPickFiles={openFileDialog}
              onMove={handleMovePage}
              onRotatePage={handleRotatePage}
              onDeletePage={handleDeletePage}
              onEditPage={handleEditPage}
              onSavePdf={handleSavePdf}
              onSharePdf={handleSharePdf}
              onClearAll={handleClearAll}
            />
          ))}

        {screen === 'corners' && session && (
          <CornerEditor
            session={session}
            pageLabel={pageLabel}
            onChangeQuad={(quad) => setSession((prev) => (prev ? { ...prev, quad } : prev))}
            onRotate={handleRotateSource}
            onRedetect={handleRedetect}
            onReset={handleResetQuad}
            onNext={() => setScreen('filter')}
            onCancel={handleCancelEditor}
          />
        )}

        {screen === 'filter' && session && (
          <FilterStep
            session={session}
            filter={session.filter}
            pageLabel={pageLabel}
            busy={busy !== null}
            onChangeFilter={(filter) => setSession((prev) => (prev ? { ...prev, filter } : prev))}
            onAdd={() => void handleAddPage()}
            onBack={() => setScreen('corners')}
          />
        )}
      </main>

      {screen === 'capture' && (
        <CameraCapture
          onCapture={(canvas) => void handleCapture(canvas)}
          onClose={() => setScreen('home')}
          onPickFile={openFileDialog}
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="file-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void openFiles(files);
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="camera-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          void openFiles(files);
        }}
      />

      {busy && (
        <div className="busy-overlay" role="status" aria-live="polite" data-testid="busy">
          <span className="spinner" />
          <p>{busy}</p>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.kind}`} role="status" data-testid="toast">
          {toast.text}
        </div>
      )}
    </div>
  );
}
