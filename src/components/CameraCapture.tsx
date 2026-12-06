import { useEffect, useRef, useState } from 'react';
import { downscaleCanvas } from '../lib/image';
import { CameraIcon, CloseIcon, ImageIcon } from './Icons';

interface Props {
  onCapture: (canvas: HTMLCanvasElement) => void;
  onClose: () => void;
  onPickFile: () => void;
}

export function CameraCapture({ onCapture, onClose, onPickFile }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [capturedFlash, setCapturedFlash] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('이 브라우저에서는 실시간 카메라를 열 수 없어요. 사진을 불러와 주세요.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 2560 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
          setReady(true);
        }
      } catch {
        if (!cancelled) {
          setError('카메라 권한이 없거나 카메라를 찾지 못했어요. 사진으로 불러와 주세요.');
        }
      }
    }
    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  const handleShoot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = downscaleCanvas(video);
    setCapturedFlash(true);
    window.setTimeout(() => setCapturedFlash(false), 220);
    onCapture(canvas);
  };

  return (
    <div className="camera-screen" data-testid="camera-screen">
      <div className="camera-top">
        <button type="button" className="icon-btn on-dark" onClick={onClose} aria-label="카메라 닫기">
          <CloseIcon />
        </button>
        <div className="camera-top-title">
          <strong>A4 서류 촬영</strong>
          <span>위에서 곧게, 종이 전체가 보이게</span>
        </div>
        <button type="button" className="text-btn on-dark" onClick={onPickFile}>
          사진 선택
        </button>
      </div>

      <div className={`camera-stage${capturedFlash ? ' flash' : ''}`}>
        <video ref={videoRef} playsInline muted className="camera-video" />
        <div className="camera-guide" aria-hidden>
          <span className="guide-corner tl" />
          <span className="guide-corner tr" />
          <span className="guide-corner br" />
          <span className="guide-corner bl" />
          <span className="guide-tag">A4</span>
        </div>
        {!ready && !error && <div className="camera-loading">카메라를 준비하고 있어요…</div>}
        {error && (
          <div className="camera-error">
            <p>{error}</p>
            <button type="button" className="btn primary" onClick={onPickFile}>
              <ImageIcon size={18} />
              사진 불러오기
            </button>
          </div>
        )}
      </div>

      <div className="camera-bottom">
        <p className="camera-hint">종이 네 모서리가 가이드 안에 들어오면 촬영하세요</p>
        <button
          type="button"
          className="shutter"
          onClick={handleShoot}
          disabled={!ready}
          aria-label="촬영"
          data-testid="shutter"
        >
          <CameraIcon size={26} />
        </button>
      </div>
    </div>
  );
}
