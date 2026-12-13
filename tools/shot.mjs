// Serve dist/<game> and screenshot it at several sizes, running an optional scenario: node tools/shot.mjs <game> [scenario.mjs]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import chromium from '/tmp/pw/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/tmp/pw/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js';
const name = process.argv[2]; const scen = process.argv[3]; const dir = path.resolve('dist', name);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain' };
const srv = http.createServer((q, r) => { const f = path.join(dir, decodeURIComponent(q.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const port = srv.address().port; const url = `http://127.0.0.1:${port}/`;
const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: [...chromium.args, '--autoplay-policy=no-user-gesture-required'], headless: 'shell', pipe: true });
const views = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : [['desktop', 1280, 720, false], ['phone', 390, 844, true], ['square', 700, 700, false], ['small', 320, 568, true], ['phoneland', 844, 390, true]];
fs.mkdirSync('shots/' + name, { recursive: true });
const errors = [];
for (const [label, w, h, touch] of views) {
  const bctx = await browser.createBrowserContext(); const page = await bctx.newPage(); await page.setViewport({ width: w, height: h, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${label}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${label}] pageerror: ${e.message}`));
  await page.goto(url, { waitUntil: 'load' }); await new Promise((r) => setTimeout(r, 4200));
  await page.screenshot({ path: `shots/${name}/${label}-0.png` });
  if (scen) { const mod = await import(path.resolve(scen)); await mod.default(page, { label, w, h, touch, shot: (n) => page.screenshot({ path: `shots/${name}/${label}-${n}.png` }), wait: (ms) => new Promise((r) => setTimeout(r, ms)) }); }
  await page.close(); await bctx.close();
}
await browser.close(); srv.close();
console.log(errors.length ? errors.slice(0, 30).join('\n') : 'no console errors');
