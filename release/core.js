/* Shared runtime for the games: Bridge startup, saving, sound, ads, input, layout and drawing helpers. Plain JS, no dependencies. */
(function () {
  'use strict';
  const B = () => window.bridge;
  const Core = (window.Core = {});
  Core.W = 0; Core.H = 0; Core.dpr = 1; Core.time = 0; Core.paused = false;
  let canvas, ctx, game, lastT = 0;
  const pauseFlags = { platform: false, hidden: false, ad: false };

  // ---------- math / helpers ----------
  Core.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  Core.lerp = (a, b, t) => a + (b - a) * t;
  Core.ease = { outBack: (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }, outCubic: (t) => 1 - Math.pow(1 - t, 3), inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), outElastic: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1) };
  Core.rng = (seed) => { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  Core.shuffle = (a, r = Math.random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ---------- tweens ----------
  const tweens = [];
  Core.tween = (obj, to, dur, ease = Core.ease.outCubic, delay = 0, done) => { const from = {}; for (const k in to) from[k] = obj[k]; const tw = { obj, from, to, dur, ease, t: -delay, done }; tweens.push(tw); return tw; };
  Core.killTweens = (obj) => { for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].obj === obj) tweens.splice(i, 1); };
  function updateTweens(dt) { for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt; if (tw.t < 0) continue; const p = Math.min(1, tw.t / tw.dur); const e = tw.ease(p); for (const k in tw.to) tw.obj[k] = tw.from[k] + (tw.to[k] - tw.from[k]) * e; if (p >= 1) { tweens.splice(i, 1); tw.done && tw.done(); } } }
  const timers = [];
  Core.after = (sec, fn) => timers.push({ t: sec, fn });
  function updateTimers(dt) { for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const f = timers[i].fn; timers.splice(i, 1); f(); } } }

  // ---------- particles ----------
  const parts = [];
  Core.burst = (x, y, n, colors, opt = {}) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = (opt.speed || 220) * (0.4 + Math.random() * 0.8); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (opt.up || 60), life: (opt.life || 0.8) * (0.6 + Math.random() * 0.6), age: 0, size: (opt.size || 6) * (0.6 + Math.random() * 0.8), color: colors[i % colors.length], g: opt.gravity ?? 500, shape: opt.shape || 'circle', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10 }); } };
  function updateParts(dt) { for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.age += dt; if (p.age >= p.life) { parts.splice(i, 1); continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; } }
  Core.drawParticles = () => { for (const p of parts) { const k = 1 - p.age / p.life; ctx.globalAlpha = Math.min(1, k * 1.5); ctx.fillStyle = p.color; if (p.shape === 'rect') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore(); } else if (p.shape === 'star') { Core.star(p.x, p.y, p.size * k + 1, p.size * 0.45 * k + 0.5, 5, p.rot); ctx.fill(); } else { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, p.size * k), 0, 7); ctx.fill(); } } ctx.globalAlpha = 1; };
  Core.clearParticles = () => (parts.length = 0);

  // ---------- floating text ----------
  const floats = [];
  Core.floatText = (text, x, y, color = '#fff', size = 28) => floats.push({ text, x, y, color, size, age: 0 });
  Core.drawFloats = (font) => { for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i]; const k = f.age / 1.1; if (k >= 1) { floats.splice(i, 1); continue; } ctx.globalAlpha = 1 - k * k; Core.text(f.text, f.x, f.y - k * 60, f.size * (1 + 0.2 * Math.sin(Math.min(1, k * 4) * Math.PI)), f.color, 'center', font, true); } ctx.globalAlpha = 1; };

  // ---------- drawing ----------
  Core.rr = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  Core.star = (x, y, r1, r2, n = 5, rot = -Math.PI / 2) => { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r2 : r1; const a = rot + (i * Math.PI) / n; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); };
  Core.font = 'sans-serif';
  Core.text = (s, x, y, size, color, align = 'center', font, outline = false, outlineColor = 'rgba(0,0,0,0.35)', weight = '') => { ctx.font = `${weight} ${Math.round(size)}px "${font || Core.font}", sans-serif`; ctx.textAlign = align; ctx.textBaseline = 'middle'; if (outline) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, size * 0.16); ctx.strokeStyle = outlineColor; ctx.strokeText(s, x, y); } ctx.fillStyle = color; ctx.fillText(s, x, y); };
  Core.fitText = (s, maxW, size, font) => { ctx.font = `${Math.round(size)}px "${font || Core.font}", sans-serif`; const w = ctx.measureText(s).width; return w > maxW ? size * (maxW / w) : size; };
  Core.shade = (hex, amt) => { const n = parseInt(hex.slice(1), 16); let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt; r = Core.clamp(r, 0, 255); g = Core.clamp(g, 0, 255); b = Core.clamp(b, 0, 255); return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1); };

  // ---------- vector icons (drawn, never emoji) ----------
  Core.icon = (name, x, y, s, color = '#fff') => {
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24); ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const P = (d) => { ctx.beginPath(); d(); };
    switch (name) {
      case 'sound': P(() => { ctx.moveTo(-9, -4); ctx.lineTo(-4, -4); ctx.lineTo(2, -9); ctx.lineTo(2, 9); ctx.lineTo(-4, 4); ctx.lineTo(-9, 4); ctx.closePath(); }); ctx.fill(); P(() => ctx.arc(3, 0, 6, -0.9, 0.9)); ctx.stroke(); P(() => ctx.arc(3, 0, 10, -0.9, 0.9)); ctx.stroke(); break;
      case 'mute': P(() => { ctx.moveTo(-9, -4); ctx.lineTo(-4, -4); ctx.lineTo(2, -9); ctx.lineTo(2, 9); ctx.lineTo(-4, 4); ctx.lineTo(-9, 4); ctx.closePath(); }); ctx.fill(); P(() => { ctx.moveTo(6, -4); ctx.lineTo(12, 4); ctx.moveTo(12, -4); ctx.lineTo(6, 4); }); ctx.stroke(); break;
      case 'pause': Core.rr(-7, -8, 5, 16, 1.5); ctx.fill(); Core.rr(2, -8, 5, 16, 1.5); ctx.fill(); break;
      case 'play': P(() => { ctx.moveTo(-6, -9); ctx.lineTo(9, 0); ctx.lineTo(-6, 9); ctx.closePath(); }); ctx.fill(); break;
      case 'home': P(() => { ctx.moveTo(-10, 0); ctx.lineTo(0, -9); ctx.lineTo(10, 0); ctx.lineTo(7, 0); ctx.lineTo(7, 9); ctx.lineTo(2, 9); ctx.lineTo(2, 3); ctx.lineTo(-2, 3); ctx.lineTo(-2, 9); ctx.lineTo(-7, 9); ctx.lineTo(-7, 0); ctx.closePath(); }); ctx.fill(); break;
      case 'restart': P(() => ctx.arc(0, 0, 8, -2.6, 2.2)); ctx.stroke(); P(() => { ctx.moveTo(-10, -9); ctx.lineTo(-7, -2.5); ctx.lineTo(-1, -6); ctx.closePath(); }); ctx.fill(); break;
      case 'undo': P(() => { ctx.moveTo(-6, -2); ctx.lineTo(4, -2); ctx.arc(4, 3, 5, -Math.PI / 2, Math.PI / 2); ctx.lineTo(-2, 8); }); ctx.stroke(); P(() => { ctx.moveTo(-10, -2); ctx.lineTo(-4, -7); ctx.lineTo(-4, 3); ctx.closePath(); }); ctx.fill(); break;
      case 'shuffle': P(() => { ctx.moveTo(-10, -6); ctx.bezierCurveTo(0, -6, 0, 6, 8, 6); ctx.moveTo(-10, 6); ctx.bezierCurveTo(0, 6, 0, -6, 8, -6); }); ctx.stroke(); [[-6, 1], [6, 1]].forEach(([yy]) => 0); P(() => { ctx.moveTo(7, -10); ctx.lineTo(12, -6); ctx.lineTo(7, -2); ctx.closePath(); ctx.moveTo(7, 2); ctx.lineTo(12, 6); ctx.lineTo(7, 10); ctx.closePath(); }); ctx.fill(); break;
      case 'hint': P(() => ctx.arc(0, -3, 7, 0, 7)); ctx.fill(); Core.rr(-3.5, 4, 7, 5, 1.5); ctx.fill(); break;
      case 'star': Core.star(0, 0, 11, 5); ctx.fill(); break;
      case 'lock': Core.rr(-7, -1, 14, 11, 2.5); ctx.fill(); P(() => ctx.arc(0, -2, 5, Math.PI, 0)); ctx.stroke(); break;
      case 'close': P(() => { ctx.moveTo(-7, -7); ctx.lineTo(7, 7); ctx.moveTo(7, -7); ctx.lineTo(-7, 7); }); ctx.lineWidth = 3.4; ctx.stroke(); break;
      case 'check': P(() => { ctx.moveTo(-8, 0); ctx.lineTo(-2, 6); ctx.lineTo(9, -6); }); ctx.lineWidth = 3.6; ctx.stroke(); break;
      case 'video': Core.rr(-10, -6, 14, 12, 2.5); ctx.fill(); P(() => { ctx.moveTo(5, -1); ctx.lineTo(11, -5); ctx.lineTo(11, 5); ctx.lineTo(5, 1); ctx.closePath(); }); ctx.fill(); break;
      case 'next': P(() => { ctx.moveTo(-8, -8); ctx.lineTo(4, 0); ctx.lineTo(-8, 8); ctx.closePath(); }); ctx.fill(); Core.rr(5, -8, 4, 16, 1.5); ctx.fill(); break;
      case 'grid': for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { Core.rr(-9 + i * 6.5, -9 + j * 6.5, 5, 5, 1.2); ctx.fill(); } break;
      case 'bulb': P(() => ctx.arc(0, -3, 7, 0, 7)); ctx.fill(); Core.rr(-3.5, 4, 7, 5, 1.5); ctx.fill(); break;
      case 'trophy': P(() => { ctx.moveTo(-7, -9); ctx.lineTo(7, -9); ctx.lineTo(6, -1); ctx.quadraticCurveTo(0, 5, -6, -1); ctx.closePath(); }); ctx.fill(); Core.rr(-2, 2, 4, 5, 1); ctx.fill(); Core.rr(-6, 7, 12, 3, 1); ctx.fill(); P(() => { ctx.arc(-8, -5, 3, Math.PI / 2, -Math.PI / 2, false); ctx.moveTo(8, -8); ctx.arc(8, -5, 3, -Math.PI / 2, Math.PI / 2); }); ctx.lineWidth = 2; ctx.stroke(); break;
      case 'coin': P(() => ctx.arc(0, 0, 9, 0, 7)); ctx.fill(); ctx.globalCompositeOperation = 'destination-out'; P(() => ctx.arc(0, 0, 5.5, 0, 7)); ctx.lineWidth = 2; ctx.stroke(); ctx.globalCompositeOperation = 'source-over'; break;
      default: break;
    }
    ctx.restore();
  };

  // ---------- buttons ----------
  Core.buttons = [];
  Core.button = (b) => { b.scale = 1; b.hot = false; b.enabled = b.enabled ?? true; return b; };
  Core.hit = (b, x, y) => b && b.visible !== false && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  Core.drawButton = (b, style = {}) => {
    if (b.visible === false) return; const s = b.hot ? 0.94 : 1; const cx = b.x + b.w / 2, cy = b.y + b.h / 2; ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
    const col = b.enabled ? (b.color || style.color || '#3aa76d') : '#9aa0a6'; const r = b.round ? Math.min(b.w, b.h) / 2 : (style.radius ?? Math.min(b.w, b.h) * 0.28);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; Core.rr(-b.w / 2, -b.h / 2 + b.h * 0.08, b.w, b.h, r); ctx.fill();
    ctx.fillStyle = Core.shade(col, -28); Core.rr(-b.w / 2, -b.h / 2 + b.h * 0.05, b.w, b.h, r); ctx.fill();
    const g = ctx.createLinearGradient(0, -b.h / 2, 0, b.h / 2); g.addColorStop(0, Core.shade(col, 22)); g.addColorStop(1, col); ctx.fillStyle = g; Core.rr(-b.w / 2, -b.h / 2, b.w, b.h * 0.95, r); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; Core.rr(-b.w / 2 + 4, -b.h / 2 + 3, b.w - 8, b.h * 0.36, r * 0.7); ctx.fill();
    const tc = b.textColor || style.textColor || '#fff';
    if (b.icon && b.label) { const is = b.h * 0.5; const fs = Core.fitText(b.label, b.w - is - b.h * 0.6, b.h * 0.38, style.font); ctx.font = `${Math.round(fs)}px "${style.font || Core.font}", sans-serif`; const tw = ctx.measureText(b.label).width; const total = is + 8 + tw; Core.icon(b.icon, -total / 2 + is / 2, -1, is, tc); Core.text(b.label, -total / 2 + is + 8, 0, fs, tc, 'left', style.font, true, 'rgba(0,0,0,0.25)'); }
    else if (b.icon) Core.icon(b.icon, 0, 0, Math.min(b.w, b.h) * 0.55, tc);
    else Core.text(b.label, 0, 0, Core.fitText(b.label, b.w * 0.86, b.h * 0.42, style.font), tc, 'center', style.font, true, 'rgba(0,0,0,0.25)');
    if (b.badge) { ctx.fillStyle = '#e8453c'; ctx.beginPath(); ctx.arc(b.w / 2 - 4, -b.h / 2 + 4, b.h * 0.22, 0, 7); ctx.fill(); Core.text(String(b.badge), b.w / 2 - 4, -b.h / 2 + 4, b.h * 0.26, '#fff', 'center', style.font); }
    ctx.restore();
  };

  // ---------- localisation ----------
  Core.lang = 'en'; Core.dict = {};
  Core.t = (k, vars) => { let s = (Core.dict[Core.lang] && Core.dict[Core.lang][k]) || (Core.dict.en && Core.dict.en[k]) || k; if (vars) for (const v in vars) s = s.replace('{' + v + '}', vars[v]); return s; };

  // ---------- save ----------
  Core.save = {}; let saveKey = 'save';
  Core.persist = () => { try { const p = B() && B().storage && B().storage.set([saveKey], [JSON.stringify(Core.save)]); p && p.catch && p.catch(() => {}); } catch (e) { /* storage unavailable: keep playing */ } };

  // ---------- audio ----------
  const A = (Core.audio = { ctx: null, buffers: {}, music: null, musicSrc: null, userMuted: false, platformOn: true, started: false });
  function audioGainTarget() { return A.userMuted || !A.platformOn || Core.paused ? 0 : 1; }
  A.apply = () => { if (!A.ctx) return; const g = audioGainTarget(); A.master.gain.setTargetAtTime(g, A.ctx.currentTime, 0.03); if (g === 0 && (Core.paused || !A.platformOn)) { if (A.ctx.state === 'running') A.ctx.suspend().catch(() => {}); } else if (A.unlocked && A.ctx.state !== 'running' && !Core.paused) A.ctx.resume().catch(() => {}); };
  A.play = (name, vol = 1, rate = 1) => { if (!A.ctx || !A.buffers[name] || audioGainTarget() === 0 || A.ctx.state !== 'running') return; const s = A.ctx.createBufferSource(); s.buffer = A.buffers[name]; s.playbackRate.value = rate; const g = A.ctx.createGain(); g.gain.value = vol; s.connect(g).connect(A.sfx); s.start(); };
  A.startMusic = () => { if (!A.ctx || A.musicSrc || !A.buffers.__music) return; const s = A.ctx.createBufferSource(); s.buffer = A.buffers.__music; s.loop = true; if (A.loopSec && A.loopSec < s.buffer.duration) { s.loopStart = 0; s.loopEnd = A.loopSec; } s.connect(A.musicGain); s.start(); A.musicSrc = s; };
  A.toggle = () => { A.userMuted = !A.userMuted; Core.save.muted = A.userMuted; Core.persist(); A.apply(); if (!A.userMuted) A.play('click', 0.6); };
  function unlockAudio() { if (!A.ctx) return; A.unlocked = true; if (!Core.paused && A.platformOn) A.ctx.resume().then(() => A.startMusic()).catch(() => {}); else A.startMusic(); }

  // ---------- pause ----------
  function updatePause() { const p = pauseFlags.platform || pauseFlags.hidden || pauseFlags.ad; if (p !== Core.paused) { Core.paused = p; game && game.onPause && game.onPause(p); } A.apply(); }
  Core.setAdOpen = (v) => { pauseFlags.ad = v; updatePause(); };

  // ---------- ads ----------
  Core.ads = {
    interstitial(placement) {
      return new Promise((resolve) => {
        const br = B(); if (!br || !br.advertisement || !br.advertisement.isInterstitialSupported) return resolve();
        let done = false; const finish = () => { if (done) return; done = true; br.advertisement.off && br.advertisement.off(br.EVENT_NAME.INTERSTITIAL_STATE_CHANGED, on); Core.setAdOpen(false); resolve(); };
        const on = (st) => { if (st === 'opened') Core.setAdOpen(true); else if (st === 'closed' || st === 'failed') finish(); };
        try { br.advertisement.on(br.EVENT_NAME.INTERSTITIAL_STATE_CHANGED, on); br.advertisement.showInterstitial(placement); } catch (e) { finish(); }
        setTimeout(() => { if (!done && !pauseFlags.ad) finish(); }, 2500);
      });
    },
    get rewardedSupported() { const br = B(); return !!(br && br.advertisement && br.advertisement.isRewardedSupported); },
    rewarded(placement) {
      return new Promise((resolve) => {
        const br = B(); if (!Core.ads.rewardedSupported) return resolve(false);
        let rewarded = false, done = false; const finish = () => { if (done) return; done = true; br.advertisement.off && br.advertisement.off(br.EVENT_NAME.REWARDED_STATE_CHANGED, on); Core.setAdOpen(false); resolve(rewarded); };
        const on = (st) => { if (st === 'opened') Core.setAdOpen(true); else if (st === 'rewarded') rewarded = true; else if (st === 'closed' || st === 'failed') finish(); };
        try { br.advertisement.on(br.EVENT_NAME.REWARDED_STATE_CHANGED, on); br.advertisement.showRewarded(placement); } catch (e) { finish(); }
      });
    },
  };
  Core.msg = (m, data) => { try { B() && B().platform.sendMessage(m, data); } catch (e) { /* ignore */ } };

  // ---------- layout ----------
  function resize() { const w = window.innerWidth, h = window.innerHeight; Core.dpr = Math.min(window.devicePixelRatio || 1, 2.5); Core.W = w; Core.H = h; canvas.width = Math.round(w * Core.dpr); canvas.height = Math.round(h * Core.dpr); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; game && game.layout && game.layout(w, h); }

  // ---------- input ----------
  function pos(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function setupInput() {
    canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); unlockAudio(); Core.lastPointer = e.pointerType; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} const p = pos(e); if (Core.paused) return; for (const b of Core.buttons) if (b.enabled && Core.hit(b, p.x, p.y)) { b.hot = true; Core._pressed = b; return; } game.onDown && game.onDown(p.x, p.y, e); });
    canvas.addEventListener('pointermove', (e) => { const p = pos(e); if (Core._pressed) { Core._pressed.hot = Core.hit(Core._pressed, p.x, p.y); return; } if (!Core.paused) game.onMove && game.onMove(p.x, p.y, e); });
    const up = (e) => { const p = pos(e); if (Core._pressed) { const b = Core._pressed; Core._pressed = null; const ok = b.hot; b.hot = false; if (ok && !Core.paused) { A.play('click', 0.55); b.onClick && b.onClick(); } return; } if (!Core.paused) game.onUp && game.onUp(p.x, p.y, e); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') return; unlockAudio(); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault(); if (!Core.paused) game.onKey && game.onKey(e.key, e); });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }
  Core.isTouch = () => { const br = B(); const t = br && br.device && br.device.type; if (t === 'mobile' || t === 'tablet') return true; try { return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; } catch (e) { return false; } };

  // ---------- main loop ----------
  function frame(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0); lastT = t;
    if (!Core.paused) { Core.time += dt; updateTweens(dt); updateTimers(dt); updateParts(dt); game.update && game.update(dt); }
    ctx.setTransform(Core.dpr, 0, 0, Core.dpr, 0, 0); game.draw(ctx);
    requestAnimationFrame(frame);
  }

  async function loadFont(name, url) { try { const f = new FontFace(name, `url(${url})`); await f.load(); document.fonts.add(f); } catch (e) { /* fall back to system font */ } }
  async function loadAudio(name, url) { try { const r = await fetch(url); const ab = await r.arrayBuffer(); A.buffers[name] = await new Promise((res, rej) => A.ctx.decodeAudioData(ab, res, rej)); } catch (e) { /* missing sound is not fatal */ } }

  // ---------- boot ----------
  Core.start = async function (g, cfg) {
    game = g; saveKey = cfg.saveKey || 'save';
    const br = B();
    try { await br.initialize(); } catch (e) { console.warn('Bridge init failed', e); }
    const prog = (p) => { try { br && br.setGameLoadingProgress && br.setGameLoadingProgress(Math.round(p)); } catch (e) { /* ignore */ } };
    prog(5);
    try { Core.lang = (br.platform.language || 'en').slice(0, 2).toLowerCase(); } catch (e) { Core.lang = 'en'; }
    Core.dict = cfg.dict || {}; if (!Core.dict[Core.lang]) Core.lang = 'en';
    // canvas only after the Bridge is ready
    canvas = document.createElement('canvas'); canvas.id = 'game'; document.body.appendChild(canvas); ctx = canvas.getContext('2d'); Core.ctx = ctx;
    resize(); window.addEventListener('resize', resize); setTimeout(resize, 300);
    // audio + pause wiring
    const AC = window.AudioContext || window.webkitAudioContext; if (AC) { A.ctx = new AC(); A.master = A.ctx.createGain(); A.master.connect(A.ctx.destination); A.musicGain = A.ctx.createGain(); A.musicGain.gain.value = cfg.musicVolume ?? 0.45; A.musicGain.connect(A.master); A.sfx = A.ctx.createGain(); A.sfx.gain.value = 0.9; A.sfx.connect(A.master); A.loopSec = cfg.musicLoop; }
    try { A.platformOn = br.platform.isAudioEnabled !== false; br.platform.on(br.EVENT_NAME.AUDIO_STATE_CHANGED, (on) => { A.platformOn = !!on; A.apply(); }); br.platform.on(br.EVENT_NAME.PAUSE_STATE_CHANGED, (p) => { pauseFlags.platform = !!p; updatePause(); }); } catch (e) { /* mock platform */ }
    try { if (br.advertisement.interstitialState === 'opened') pauseFlags.ad = true; } catch (e) { /* ignore */ }
    document.addEventListener('visibilitychange', () => { pauseFlags.hidden = document.hidden; updatePause(); });
    window.addEventListener('pagehide', () => { pauseFlags.hidden = true; updatePause(); });
    // load save, fonts and sounds with progress
    const jobs = [];
    jobs.push((async () => { try { const d = await br.storage.get([saveKey]); const v = d && d[0]; Core.save = v ? (typeof v === 'string' ? JSON.parse(v) : v) : {}; } catch (e) { Core.save = {}; } })());
    for (const [n, u] of Object.entries(cfg.fonts || {})) jobs.push(loadFont(n, u));
    if (A.ctx) { for (const [n, u] of Object.entries(cfg.sounds || {})) jobs.push(loadAudio(n, u)); if (cfg.music) jobs.push(loadAudio('__music', cfg.music)); }
    let done = 0; jobs.forEach((j) => j.then(() => { done++; prog(5 + (done / jobs.length) * 90); }));
    await Promise.all(jobs);
    if (cfg.font) Core.font = cfg.font;
    A.userMuted = !!Core.save.muted; A.apply();
    setupInput();
    game.init && game.init();
    resize();
    lastT = performance.now(); requestAnimationFrame((t) => { frame(t); prog(100); requestAnimationFrame(() => Core.msg('game_ready')); });
  };
})();
