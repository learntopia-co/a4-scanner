import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'https://a4-scanner.vercel.app/';
const SHOTS = '/workspace/screenshots-a4-scanner/live';
const OUT = '/workspace/a4-scanner/e2e/out-live';
const FIX = '/workspace/a4-scanner/e2e/fixtures';
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const DOC1 = path.join(FIX, 'doc1.png');
const DOC2 = path.join(FIX, 'doc2.png');
// 생성 스크립트(e2e/make_test_images.py)의 종이 꼭짓점 (1400×1800 원본 기준)
const EXPECTED_QUADS = {
  doc1: [
    [230, 260],
    [1180, 150],
    [1290, 1620],
    [120, 1520],
  ],
  doc2: [
    [320, 150],
    [1300, 300],
    [1150, 1660],
    [90, 1500],
  ],
};

const checks = [];
const consoleErrors = [];
const requests = [];

function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function round(n, d = 1) {
  return Math.round(n * 10 ** d) / 10 ** d;
}

async function readQuad(page) {
  const points = await page.locator('.quad-layer polygon.quad-line').first().getAttribute('points');
  return points
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number));
}

async function imageSize(page) {
  return page.evaluate(() => {
    const img = document.querySelector('.stage-image img');
    return img ? { w: img.naturalWidth, h: img.naturalHeight } : null;
  });
}

async function waitBusyGone(page) {
  await page.waitForSelector('[data-testid="busy"]', { state: 'detached', timeout: 60000 }).catch(() => {});
}

async function startFlow(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="dropzone"]');
}

async function dragCorner(page, index, dx, dy, screenshotPath) {
  const handle = page.locator(`[data-testid="corner-handle-${index}"]`);
  const box = await handle.boundingBox();
  if (!box) throw new Error('corner handle not visible');
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const before = await readQuad(page);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + dx, cy + dy, { steps: 8 });
  await page.waitForTimeout(150);
  if (screenshotPath) await page.screenshot({ path: screenshotPath });
  const during = await readQuad(page);
  const loupeVisible = await page.locator('canvas.loupe').isVisible().catch(() => false);
  await page.mouse.up();
  await page.waitForTimeout(120);
  return { before, during, loupeVisible };
}

