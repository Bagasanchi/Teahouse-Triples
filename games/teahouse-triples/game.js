/* Teahouse Triples: tap stacked tiles into a tray of seven. Three alike clear away. Clear the table to finish the level. */
(function () {
  'use strict';
  const C = Core; let ctx; const F = 'Baloo 2';
  const DICT = { en: {
    title: 'Teahouse Triples', play: 'Play', level: 'Level {n}', tut: 'Tap a tile to move it to the tray', tut2: 'Three alike in the tray clear away', tut3: 'Dark tiles are covered. Clear the ones on top first',
    full: 'The tray is full', clear3: 'Watch ad: put 3 tiles back', retry: 'Try again', win: 'Table cleared!', next: 'Next level', home: 'Home', paused: 'Paused', resume: 'Resume', restart: 'Restart',
    undo: 'Undo', shuffle: 'Shuffle', back3: 'Lift 3', getMore: 'Watch ad for one more', stars: 'Use fewer helpers for more stars', best: 'Levels cleared: {n}', time: 'Time {t}',
  } };
  const KINDS = ['cup', 'pot', 'bun', 'leaf', 'lantern', 'fan', 'blossom', 'fish', 'moon', 'cloud', 'bamboo', 'peach', 'mushroom', 'bell'];
  const TRAY = 7; let S = {}, L = {}; const btn = {};

  // ---------- level generation (always solvable: types are assigned along a valid removal order) ----------
  function covers(a, b) { return a.z > b.z && Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2; }
  function genLevel(n) {
    const r = C.rng(n * 7919 + 13);
    const plan = n === 1 ? { tiles: 9, kinds: 3, layers: 2, w: 3, h: 3 } : n === 2 ? { tiles: 18, kinds: 4, layers: 2, w: 4, h: 4 } : { tiles: Math.min(24 + n * 6, 96), kinds: Math.min(5 + Math.floor(n / 2), 14), layers: Math.min(2 + Math.floor(n / 3), 5), w: Math.min(5 + Math.floor(n / 4), 7), h: Math.min(5 + Math.floor(n / 3), 8) };
    let tiles = [];
    for (let z = 0; z < plan.layers && tiles.length < plan.tiles + 12; z++) {
      const off = z % 2; const w = plan.w - (z >= 2 ? 1 : 0) - off, h = plan.h - (z >= 2 ? 1 : 0) - off; const fill = 0.55 + r() * 0.35;
      for (let y = 0; y < h; y++) for (let x = 0; x < Math.ceil(w / 2); x++) {
        if (r() > fill && z > 0) continue; const xs = [x, w - 1 - x]; for (const xx of new Set(xs)) tiles.push({ x: (xx + (plan.w - w) / 2) * 2 + 0, y: (y + (plan.h - h) / 2) * 2, z });
      }
    }
    // trim to target, removing from the top so lower layers stay full
    tiles.sort((a, b) => b.z - a.z || r() - 0.5); while (tiles.length > plan.tiles) tiles.shift(); tiles.length -= tiles.length % 3;
    // removal order: repeatedly take a random free tile
    const rest = tiles.slice(), order = [];
    while (rest.length) { const free = rest.filter((t) => !rest.some((o) => covers(o, t))); const t = free[Math.floor(r() * free.length)]; order.push(t); rest.splice(rest.indexOf(t), 1); }
    // assign kinds in triples along the order, mixing within a window so it is not trivial
    const kinds = C.shuffle(KINDS.slice(), r).slice(0, plan.kinds); const triples = []; for (let i = 0; i < order.length / 3; i++) triples.push(kinds[i % kinds.length]);
    const seq = []; triples.forEach((k) => seq.push(k, k, k)); const win = n <= 2 ? 1 : 2; for (let i = 0; i + 3 < seq.length; i += 3) { if (r() < 0.6 && win > 1) { const j = i + 3 + Math.floor(r() * 3); [seq[i + 2], seq[j]] = [seq[j], seq[i + 2]]; } }
    order.forEach((t, i) => (t.k = seq[i]));
    tiles.forEach((t, i) => { t.id = i; t.gone = false; t.a = 0; });
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9; for (const t of tiles) { minx = Math.min(minx, t.x); maxx = Math.max(maxx, t.x + 2); miny = Math.min(miny, t.y); maxy = Math.max(maxy, t.y + 2); }
    tiles.forEach((t) => { t.x -= minx; t.y -= miny; });
    return { tiles, gw: maxx - minx, gh: maxy - miny };
  }
  function free(t) { return !t.gone && !t.inTray && !S.tiles.some((o) => !o.gone && !o.inTray && covers(o, t)); }

  // ---------- flow ----------
  function startLevel(n) {
    const lv = genLevel(n); S.level = n; S.tiles = lv.tiles; S.gw = lv.gw; S.gh = lv.gh; S.tray = []; S.history = []; S.over = null; S.helpersUsed = 0; S.revived = false; S.screen = 'play'; S.time = 0; S.lifted = [];
    S.boost = { undo: 1, shuffle: 1, back3: 1 }; S.tiles.forEach((t, i) => { t.a = 0; C.tween(t, { a: 1 }, 0.35, C.ease.outBack, 0.15 + i * 0.012); });
    S.tut = n === 1 ? 1 : n === 3 && !C.save.tut3 ? 3 : 0; layoutBoard(); C.msg('level_started', { level: String(n) }); C.audio.play('cardslide', 0.7);
  }
  function tileRect(t) { return { x: L.ox + t.x * L.h2 + t.z * L.zoff, y: L.oy + t.y * L.h2 - t.z * L.zoff, w: L.h2 * 2, h: L.h2 * 2 * 1.08 }; }
  function trayPos(i) { return { x: L.tx + L.pad2 + i * L.slot, y: L.ty + (L.th - L.ts) / 2 }; }
  function pick(t) {
    if (S.tray.length >= TRAY) return; t.inTray = true; t.fromX = tileRect(t).x; t.fromY = tileRect(t).y; t.m = 0; S.history.push(t);
    // insert next to same kind
    let idx = S.tray.length; for (let i = S.tray.length - 1; i >= 0; i--) if (S.tray[i].k === t.k) { idx = i + 1; break; } S.tray.splice(idx, 0, t);
    C.tween(t, { m: 1 }, 0.22, C.ease.outCubic, 0, () => resolveTray()); C.audio.play('wood', 0.8, 0.95 + Math.random() * 0.1);
    if (S.tut === 1) S.tut = 2;
  }
  function resolveTray() {
    for (const k of new Set(S.tray.map((t) => t.k))) {
      const same = S.tray.filter((t) => t.k === k && t.m >= 1); if (same.length >= 3) {
        const three = same.slice(0, 3); three.forEach((t) => { t.gone = true; const p = trayPos(S.tray.indexOf(t)); C.burst(p.x + L.ts / 2, p.y + L.ts / 2, 10, ['#ffd166', '#fff3c4', '#f28f3b'], { shape: 'star', speed: 220 }); });
        S.tray = S.tray.filter((t) => !t.gone); S.history = S.history.filter((t) => !t.gone); C.audio.play('sparkle', 0.9); C.audio.play('poplarge', 0.4);
        if (S.tut === 2) { S.tut = 0; }
        if (S.tiles.every((t) => t.gone)) return C.after(0.5, win);
      }
    }
    if (S.tray.length >= TRAY && S.tray.every((t) => t.m >= 1) && !S.over) { S.over = 'full'; C.audio.play('fail', 0.8); C.msg('level_failed', { level: String(S.level) }); }
  }
  function win() { S.over = 'win'; S.stars = S.helpersUsed === 0 ? 3 : S.helpersUsed <= 2 ? 2 : 1; S.starK = 0; C.tween(S, { starK: 3 }, 1.2, C.ease.outCubic, 0.3); const best = C.save.stars || {}; best[S.level] = Math.max(best[S.level] || 0, S.stars); C.save.stars = best; C.save.level = Math.max(C.save.level || 1, S.level + 1); if (S.level === 3) C.save.tut3 = true; C.persist(); C.audio.play('win'); C.msg('level_completed', { level: String(S.level) }); for (let i = 0; i < 5; i++) C.after(i * 0.2, () => C.burst(C.W * (0.2 + Math.random() * 0.6), C.H * 0.3, 24, ['#e85d4f', '#ffd166', '#3fa37a', '#4e8fd6', '#ffffff'], { shape: 'rect', speed: 360 })); }
  function useBoost(kind) {
    if (S.over || S.screen !== 'play') return;
    const can = kind === 'undo' ? S.history.length > 0 : kind === 'back3' ? S.tray.length > 0 : true; if (!can) { C.audio.play('thud', 0.5); return; }
    if (S.boost[kind] <= 0) { if (!C.ads.rewardedSupported) return; C.ads.rewarded('booster_' + kind).then((ok) => { if (ok) { S.boost[kind]++; C.audio.play('coin'); } }); return; }
    S.boost[kind]--; S.helpersUsed++;
    if (kind === 'undo') { const t = S.history.pop(); S.tray.splice(S.tray.indexOf(t), 1); t.inTray = false; t.lifted = false; C.audio.play('swish'); }
    if (kind === 'shuffle') { const live = S.tiles.filter((t) => !t.gone && !t.inTray); const ks = C.shuffle(live.map((t) => t.k)); live.forEach((t, i) => { t.k = ks[i]; t.a = 0.4; C.tween(t, { a: 1 }, 0.4, C.ease.outBack, i * 0.006); }); C.audio.play('cardslide'); }
    if (kind === 'back3') lift3();
  }
  // lifted tiles sit in a row above the tray and can be tapped again like free tiles
  function lift3() { const take = S.tray.splice(0, 3); take.forEach((t) => { t.inTray = false; t.lifted = true; S.history.splice(S.history.indexOf(t), 1); }); layoutLifted(); C.audio.play('whoosh'); }
  function layoutLifted() { const lifted = S.tiles.filter((t) => t.lifted && !t.inTray && !t.gone); lifted.forEach((t, i) => { t.lx = L.tx + L.tw / 2 + (i - (lifted.length - 1) / 2) * L.ts * 1.1 - L.ts / 2; t.ly = L.ty - L.ts * 1.25; }); }

  // ---------- layout ----------
  function layout(W, H) {
    if (!btn.sound) return; const m = Math.min(W, H); L.hh = C.clamp(m * 0.12, 50, 80); const bh = L.hh * 0.66, top = (L.hh - bh) / 2;
    Object.assign(btn.sound, { x: W - bh - top, y: top, w: bh, h: bh }); Object.assign(btn.pause, { x: top, y: top, w: bh, h: bh });
    // tray + boosters at the bottom (portrait) or right side (landscape)
    L.land = W / H > 1.25;
    if (L.land) { L.tw = Math.min(W * 0.36, 420); L.slot = L.tw / TRAY * 0.98; } else { L.tw = Math.min(W * 0.96, 560); L.slot = L.tw / TRAY * 0.98; }
    L.ts = L.slot * 0.9; L.pad2 = (L.tw - L.slot * TRAY) / 2 + (L.slot - L.ts) / 2; L.th = L.ts * 1.35;
    const bs = C.clamp(L.ts * 1.15, 44, 74);
    if (L.land) { L.tx = W - L.tw - m * 0.04; L.ty = H * 0.5; L.area = { x: m * 0.03, y: L.hh + m * 0.02, w: L.tx - m * 0.07, h: H - L.hh - m * 0.05 }; }
    else { L.tx = (W - L.tw) / 2; L.ty = H - L.th - bs - m * 0.07; L.area = { x: W * 0.03, y: L.hh + L.ts * 1.5, w: W * 0.94, h: L.ty - L.hh - L.ts * 1.9 }; }
    const by = L.ty + L.th + m * 0.025; const gap = bs * 0.5; const total = bs * 3 + gap * 2; const bx = L.tx + L.tw / 2 - total / 2;
    ['undo', 'shuffle', 'back3'].forEach((k, i) => Object.assign(btn[k], { x: bx + i * (bs + gap), y: by, w: bs, h: bs }));
    const pw = C.clamp(m * 0.8, 260, 400), ph = C.clamp(m * 0.72, 270, 400); L.panel = { x: W / 2 - pw / 2, y: H / 2 - ph / 2, w: pw, h: ph };
    const bw = pw * 0.78, bhh = C.clamp(ph * 0.15, 44, 60); ['p1', 'p2', 'p3'].forEach((k, i) => Object.assign(btn[k], { x: W / 2 - bw / 2, y: L.panel.y + ph - (3 - i) * bhh * 1.2 - ph * 0.04, w: bw, h: bhh }));
    const pbw = C.clamp(m * 0.5, 180, 300), pbh = C.clamp(m * 0.11, 48, 68); Object.assign(btn.play, { x: W / 2 - pbw / 2, y: H * 0.66, w: pbw, h: pbh });
    layoutBoard();
  }
  function layoutBoard() { if (!S.tiles || !L.area) return; const a = L.area; const zmax = Math.max(...S.tiles.map((t) => t.z)); L.h2 = Math.min(a.w / (S.gw + 0.6 + zmax * 0.25), a.h / ((S.gh + 0.2) * 1.08 + zmax * 0.25), L.ts * 0.75); L.zoff = L.h2 * 0.12; const bw = S.gw * L.h2, bh = S.gh * L.h2 * 1.08; L.ox = a.x + (a.w - bw) / 2; L.oy = a.y + (a.h - bh) / 2 + zmax * L.zoff * 0.5; layoutLifted(); }

  // ---------- buttons ----------
  function setButtons() {
    const play = S.screen === 'play'; const pan = !!S.over || S.pausedMenu;
    btn.pause.visible = play && !pan; btn.play.visible = S.screen === 'menu'; btn.play.label = C.save.level > 1 ? C.t('level', { n: C.save.level }) : C.t('play');
    ['undo', 'shuffle', 'back3'].forEach((k) => { btn[k].visible = play && !pan; const n = S.boost ? S.boost[k] : 0; btn[k].badge = n > 0 ? String(n) : C.ads.rewardedSupported ? '+' : ''; btn[k].enabled = n > 0 || C.ads.rewardedSupported; });
    ['p1', 'p2', 'p3'].forEach((k) => (btn[k].visible = false));
    if (S.pausedMenu) { set('p1', C.t('resume'), 'play', '#3fa37a', () => { S.pausedMenu = false; }); set('p2', C.t('restart'), 'restart', '#e09a2d', () => { S.pausedMenu = false; C.ads.interstitial('restart').then(() => startLevel(S.level)); }); set('p3', C.t('home'), 'home', '#4e8fd6', () => { S.pausedMenu = false; S.screen = 'menu'; C.ads.interstitial('menu'); }); }
    else if (S.over === 'full') { if (!S.revived && C.ads.rewardedSupported) set('p2', C.t('clear3'), 'video', '#8e5bd6', async () => { const ok = await C.ads.rewarded('revive'); if (ok) { S.revived = true; S.over = null; lift3(); } }); set('p3', C.t('retry'), 'restart', '#e0703a', () => C.ads.interstitial('retry').then(() => startLevel(S.level))); }
    else if (S.over === 'win') { set('p2', C.t('next'), 'next', '#3fa37a', () => C.ads.interstitial('level_complete').then(() => startLevel(S.level + 1))); set('p3', C.t('home'), 'home', '#4e8fd6', () => { S.screen = 'menu'; S.over = null; C.ads.interstitial('menu'); }); }
    btn.sound.icon = C.audio.userMuted ? 'mute' : 'sound';
  }
  function set(k, label, icon, color, fn) { Object.assign(btn[k], { label, icon, color, visible: true, onClick: fn }); }

  // ---------- tile art ----------
  function face(k, x, y, s) {
    ctx.save(); ctx.translate(x + s / 2, y + s / 2); const u = s / 100; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const P = (c) => (ctx.fillStyle = c), circ = (cx, cy, r) => { ctx.beginPath(); ctx.arc(cx * u, cy * u, r * u, 0, 7); ctx.fill(); }, ell = (cx, cy, rx, ry, rot = 0) => { ctx.beginPath(); ctx.ellipse(cx * u, cy * u, rx * u, ry * u, rot, 0, 7); ctx.fill(); }, poly = (pts) => { ctx.beginPath(); pts.forEach(([a, b], i) => (i ? ctx.lineTo(a * u, b * u) : ctx.moveTo(a * u, b * u))); ctx.closePath(); ctx.fill(); }, line = (c, w, pts) => { ctx.strokeStyle = c; ctx.lineWidth = w * u; ctx.beginPath(); pts.forEach(([a, b], i) => (i ? ctx.lineTo(a * u, b * u) : ctx.moveTo(a * u, b * u))); ctx.stroke(); };
    switch (k) {
      case 'cup': P('#2f8f83'); ctx.beginPath(); ctx.moveTo(-30 * u, -10 * u); ctx.lineTo(30 * u, -10 * u); ctx.quadraticCurveTo(28 * u, 28 * u, 0, 28 * u); ctx.quadraticCurveTo(-28 * u, 28 * u, -30 * u, -10 * u); ctx.fill(); P('#c8ece4'); ell(0, -10, 30, 7); P('#8a5a2b'); ell(0, -10, 24, 4.5); line('rgba(255,255,255,0.7)', 4, [[-6, -22], [-10, -32], [-4, -40]]); line('rgba(255,255,255,0.7)', 4, [[8, -22], [4, -32], [10, -40]]); P('#e9f6f2'); ell(-14, 6, 4, 8, 0.3); break;
      case 'pot': P('#b8553b'); ell(0, 8, 32, 25); P('#b8553b'); poly([[30, 0], [46, -16], [42, -18], [26, -6]]); ctx.strokeStyle = '#b8553b'; ctx.lineWidth = 7 * u; ctx.beginPath(); ctx.arc(-30 * u, 6 * u, 13 * u, 1.9, 4.4); ctx.stroke(); P('#8f3e2a'); ell(0, -16, 18, 6); P('#d4704f'); circ(0, -24, 6); P('rgba(255,255,255,0.35)'); ell(-12, 0, 6, 12, 0.4); break;
      case 'bun': P('#f3e3c8'); ctx.beginPath(); ctx.moveTo(-36 * u, 18 * u); ctx.quadraticCurveTo(-36 * u, -26 * u, 0, -30 * u); ctx.quadraticCurveTo(36 * u, -26 * u, 36 * u, 18 * u); ctx.closePath(); ctx.fill(); P('#d9c2a0'); ell(0, 18, 36, 7); line('#cdb089', 3.5, [[0, -30], [-10, -8]]); line('#cdb089', 3.5, [[0, -30], [10, -8]]); line('#cdb089', 3.5, [[0, -30], [0, -6]]); P('#e86f6f'); circ(0, -30, 5); break;
      case 'leaf': P('#4caf50'); ctx.beginPath(); ctx.moveTo(-30 * u, 30 * u); ctx.quadraticCurveTo(-34 * u, -24 * u, 32 * u, -32 * u); ctx.quadraticCurveTo(26 * u, 30 * u, -30 * u, 30 * u); ctx.fill(); line('#2e7d32', 4, [[-30, 30], [18, -18]]); line('#2e7d32', 3, [[-10, 10], [-12, -6]]); line('#2e7d32', 3, [[2, -2], [16, 2]]); break;
      case 'lantern': P('#d63c3c'); ell(0, 2, 26, 30); P('#f2b33d'); ctx.fillRect(-14 * u, -34 * u, 28 * u, 8 * u); ctx.fillRect(-14 * u, 30 * u, 28 * u, 8 * u); line('#f2b33d', 3, [[0, 38], [0, 46]]); line('#a82828', 3, [[-12, -26], [-14, 30]]); line('#a82828', 3, [[12, -26], [14, 30]]); P('rgba(255,230,150,0.5)'); ell(-8, -4, 6, 14); break;
      case 'fan': for (let i = 0; i < 7; i++) { const a = -2.6 + i * 0.36; P(i % 2 ? '#7c5cbf' : '#a585e0'); ctx.beginPath(); ctx.moveTo(0, 26 * u); ctx.arc(0, 26 * u, 48 * u, a, a + 0.38); ctx.closePath(); ctx.fill(); } P('#5a3e99'); circ(0, 26, 6); P('#f6d77a'); ctx.beginPath(); ctx.arc(0, 26 * u, 48 * u, -2.6, -0.08); ctx.arc(0, 26 * u, 42 * u, -0.08, -2.6, true); ctx.closePath(); ctx.fill(); break;
      case 'blossom': for (let i = 0; i < 5; i++) { ctx.save(); ctx.rotate(i * 1.2566); P('#f48fb1'); ell(0, -20, 15, 20); P('#ffc1d6'); ell(0, -24, 7, 10); ctx.restore(); } P('#ffd54f'); circ(0, 0, 10); P('#e65a8a'); for (let i = 0; i < 5; i++) circ(Math.cos(i * 1.2566) * 6, Math.sin(i * 1.2566) * 6, 2); break;
      case 'fish': P('#f08a24'); ell(-4, 0, 30, 18); poly([[22, 0], [42, -18], [38, 0], [42, 18]]); P('#ffffff'); ell(-10, 4, 10, 7); P('#f08a24'); poly([[-6, -16], [6, -28], [10, -14]]); P('#222'); circ(-22, -4, 4); P('#fff'); circ(-23, -5, 1.4); break;
      case 'moon': P('#f2c94c'); circ(0, 0, 32); P('#fbefc0'); circ(14, -10, 28); P('#f2c94c'); circ(-12, 12, 4); P('#e3b53a'); circ(-18, -6, 3); P('#ffffff'); poly([[30, 20], [33, 27], [40, 28], [34, 32], [36, 40], [30, 35], [24, 40], [26, 32], [20, 28], [27, 27]]); break;
      case 'cloud': P('#7fb7e6'); circ(-16, 6, 18); circ(4, -6, 22); circ(22, 8, 16); ctx.fillRect(-16 * u, 8 * u, 38 * u, 16 * u); P('#d9ecfb'); circ(-2, -10, 10); line('#4a8cc8', 3.5, [[-24, 32], [-4, 32], [-4, 24], [10, 24]]); break;
      case 'bamboo': P('#6dbf4b'); ctx.fillRect(-20 * u, -40 * u, 14 * u, 80 * u); ctx.fillRect(6 * u, -30 * u, 14 * u, 70 * u); P('#3f8f2a'); [-14, 10].forEach((yy) => ctx.fillRect(-21 * u, yy * u, 16 * u, 4 * u)); [-4, 20].forEach((yy) => ctx.fillRect(5 * u, yy * u, 16 * u, 4 * u)); P('#8fd36a'); ell(28, -26, 12, 5, -0.5); ell(-32, -30, 12, 5, 0.6); break;
      case 'peach': P('#ff9a8b'); circ(-8, 6, 26); circ(10, 6, 24); P('#ffc2a8'); ell(-12, 0, 8, 12, 0.3); line('#e0705f', 3, [[2, -16], [2, 28]]); P('#4caf50'); ell(10, -26, 14, 7, -0.5); P('#8a5a2b'); ctx.fillRect(0, -32 * u, 4 * u, 12 * u); break;
      case 'mushroom': P('#f4eadb'); ctx.fillRect(-11 * u, -2 * u, 22 * u, 34 * u); P('#d94f43'); ctx.beginPath(); ctx.moveTo(-38 * u, 4 * u); ctx.quadraticCurveTo(0, -60 * u, 38 * u, 4 * u); ctx.closePath(); ctx.fill(); P('#fff'); circ(-16, -10, 6); circ(8, -20, 7); circ(22, -4, 4); P('#e4d6c2'); ell(0, 32, 14, 4); break;
      case 'bell': P('#e6b422'); ctx.beginPath(); ctx.moveTo(-30 * u, 22 * u); ctx.quadraticCurveTo(-26 * u, -34 * u, 0, -34 * u); ctx.quadraticCurveTo(26 * u, -34 * u, 30 * u, 22 * u); ctx.closePath(); ctx.fill(); P('#c4931a'); ctx.fillRect(-34 * u, 20 * u, 68 * u, 7 * u); circ(0, 34, 7); P('#fff1b8'); ell(-12, -8, 5, 14, 0.2); P('#b23a3a'); ctx.fillRect(-4 * u, -44 * u, 8 * u, 10 * u); break;
    }
    ctx.restore();
  }
  function tileDraw(x, y, w, k, dark, a = 1) {
    const h = w * 1.08, r = w * 0.16; ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(60,30,10,0.35)'; C.rr(x + w * 0.04, y + w * 0.1, w, h, r); ctx.fill();
    ctx.fillStyle = '#c9a77a'; C.rr(x, y + w * 0.06, w, h - w * 0.02, r); ctx.fill();
    const g = ctx.createLinearGradient(x, y, x, y + w); g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#f1e2c6'); ctx.fillStyle = g; C.rr(x, y, w, w, r); ctx.fill();
    face(k, x + w * 0.1, y + w * 0.08, w * 0.8);
    if (dark) { ctx.fillStyle = 'rgba(40,24,12,0.45)'; C.rr(x, y, w, h, r); ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  // ---------- input ----------
  function hitTile(x, y) {
    const lifted = S.tiles.filter((t) => t.lifted && !t.inTray && !t.gone); for (const t of lifted) if (x >= t.lx && x <= t.lx + L.ts && y >= t.ly && y <= t.ly + L.ts) return t;
    const cand = S.tiles.filter((t) => !t.gone && !t.inTray && !t.lifted).sort((a, b) => b.z - a.z); for (const t of cand) { const r = tileRect(t); if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.w) return t; } return null;
  }
  const G = {
    init() {
      ctx = C.ctx; C.font = F;
      ['sound', 'pause', 'play', 'undo', 'shuffle', 'back3', 'p1', 'p2', 'p3'].forEach((k) => { btn[k] = C.button({ label: '', _k: k, round: ['sound', 'pause', 'undo', 'shuffle', 'back3'].includes(k) }); C.buttons.push(btn[k]); });
      Object.assign(btn.sound, { color: '#fff7e6', textColor: '#6b3f22', onClick: () => C.audio.toggle() }); Object.assign(btn.pause, { icon: 'pause', color: '#fff7e6', textColor: '#6b3f22', onClick: () => (S.pausedMenu = true) });
      Object.assign(btn.undo, { icon: 'undo', color: '#4e8fd6', onClick: () => useBoost('undo') }); Object.assign(btn.shuffle, { icon: 'shuffle', color: '#e09a2d', onClick: () => useBoost('shuffle') }); Object.assign(btn.back3, { icon: 'grid', color: '#8e5bd6', onClick: () => useBoost('back3') });
      Object.assign(btn.play, { icon: 'play', color: '#3fa37a', onClick: () => startLevel(C.save.level || 1) });
      S = { screen: 'menu', tiles: null }; window.__G = { S, L, btn, startLevel, pick, free }; window.__win = win;
    },
    layout,
    onDown(x, y) { if (S.screen !== 'play' || S.over || S.pausedMenu) return; const t = hitTile(x, y); if (!t) return; if (t.lifted) { t.lifted = false; t.fromX = t.lx; t.fromY = t.ly; pickRaw(t); layoutLifted(); return; } if (!free(t)) { t.shake = 0.3; C.audio.play('thud', 0.4); return; } pick(t); },
    update(dt) { if (S.screen === 'play' && !S.over && !S.pausedMenu) S.time += dt; if (S.tiles) for (const t of S.tiles) if (t.shake > 0) t.shake -= dt; },
    draw,
  };
  function pickRaw(t) { if (S.tray.length >= TRAY) { t.lifted = true; return; } t.inTray = true; t.m = 0; S.history.push(t); let idx = S.tray.length; for (let i = S.tray.length - 1; i >= 0; i--) if (S.tray[i].k === t.k) { idx = i + 1; break; } S.tray.splice(idx, 0, t); C.tween(t, { m: 1 }, 0.22, C.ease.outCubic, 0, resolveTray); C.audio.play('wood', 0.8); }

  // ---------- drawing ----------
  function bg(W, H) {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f6d6a8'); g.addColorStop(1, '#d9925a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // paper screen pattern
    ctx.strokeStyle = 'rgba(120,60,20,0.08)'; ctx.lineWidth = 2; const s = Math.max(60, Math.min(W, H) / 7); for (let x = (W % s) / 2; x < W; x += s) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += s * 1.3) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // hanging lanterns
    const t = C.time; [0.12, 0.88].forEach((fx, i) => { const x = W * fx, sw = Math.sin(t * 1.3 + i) * 0.06; ctx.save(); ctx.translate(x, 0); ctx.rotate(sw); ctx.strokeStyle = 'rgba(80,40,20,0.5)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, H * 0.05); ctx.stroke(); ctx.globalAlpha = 0.55; face('lantern', -s * 0.4, H * 0.05, s * 0.8); ctx.restore(); });
  }
  function drawPlay(W, H) {
    const hh = L.hh; ctx.fillStyle = 'rgba(90,45,20,0.18)'; ctx.fillRect(0, 0, W, hh);
    C.text(C.t('level', { n: S.level }), W / 2, hh * 0.46, hh * 0.38, '#fff', 'center', F, true, 'rgba(90,40,10,0.45)', '700');
    const left = S.tiles.filter((t) => !t.gone).length, tot = S.tiles.length; const pw = Math.min(W * 0.3, 180); ctx.fillStyle = 'rgba(80,40,10,0.25)'; C.rr(W / 2 - pw / 2, hh * 0.76, pw, hh * 0.1, hh * 0.05); ctx.fill(); ctx.fillStyle = '#ffe08a'; C.rr(W / 2 - pw / 2, hh * 0.76, Math.max(hh * 0.1, pw * (1 - left / tot)), hh * 0.1, hh * 0.05); ctx.fill();
    // board tiles, lowest layer first
    const sorted = S.tiles.filter((t) => !t.gone && !t.inTray && !t.lifted).sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
    for (const t of sorted) { const r = tileRect(t); const sh = t.shake > 0 ? Math.sin(t.shake * 60) * 3 : 0; const sc = t.a; const cx = r.x + r.w / 2, cy = r.y + r.w / 2; const w = r.w * sc * 0.96; tileDraw(cx - w / 2 + sh, cy - w / 2, w, t.k, !free(t), Math.min(1, t.a)); }
    if (S.tut === 1 || S.tut === 2) { const t = sorted.filter((q) => free(q)).pop(); if (t && S.tut === 1) { const r = tileRect(t); const k = (C.time % 1.2) / 1.2; ctx.strokeStyle = 'rgba(255,255,255,' + (1 - k) + ')'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.w / 2, r.w * (0.4 + k * 0.4), 0, 7); ctx.stroke(); } }
    // tray
    const tx = L.tx, ty = L.ty; ctx.fillStyle = 'rgba(60,30,10,0.3)'; C.rr(tx, ty + 6, L.tw, L.th, L.th * 0.3); ctx.fill(); ctx.fillStyle = '#7a4a2a'; C.rr(tx, ty, L.tw, L.th, L.th * 0.3); ctx.fill(); ctx.fillStyle = '#5e361d'; for (let i = 0; i < TRAY; i++) { const p = trayPos(i); C.rr(p.x, p.y, L.ts, L.ts, L.ts * 0.16); ctx.fill(); }
    if (S.tray.length >= TRAY - 1 && !S.over) { ctx.strokeStyle = 'rgba(255,90,70,' + (0.5 + Math.sin(C.time * 8) * 0.4) + ')'; ctx.lineWidth = 3; C.rr(tx, ty, L.tw, L.th, L.th * 0.3); ctx.stroke(); }
    S.tray.forEach((t, i) => { const p = trayPos(i); const m = t.m ?? 1; const x = C.lerp(t.fromX ?? p.x, p.x, m), y = C.lerp(t.fromY ?? p.y, p.y, m); const w = C.lerp(L.h2 * 2, L.ts, m); tileDraw(x, y, w * 0.98, t.k, false); });
    S.tiles.filter((t) => t.lifted && !t.inTray && !t.gone).forEach((t) => tileDraw(t.lx, t.ly, L.ts, t.k, false));
    // booster badges
    ['undo', 'shuffle', 'back3'].forEach((k) => { const b = btn[k]; if (!b.visible || !b.badge) return; const r = b.w * 0.2; ctx.fillStyle = b.badge === '+' ? '#3fa37a' : '#e8473b'; ctx.beginPath(); ctx.arc(b.x + b.w - r * 0.6, b.y + r * 0.6, r, 0, 7); ctx.fill(); C.text(b.badge, b.x + b.w - r * 0.6, b.y + r * 0.62, r * 1.3, '#fff', 'center', F, false, '', '700'); });
    if (S.tut) { const msg = S.tut === 1 ? C.t('tut') : S.tut === 2 ? C.t('tut2') : C.t('tut3'); const y = L.land ? L.ty - L.ts * 2.2 : L.ty - L.ts * 0.75; const cx = L.tx + L.tw / 2; const w = Math.min(L.land ? L.tw : W * 0.92, 460); const fs = C.fitText(msg, w - 24, L.ts * 0.36, F); ctx.fillStyle = 'rgba(70,35,15,0.78)'; C.rr(cx - w / 2, y - fs, w, fs * 2, fs * 0.8); ctx.fill(); C.text(msg, cx, y, fs, '#fff', 'center', F); if (S.tut === 3 && S.time > 6) S.tut = 0; }
  }
  function panel(title) { const p = L.panel; ctx.fillStyle = 'rgba(40,20,8,0.55)'; ctx.fillRect(0, 0, C.W, C.H); ctx.fillStyle = 'rgba(0,0,0,0.25)'; C.rr(p.x, p.y + 8, p.w, p.h, 24); ctx.fill(); ctx.fillStyle = '#fff6e6'; C.rr(p.x, p.y, p.w, p.h, 24); ctx.fill(); ctx.fillStyle = '#b8553b'; C.rr(p.x, p.y, p.w, p.h * 0.2, 24); ctx.fill(); ctx.fillRect(p.x, p.y + p.h * 0.1, p.w, p.h * 0.1); C.text(title, p.x + p.w / 2, p.y + p.h * 0.1, C.fitText(title, p.w * 0.86, p.h * 0.09, F), '#fff', 'center', F, true, 'rgba(0,0,0,0.25)', '700'); }
  function drawMenu(W, H) {
    const m = Math.min(W, H), t = C.time; const title = C.t('title'); const fs = C.fitText(title, W * 0.88, m * 0.12, F);
    const ks = ['cup', 'pot', 'blossom', 'bun', 'lantern']; const ts = m * 0.13; ks.forEach((k, i) => { const x = W / 2 + (i - 2) * ts * 0.82 - ts / 2, y = H * 0.36 - ts / 2 + Math.abs(i - 2) * ts * 0.12 + Math.sin(t * 2 + i) * 3; tileDraw(x, y, ts, k, false); });
    C.text(title, W / 2, H * 0.18, fs, '#fff', 'center', F, true, 'rgba(110,50,15,0.55)', '700');
    const done = (C.save.level || 1) - 1; if (done > 0) C.text(C.t('best', { n: done }), W / 2, H * 0.55, m * 0.042, '#6b3f22', 'center', F, false, '', '600');
  }
  function draw() {
    const W = C.W, H = C.H; setButtons(); bg(W, H);
    if (S.screen === 'menu') drawMenu(W, H); else drawPlay(W, H);
    C.drawParticles(); C.drawFloats(F);
    for (const b of C.buttons) if (!['p1', 'p2', 'p3'].includes(b._k)) C.drawButton(b, { font: F });
    if (S.pausedMenu) panel(C.t('paused'));
    else if (S.over === 'full') { panel(C.t('full')); const p = L.panel; const n = Math.min(S.tray.length, TRAY); const ts = Math.min(p.w * 0.8 / n, p.h * 0.14); S.tray.slice(0, n).forEach((t, i) => tileDraw(p.x + p.w / 2 + (i - n / 2) * ts, p.y + p.h * 0.27, ts * 0.92, t.k, false)); }
    else if (S.over === 'win') { panel(C.t('win')); const p = L.panel; for (let i = 0; i < 3; i++) { const k = C.clamp(S.starK - i, 0, 1); const on = i < S.stars; const s = p.h * 0.1 * (on ? C.ease.outBack(k) : 1); C.icon('star', p.x + p.w / 2 + (i - 1) * p.h * 0.2, p.y + p.h * 0.34, Math.max(0.01, s * 2), on && k > 0 ? '#ffc23d' : '#e2d3bb'); } if (S.stars < 3) C.text(C.t('stars'), p.x + p.w / 2, p.y + p.h * 0.48, C.fitText(C.t('stars'), p.w * 0.85, p.h * 0.045, F), '#8a6a4a', 'center', F); }
    ['p1', 'p2', 'p3'].forEach((k) => C.drawButton(btn[k], { font: F }));
  }
  C.start(G, { dict: DICT, saveKey: 'teahouse', font: F, fonts: { [F]: 'font.woff2' }, music: 'music.mp3', musicLoop: 91.429, musicVolume: 0.38,
    sounds: Object.fromEntries(['click', 'wood', 'thud', 'sparkle', 'poplarge', 'cardslide', 'win', 'fail', 'swish', 'whoosh', 'coin'].map((s) => [s, 'sfx/' + s + '.mp3'])) });
})();
