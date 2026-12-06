import type { ScanPage } from '../types';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CameraIcon,
  DownloadIcon,
  EditIcon,
  FileIcon,
  ImageIcon,
  PlusIcon,
  RotateIcon,
  ShareIcon,
  ShieldIcon,
  TrashIcon,
} from './Icons';

interface Props {
  pages: ScanPage[];
  fileName: string;
  busy: boolean;
  shareSupported: boolean;
  onChangeFileName: (name: string) => void;
  onCapture: () => void;
  onPickFiles: () => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onRotatePage: (id: string) => void;
  onDeletePage: (id: string) => void;
  onEditPage: (id: string) => void;
  onSavePdf: () => void;
  onSharePdf: () => void;
  onClearAll: () => void;
}

export function DocumentWorkspace({
  pages,
  fileName,
  busy,
  shareSupported,
  onChangeFileName,
  onCapture,
  onPickFiles,
  onMove,
  onRotatePage,
  onDeletePage,
  onEditPage,
  onSavePdf,
  onSharePdf,
  onClearAll,
}: Props) {
  return (
    <div className="workspace" data-testid="workspace">
      <div className="workspace-head">
        <div>
          <h2>
            내 문서 <span className="count-badge">{pages.length}페이지</span>
          </h2>
          <p>필요한 만큼 이어 찍고, 한 번에 PDF로 저장하세요.</p>
        </div>
        <div className="add-actions">
          <button type="button" className="btn secondary sm" onClick={onCapture}>
            <CameraIcon size={18} /> 촬영
          </button>
          <button type="button" className="btn secondary sm" onClick={onPickFiles} data-testid="add-files">
            <PlusIcon size={18} /> 사진 추가
          </button>
        </div>
      </div>

      <ul className="page-grid">
        {pages.map((page, index) => (
          <li key={page.id} className="page-card" data-testid="page-card" data-page-index={index}>
            <div className="page-thumb">
              <img src={page.thumb} alt={`${index + 1}페이지 미리보기`} />
              <span className="page-number">{index + 1}</span>
            </div>
            <div className="page-tools">
              <button
                type="button"
                className="mini-btn"
                onClick={() => onMove(page.id, -1)}
                disabled={index === 0}
                aria-label={`${index + 1}페이지 앞으로`}
                title="앞으로"
              >
                <ArrowUpIcon size={16} />
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={() => onMove(page.id, 1)}
                disabled={index === pages.length - 1}
                aria-label={`${index + 1}페이지 뒤로`}
                title="뒤로"
              >
                <ArrowDownIcon size={16} />
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={() => onRotatePage(page.id)}
                aria-label={`${index + 1}페이지 90° 회전`}
                title="회전"
                data-testid="rotate-page"
              >
                <RotateIcon size={16} />
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={() => onEditPage(page.id)}
                aria-label={`${index + 1}페이지 꼭짓점·화질 편집`}
                title="편집"
              >
                <EditIcon size={16} />
              </button>
              <button
                type="button"
                className="mini-btn danger"
                onClick={() => onDeletePage(page.id)}
                aria-label={`${index + 1}페이지 삭제`}
                title="삭제"
                data-testid="delete-page"
              >
                <TrashIcon size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <section className="export-card" data-testid="export-card">
        <div className="export-head">
          <span className="export-icon">
            <FileIcon size={22} />
          </span>
          <div>
            <h3>PDF로 저장·공유</h3>
            <p>A4 규격(210 × 297mm) · {pages.length}페이지</p>
          </div>
        </div>

        <label className="file-name-field">
          <span>파일 이름</span>
          <div className="file-name-input">
            <input
              type="text"
              value={fileName}
              onChange={(e) => onChangeFileName(e.target.value)}
              placeholder="스캔문서"
              data-testid="filename-input"
              spellCheck={false}
            />
            <b>.pdf</b>
          </div>
        </label>

        <div className="export-actions">
          <button
            type="button"
            className="btn primary"
            onClick={onSavePdf}
            disabled={busy}
            data-testid="save-pdf"
          >
            <DownloadIcon size={19} /> PDF 저장
          </button>
          <button
            type="button"
            className="btn secondary"
            onClick={onSharePdf}
            disabled={busy}
            data-testid="share-pdf"
          >
            <ShareIcon size={19} /> 공유
          </button>
        </div>

        {!shareSupported && (
          <p className="export-note">
            이 브라우저는 파일 공유를 지원하지 않아 공유 버튼을 누르면 PDF가 다운로드돼요.
          </p>
        )}
        <p className="privacy-note">
          <ShieldIcon size={15} />
          모든 처리는 이 기기 안에서만 이뤄지고, 사진과 PDF는 어디에도 전송되지 않아요.
        </p>
      </section>

      <div className="workspace-foot">
        <button
          type="button"
          className="btn secondary sm"
          onClick={onCapture}
        >
          <CameraIcon size={18} /> 계속 촬영
        </button>
        <button type="button" className="btn secondary sm" onClick={onPickFiles}>
          <ImageIcon size={18} /> 사진 더 추가
        </button>
        <button type="button" className="text-btn danger" onClick={onClearAll}>
          모두 지우기
        </button>
      </div>
    </div>
  );
}