async function runViewport(browser, label, contextOptions) {
  const errors = [];
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${label}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${label}: pageerror ${e.message}`));
  page.on('request', (r) => requests.push({ label, url: r.url() }));

  const prefix = label;
  await startFlow(page);
  await page.waitForTimeout(300);
  check(`${label}: 초기 화면 표시`, await page.locator('.hero h1').isVisible());
  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  check(`${label}: 가로 스크롤 없음`, noOverflow);
  await page.screenshot({ path: path.join(SHOTS, `${prefix}-1-home.png`), fullPage: true });

  // 1) 두 장 동시 업로드
  await page.setInputFiles('[data-testid="file-input"]', [DOC1, DOC2]);
  await page.waitForSelector('[data-testid="corner-screen"]', { timeout: 60000 });
  await waitBusyGone(page);

  // 2) 자동 코너 감지 검증
  const quad1 = await readQuad(page);
  const size1 = await imageSize(page);
  check(`${label}: 원본 이미지 로드`, size1 && size1.w === 1400 && size1.h === 1800, JSON.stringify(size1));
  const expected1 = EXPECTED_QUADS.doc1;
  const deltas = quad1.map((p, i) => Math.hypot(p[0] - expected1[i][0], p[1] - expected1[i][1]));
  const maxDelta = Math.max(...deltas);
  check(
    `${label}: A4 종이 자동 감지 (4점이 실제 모서리 ±70px)`,
    quad1.length === 4 && maxDelta < 70,
    `최대 오차 ${round(maxDelta)}px / 감지 ${JSON.stringify(quad1.map((p) => p.map((v) => round(v))))}`,
  );
  const bannerText = (await page.locator('[data-testid="detect-banner"]').innerText()).trim();
  check(`${label}: 자동 감지 안내 문구`, bannerText.includes('자동으로 찾았어요'), bannerText);
  await page.screenshot({ path: path.join(SHOTS, `${prefix}-2-corners.png`) });

  // 3) 꼭짓점 드래그 + 돋보기
  const drag = await dragCorner(
    page,
    1,
    -6,
    4,
    path.join(SHOTS, `${prefix}-2b-corners-loupe.png`),
  );
  const moved = Math.hypot(
    drag.during[1][0] - drag.before[1][0],
    drag.during[1][1] - drag.before[1][1],
  );
  check(`${label}: 꼭짓점 드래그로 위치 변경`, moved > 4, `이동 ${round(moved)}px(이미지 좌표)`);
  check(`${label}: 드래그 중 돋보기 표시`, drag.loupeVisible);

  // 드래그 후 자동 재감지로 원래 윤곽 복원
  await page.locator('.screen-head .text-btn').click();
  await page.waitForTimeout(600);
  const redetected = await readQuad(page);
  const redetectDelta = Math.max(
    ...redetected.map((p, i) => Math.hypot(p[0] - expected1[i][0], p[1] - expected1[i][1])),
  );
  check(`${label}: 자동 재감지로 윤곽 복원`, redetectDelta < 70, `최대 오차 ${round(redetectDelta)}px`);

  // 4) 90° 회전 4회(원위치 복귀) 동작 확인
  const beforeRotate = await imageSize(page);
  await page.click('[data-testid="rotate-image"]');
  await page.waitForTimeout(700);
  const rotated = await imageSize(page);
  check(
    `${label}: 90° 회전 시 이미지 가로/세로 교체`,
    rotated && beforeRotate && rotated.w === beforeRotate.h && rotated.h === beforeRotate.w,
    `${JSON.stringify(beforeRotate)} → ${JSON.stringify(rotated)}`,
  );
  for (let i = 0; i < 3; i++) {
    await page.click('[data-testid="rotate-image"]');
    await page.waitForTimeout(600);
  }
  const restored = await imageSize(page);
  check(
    `${label}: 4회 회전 후 원래 방향`,
    restored && restored.w === beforeRotate.w && restored.h === beforeRotate.h,
  );

  // 5) 화질 선택 화면
  await page.click('[data-testid="corner-next"]');
  await page.waitForSelector('[data-testid="filter-screen"]');
  await page.waitForTimeout(500);
  const previewInfo = await page.evaluate(() => {
    const c = document.querySelector('[data-testid="filter-preview"]');
    if (!c) return null;
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    let dark = 0;
    const step = 4 * 97;
    let n = 0;
    for (let i = 0; i < d.length; i += step) {
      const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
      sum += v;
      if (v < 90) dark++;
      n++;
    }
    return { w: c.width, h: c.height, avg: sum / n, darkRatio: dark / n };
  });
  check(
    `${label}: A4 비율 보정 미리보기(760×1075)`,
    previewInfo && previewInfo.w === 760 && Math.abs(previewInfo.h - 1075) <= 1,
    previewInfo ? `${previewInfo.w}×${previewInfo.h}` : 'null',
  );
  check(
    `${label}: 흑백 필터 결과가 흰 종이 + 검은 글자`,
    previewInfo && previewInfo.avg > 200 && previewInfo.darkRatio > 0.005,
    previewInfo ? `평균 ${round(previewInfo.avg)} · 어두운 픽셀 ${round(previewInfo.darkRatio * 100)}%` : '',
  );

  await page.click('[data-testid="filter-color"]');
  await page.waitForTimeout(400);
  check(
    `${label}: 컬러 필터 선택`,
    (await page.locator('[data-testid="filter-color"]').getAttribute('aria-checked')) === 'true',
  );
  await page.screenshot({ path: path.join(SHOTS, `${prefix}-3b-filter-color.png`) });
  await page.click('[data-testid="filter-bw"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${prefix}-3-filter.png`) });

  // 6) 1페이지 추가 → 2번째 사진이 이어서 열림
  await page.click('[data-testid="add-page"]');
  await waitBusyGone(page);
  await page.waitForSelector('[data-testid="corner-screen"]', { timeout: 60000 });
  await waitBusyGone(page);
  const labelText = (await page.locator('.screen-head-text span').innerText()).trim();
  const quad2 = await readQuad(page);
  const expected2 = EXPECTED_QUADS.doc2;
  const maxDelta2 = Math.max(
    ...quad2.map((p, i) => Math.hypot(p[0] - expected2[i][0], p[1] - expected2[i][1])),
  );
  check(`${label}: 두 번째 사진 이어서 열림`, labelText.includes('2 / 2'), labelText);
  check(
    `${label}: 두 번째 사진 자동 감지`,
    maxDelta2 < 70,
    `최대 오차 ${round(maxDelta2)}px`,
  );

  await page.click('[data-testid="corner-next"]');
  await page.waitForSelector('[data-testid="filter-screen"]');
  await page.waitForTimeout(400);
  await page.click('[data-testid="filter-color"]');
  await page.waitForTimeout(300);
  await page.click('[data-testid="add-page"]');
  await page.waitForSelector('[data-testid="workspace"]', { timeout: 60000 });
  await waitBusyGone(page);
  check(
    `${label}: 2페이지 문서 목록`,
    (await page.locator('[data-testid="page-card"]').count()) === 2,
  );

  // 7) 순서 이동 · 페이지 회전
  const thumbsBefore = await page.locator('.page-thumb img').evaluateAll((els) => els.map((e) => e.src));
  await page.locator('[data-page-index="0"] .mini-btn').nth(1).click();
  await page.waitForTimeout(200);
  const thumbsAfter = await page.locator('.page-thumb img').evaluateAll((els) => els.map((e) => e.src));
  check(
    `${label}: 페이지 순서 아래로 이동`,
    thumbsAfter[0] === thumbsBefore[1] && thumbsAfter[1] === thumbsBefore[0],
  );
  await page.locator('[data-page-index="1"] .mini-btn').nth(0).click();
  await page.waitForTimeout(200);
  const thumbsRestoredOrder = await page.locator('.page-thumb img').evaluateAll((els) => els.map((e) => e.src));
  check(`${label}: 페이지 순서 위로 복원`, thumbsRestoredOrder[0] === thumbsBefore[0]);

  const rotateTarget = page.locator('[data-page-index="1"] [data-testid="rotate-page"]');
  const thumbBeforeRotate = (await page.locator('.page-thumb img').nth(1).getAttribute('src')) ?? '';
  await rotateTarget.click();
  await page.waitForTimeout(400);
  const thumbAfterRotate = (await page.locator('.page-thumb img').nth(1).getAttribute('src')) ?? '';
  check(`${label}: 페이지 90° 회전`, thumbAfterRotate !== thumbBeforeRotate);
  for (let i = 0; i < 3; i++) {
    await rotateTarget.click();
    await page.waitForTimeout(350);
  }
  const thumbRestored = (await page.locator('.page-thumb img').nth(1).getAttribute('src')) ?? '';
  check(`${label}: 페이지 회전 4회 후 원래 방향`, thumbRestored === thumbBeforeRotate);

  // 8) 페이지 재편집 진입/취소
  await page.locator('[data-page-index="0"] .mini-btn').nth(3).click();
  await page.waitForSelector('[data-testid="corner-screen"]');
  check(`${label}: 페이지 재편집 진입`, (await readQuad(page)).length === 4);
  await page.locator('.screen-head .icon-btn').click();
  await page.waitForSelector('[data-testid="workspace"]');
  check(
    `${label}: 재편집 취소 후 페이지 유지`,
    (await page.locator('[data-testid="page-card"]').count()) === 2,
  );

  // 9) PDF 저장
  await page.fill('[data-testid="filename-input"]', `E2E_스캔문서_${label}`);
  await page.screenshot({ path: path.join(SHOTS, `${prefix}-4-workspace.png`), fullPage: true });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    page.click('[data-testid="save-pdf"]'),
  ]);
  const pdfPath = path.join(OUT, `${label}-scan.pdf`);
  await download.saveAs(pdfPath);
  check(
    `${label}: 다운로드 파일명 .pdf`,
    download.suggestedFilename().endsWith('.pdf'),
    download.suggestedFilename(),
  );
  const buf = fs.readFileSync(pdfPath);
  const text = buf.toString('latin1');
  const pageCount = (text.match(/\/Type\s*\/Page[^s]/g) || []).length;
  const mediaBox = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(text);
  check(`${label}: PDF 헤더 %PDF`, text.startsWith('%PDF'));
  check(`${label}: PDF 파일 크기`, buf.length > 30000, `${round(buf.length / 1024)}KB`);
  check(`${label}: PDF 2페이지`, pageCount === 2, `${pageCount}페이지`);
  check(
    `${label}: PDF A4 규격(595×842pt)`,
    mediaBox && Math.abs(Number(mediaBox[1]) - 595.28) < 1 && Math.abs(Number(mediaBox[2]) - 841.89) < 1,
    mediaBox ? `${mediaBox[1]}×${mediaBox[2]}pt` : 'MediaBox 없음',
  );
  await page.waitForTimeout(400);

  // 10) 공유 버튼 — 공유 미지원 환경에서는 다운로드 폴백
  const supportsShare = await page.evaluate(() => typeof navigator.share === 'function');
  if (!supportsShare) {
    const [fallback] = await Promise.all([
      page.waitForEvent('download', { timeout: 60000 }),
      page.click('[data-testid="share-pdf"]'),
    ]);
    check(
      `${label}: 공유 미지원 시 다운로드 폴백`,
      fallback.suggestedFilename().endsWith('.pdf'),
      fallback.suggestedFilename(),
    );
  } else {
    check(`${label}: Web Share API 지원 감지`, true, '브라우저가 파일 공유 지원');
  }

  const toastText = await page.locator('[data-testid="toast"]').innerText().catch(() => '');
  check(`${label}: 결과 토스트 표시`, toastText.length > 0, toastText.trim());

  if (label === 'desktop') {
    page.on('dialog', (d) => d.accept());
    await page.click('.workspace-foot .text-btn.danger');
    await page.waitForSelector('.hero h1', { timeout: 10000 });
    check(`${label}: 모두 지우기 후 초기 화면 복귀`, (await page.locator('[data-testid="page-card"]').count()) === 0);
  }

  await context.close();
  return errors;
}

