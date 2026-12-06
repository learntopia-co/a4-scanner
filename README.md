# A4 스캔 — 서류만 반듯하게, PDF로 저장

A4 서류를 찍으면 **종이 네 모서리를 자동으로 찾아 반듯하게 펴고**, 여러 장을 한 번에
**A4 규격(210 × 297mm) PDF**로 저장하거나 공유하는 웹앱입니다.
로그인·회원가입·DB·서버 API가 없고, 사진과 PDF는 **브라우저 안에서만** 처리됩니다.

- 스택: Vite 5 + React 18 + TypeScript, PDF는 `jspdf`
- 대상: 모바일(iOS Safari / Android Chrome) 우선 반응형 + 데스크톱

## 실행

```bash
npm install
npm run dev       # http://localhost:5178
npm run build     # 타입 검사(tsc --noEmit) + 번들
npm run preview   # 빌드 결과 확인 (http://localhost:4178)
```

## 기능

| 단계 | 내용 |
| --- | --- |
| 촬영·불러오기 | `getUserMedia` 실시간 뷰파인더(A4 가이드), `<input type="file" accept="image/*" capture="environment">`, 갤러리/PC 파일 여러 장, 드래그앤드롭 |
| 자동 감지 | 그레이스케일 → 박스 블러 → Otsu 이진화 → 최대 연결 요소 → 볼록 껍질 → 최대 면적 사각형. 실패 시 Sobel 윤곽선 폴백, 그래도 실패하면 안전한 기본 사각형 |
| 4점 보정 | 꼭짓점 드래그(터치/마우스), 드래그 중 돋보기, `자동 재감지`, `90° 회전`, `전체 영역` |
| 원근 보정 | 호모그래피 8원 방정식 + 역방향 매핑·쌍선형 보간으로 1240 × 1754px(1 : 1.414) 생성 |
| 화질 필터 | 문서 선명(흑백) · 컬러 선명 · 그레이스케일 · 원본 — 넓은 블러로 조명/그림자를 정규화 |
| 다중 페이지 | 여러 장 순차 보정, 순서 이동, 90° 회전, 삭제, 꼭짓점·화질 재편집 |
| PDF | 실제 A4 규격 다중 페이지, 파일명 편집(기본 `스캔문서_YYYYMMDD_HHMM`), 저장(다운로드), 공유(Web Share API + 미지원 시 다운로드 폴백) |

## 구조

```
src/
  App.tsx                  화면 흐름(홈 → 촬영/불러오기 → 꼭짓점 → 화질 → 문서함), PDF 저장·공유
  components/
    Home.tsx               시작 화면(촬영·불러오기·드래그앤드롭)
    CameraCapture.tsx      실시간 카메라 뷰파인더 + A4 가이드
    CornerEditor.tsx       4점 조정 + 돋보기 + 재감지/회전
    FilterStep.tsx         화질 선택(미리보기 + 썸네일)
    DocumentWorkspace.tsx  페이지 목록·순서·회전·삭제·PDF 내보내기
  lib/
    detect.ts              A4 종이 자동 감지(밝기 기반 + Sobel 윤곽선 폴백)
    geometry.ts            사각형 정렬·호모그래피·원근 워프
    filters.ts             조명 정규화 기반 화질 필터
    pdf.ts                 jsPDF A4 다중 페이지 생성 · Web Share
    image.ts / render.ts   이미지 로딩·회전·축소, A4 페이지 합성·썸네일
e2e/
  make_test_images.py      비스듬한 A4 서류 테스트 이미지 생성(doc1.png, doc2.png)
  verify.mjs               Playwright E2E(자동 감지 정확도, 드래그, 필터, PDF 검증, 스크린샷)
  serve.py                 dist 정적 서버(127.0.0.1:4178)
```

## 검증

```bash
npm run build
python3 e2e/make_test_images.py                  # 테스트 이미지 재생성
python3 e2e/serve.py &                            # 또는 npm run preview
node e2e/verify.mjs                               # 데스크톱 1280×800 · 모바일 390×844 · 카메라/드롭
```

- 스크린샷: `/workspace/screenshots-a4-scanner/`
- 검증 리포트(JSON): `e2e/out/verify-report.json`
- 생성된 PDF: `e2e/out/desktop-scan.pdf`, `e2e/out/mobile-scan.pdf`

## 참고

- 카메라(`getUserMedia`)는 HTTPS 또는 `localhost`에서만 동작합니다. 권한이 없거나 미지원이면
  파일/기본 카메라 입력으로 자연스럽게 안내합니다.
- 파일 공유는 `navigator.canShare({ files })`를 지원하는 브라우저(모바일 Safari/Chrome 등)에서
  공유 시트를 열고, 그 외 환경에서는 안내와 함께 PDF 다운로드로 대체합니다.
- 모든 이미지 처리는 메모리에서 끝나며 네트워크 요청을 보내지 않습니다.
