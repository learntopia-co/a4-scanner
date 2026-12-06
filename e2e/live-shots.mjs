import { chromium } from 'playwright';

const URL = process.env.BASE || 'https://a4-scanner.vercel.app/';
const OUT = '/workspace/screenshots-a4-scanner';

const browser = await chromium.launch();
const report = { url: URL, viewports: [] };

for (const spec of [
  {
    name: 'live-desktop.png',
    options: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: 'ko-KR' },
  },
  {
    name: 'live-mobile.png',
    options: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'ko-KR',
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    },
  },
]) {
  const errors = [];
  const failed = [];
  const context = await browser.newContext(spec.options);
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
  });

  const response = await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="dropzone"]', { timeout: 30000 });
  await page.waitForTimeout(800);
  const title = await page.title();
  const heroText = (await page.locator('.hero h1').innerText()).trim();
  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  await page.screenshot({ path: `${OUT}/${spec.name}` });

  report.viewports.push({
    name: spec.name,
    httpStatus: response.status(),
    finalUrl: page.url(),
    title,
    heroText,
    noHorizontalOverflow: noOverflow,
    consoleErrors: errors,
    failedResponses: failed,
  });
  await context.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
const bad = report.viewports.filter(
  (v) =>
    v.httpStatus !== 200 ||
    v.consoleErrors.length ||
    v.failedResponses.length ||
    !v.noHorizontalOverflow,
);
if (bad.length) process.exit(1);