async function runExtras() {
  const errors = [];

  // A) 드래그앤드롭 업로드
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ko-KR' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`extras: pageerror ${e.message}`));
    await startFlow(page);
    const b64 = fs.readFileSync(DOC2).toString('base64');
    await page.evaluate((data) => {
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const file = new File([bytes], 'drop-doc.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const dz = document.querySelector('[data-testid="dropzone"]');
      for (const type of ['dragenter', 'dragover', 'drop']) {
        dz.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
      }
    }, b64);
    await page.waitForSelector('[data-testid="corner-screen"]', { timeout: 30000 });
    const quad = await readQuad(page);
    check('드래그앤드롭으로 사진 추가', quad.length === 4);
    await context.close();
  }

  // B) 실시간 카메라 뷰파인더 (가짜 카메라 장치)
  {
    const camBrowser = await chromium.launch({
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        `--use-file-for-fake-video-capture=${path.join(FIX, 'doc1.y4m')}`,
      ],
    });
    const context = await camBrowser.newContext({ viewport: { width: 390, height: 844 } });
    await context.grantPermissions(['camera']);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`camera: pageerror ${e.message}`));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.click('[data-testid="open-camera"]');
    await page.waitForSelector('[data-testid="camera-screen"]');
    await page.waitForFunction(() => {
      const v = document.querySelector('video.camera-video');
      return v && v.videoWidth > 0 && !v.paused;
    }, { timeout: 20000 });
    const size = await page.evaluate(() => {
      const v = document.querySelector('video.camera-video');
      return { w: v.videoWidth, h: v.videoHeight };
    });
    check('카메라 뷰파인더 재생', size.w > 0 && size.h > 0, `${size.w}×${size.h}`);
    check('A4 가이드 라인 표시', await page.locator('.camera-guide').isVisible());
    await page.screenshot({ path: path.join(SHOTS, 'mobile-camera-viewfinder.png') });
    await page.click('[data-testid="shutter"]');
    await page.waitForSelector('[data-testid="corner-screen"]', { timeout: 30000 });
    await waitBusyGone(page);
    const camBanner = (await page.locator('[data-testid="detect-banner"]').innerText()).trim();
    check('촬영 후 꼭짓점 화면으로 이동', (await readQuad(page)).length === 4);
    check('카메라 촬영본에서도 종이 자동 감지', camBanner.includes('자동으로 찾았어요'), camBanner);
    await page.screenshot({ path: path.join(SHOTS, 'mobile-camera-captured.png') });
    await context.close();
    await camBrowser.close();
  }

  return errors;
}

