import { useRef, useState } from 'react';
import { CameraIcon, ImageIcon, ShieldIcon, SparkleIcon } from './Icons';

interface Props {
  onCapture: () => void;
  onPickFiles: () => void;
  onPickCameraApp: () => void;
  onDropFiles: (files: File[]) => void;
}

export function Home({ onCapture, onPickFiles, onPickCameraApp, onDropFiles }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const dragDepth = useRef(0);

  return (
    <div className="home">
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">
            <SparkleIcon size={15} /> 자동 종이 감지 · 원근 보정
          </span>
          <h1>
            A4 서류만 <em>반듯하게</em>
            <br />
            찍어서 PDF로
          </h1>
          <p>
            비스듬히 찍어도 종이 네 모서리를 찾아 펴 주고, 여러 장을 한 번에
            A4 PDF로 저장하거나 공유합니다. 로그인 없이 기기 안에서만 처리돼요.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary lg" onClick={onCapture} data-testid="open-camera">
              <CameraIcon size={22} />
              카메라로 촬영
            </button>
            <button type="button" className="btn secondary lg" onClick={onPickFiles} data-testid="pick-files">
              <ImageIcon size={22} />
              사진 불러오기
            </button>
          </div>
          <button type="button" className="link-btn" onClick={onPickCameraApp}>
            휴대폰 기본 카메라 앱으로 찍기
          </button>
        </div>

        <div className="hero-art" aria-hidden>
          <div className="art-before">
            <svg viewBox="0 0 200 150">
              <rect x="0" y="0" width="200" height="150" rx="14" fill="#1b2437" />
              <polygon points="52,30 168,42 150,128 34,116" fill="#f7f8fb" />
              <polygon points="52,30 168,42 150,128 34,116" fill="none" stroke="#5b8cff" strokeWidth="2.4" />
              {[
                [52, 30],
                [168, 42],
                [150, 128],
                [34, 116],
              ].map(([x, y]) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r="5.4" fill="#2f6bff" stroke="#fff" strokeWidth="2" />
              ))}
              {[58, 70, 82, 94].map((y, i) => (
                <rect key={y} x={62 + i * 2} y={y} width={74 - i * 4} height="4" rx="2" fill="#c9d1e2" />
              ))}
            </svg>
          </div>
          <div className="art-arrow">
            <svg viewBox="0 0 60 24">
              <path d="M2 12h50" stroke="#94a3b8" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="5 5" />
              <path d="m46 5 8 7-8 7" fill="none" stroke="#2f6bff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="art-after">
            <svg viewBox="0 0 130 180">
              <rect x="0" y="0" width="130" height="180" rx="8" fill="#ffffff" />
              <rect x="0" y="0" width="130" height="180" rx="8" fill="none" stroke="#dbe3f0" strokeWidth="1.6" />
              <rect x="14" y="16" width="46" height="7" rx="3" fill="#0b1220" opacity="0.82" />
              {[38, 50, 62, 74, 86, 98, 110, 122, 134, 146].map((y, i) => (
                <rect key={y} x="14" y={y} width={i % 4 === 3 ? 62 : 100} height="4" rx="2" fill="#c8d2e3" />
              ))}
              <rect x="76" y="150" width="40" height="16" rx="4" fill="none" stroke="#e05b5b" strokeWidth="2" opacity="0.7" />
            </svg>
            <span className="art-tag">A4</span>
          </div>
        </div>
      </section>

      <div
        className={`dropzone${dragOver ? ' over' : ''}`}
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepth.current += 1;
          setDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          dragDepth.current -= 1;
          if (dragDepth.current <= 0) {
            dragDepth.current = 0;
            setDragOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepth.current = 0;
          setDragOver(false);
          const files = Array.from(e.dataTransfer.files ?? []);
          if (files.length) onDropFiles(files);
        }}
        onClick={onPickFiles}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onPickFiles();
        }}
        data-testid="dropzone"
      >
        <span className="dropzone-icon">
          <ImageIcon size={24} />
        </span>
        <div>
          <strong>여기로 사진을 끌어다 놓아도 돼요</strong>
          <small>JPG · PNG · HEIC · 한 번에 여러 장 선택 가능</small>
        </div>
      </div>

      <ul className="feature-list">
        <li>
          <span className="feature-num">1</span>
          <div>
            <strong>종이 네 모서리 자동 감지</strong>
            <small>어두운 배경에서도 A4 윤곽을 찾아냅니다.</small>
          </div>
        </li>
        <li>
          <span className="feature-num">2</span>
          <div>
            <strong>비스듬함을 반듯하게</strong>
            <small>원근 변환으로 A4 비율(1 : 1.414)에 맞춰 펴 줍니다.</small>
          </div>
        </li>
        <li>
          <span className="feature-num">3</span>
          <div>
            <strong>여러 장을 한 파일로</strong>
            <small>순서 조정, 회전, 삭제 후 210 × 297mm PDF 저장·공유.</small>
          </div>
        </li>
      </ul>

      <p className="privacy-banner">
        <ShieldIcon size={16} />
        서버·계정 없이 브라우저 안에서만 처리돼요.
      </p>
    </div>
  );
}
