export default async function (page, { touch, shot, wait }) {
  const tap = async (x, y) => { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
  const center = (k) => page.evaluate((k) => { const p = __G.btn[k]; return [p.x + p.w / 2, p.y + p.h / 2]; }, k);
  await tap(...(await center('play'))); await wait(1200); await shot(1);
  // tap three free tiles by real input
  for (let i = 0; i < 3; i++) { const xy = await page.evaluate(() => { const { S } = __G; const t = S.tiles.filter((q) => __G.free(q)).sort((a, b) => b.z - a.z)[0]; const L = __G.L; const x = L.ox + t.x * L.h2 + t.z * L.zoff + L.h2, y = L.oy + t.y * L.h2 - t.z * L.zoff + L.h2; return [x, y]; }); await tap(...xy); await wait(350); }
  await shot(2);
  await page.evaluate(() => __G.startLevel(12)); await wait(1500); await shot(3);
  await page.evaluate(() => { const { S } = __G; const live = S.tiles.filter((t) => __G.free(t)); const seen = {}; let n = 0; for (const t of S.tiles) { if (n >= 7) break; if (!__G.free(t)) continue; if ((seen[t.k] = (seen[t.k] || 0) + 1) > 2) continue; __G.pick(t); n++; } });
  await wait(1200); await shot(4);
  await page.evaluate(() => { const { S } = __G; S.over = null; S.tray = []; S.tiles.forEach((t) => (t.gone = true)); __G.S.tiles[0].gone = false; }); await page.evaluate(() => { const t = __G.S.tiles[0]; t.gone = true; }); await page.evaluate(() => { __G.S.helpersUsed = 1; }); 
  await page.evaluate(() => { const t = { k: 'cup', m: 1, gone: false, inTray: true }; }); 
  await page.evaluate(() => { __G.S.over = null; }); await page.evaluate(() => window.__win && window.__win());
  await wait(1800); await shot(5);
}