const browser = await chromium.launch();

const desktopErrors = await runViewport(browser, 'desktop', {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  locale: 'ko-KR',
});
const mobileErrors = await runViewport(browser, 'mobile', {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'ko-KR',
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
});

const extraErrors = await runExtras();

await browser.close();

consoleErrors.push(...desktopErrors, ...mobileErrors, ...extraErrors);
check('콘솔 에러 0건', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));
check('uncaught pageerror 0건', !consoleErrors.some((e) => e.includes('pageerror')), consoleErrors.filter((e) => e.includes('pageerror')).slice(0, 3).join(' | '));

const foreign = requests.filter((r) => !r.url.startsWith(BASE.replace(/\/$/, '')) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'));
check('외부 도메인 요청 없음', foreign.length === 0, foreign.slice(0, 3).map((r) => r.url).join(' | '));

const failed = checks.filter((c) => !c.ok);
fs.writeFileSync(
  path.join(OUT, 'verify-report.json'),
  JSON.stringify({ total: checks.length, failed: failed.length, checks, consoleErrors }, null, 2),
);
console.log(`\n${checks.length - failed.length}/${checks.length} 통과`);
if (failed.length) {
  console.log('실패 목록:');
  for (const f of failed) console.log(` - ${f.name} ${f.detail}`);
  process.exit(1);
}
