/** 실제 A4 규격(210×297mm) 다중 페이지 PDF 생성 */

import { jsPDF } from 'jspdf';
import { sanitizeFileName } from './image';

export interface PdfPageSource {
  canvas: HTMLCanvasElement;
}

export function buildPdf(pages: PdfPageSource[], rawFileName: string): Blob {
  if (pages.length === 0) throw new Error('PDF로 만들 페이지가 없습니다');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
  doc.setProperties({
    title: sanitizeFileName(rawFileName),
    subject: 'A4 스캔 문서',
    creator: 'A4 스캔',
  });

  pages.forEach((page, index) => {
    if (index > 0) doc.addPage('a4', 'portrait');
    const dataUrl = page.canvas.toDataURL('image/jpeg', 0.92);
    doc.addImage(dataUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  return doc.output('blob');
}

export function pdfFileName(rawFileName: string): string {
  return `${sanitizeFileName(rawFileName)}.pdf`;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function canShareFiles(file: File): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data?: ShareData) => Promise<void>;
  };
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try {
    return nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export type ShareOutcome = 'shared' | 'cancelled' | 'unsupported' | 'failed';

export async function sharePdf(blob: Blob, fileName: string, title: string): Promise<ShareOutcome> {
  const file = new File([blob], fileName, { type: 'application/pdf' });
  if (!canShareFiles(file)) return 'unsupported';
  try {
    await navigator.share({ files: [file], title, text: title });
    return 'shared';
  } catch (err) {
    const name = (err as DOMException | undefined)?.name;
    if (name === 'AbortError') return 'cancelled';
    return 'failed';
  }
}
