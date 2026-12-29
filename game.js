/* ============================================================
   NEON BREAKOUT — wypasiona wizualnie wersja klasyka
   Czysty Canvas 2D, bez zależności. Web Audio: SFX + muzyka.
   ============================================================ */
(() => {
  'use strict';

  // ---------- Wymiary logiczne (świat gry) ----------
  const W = 880;
  const H = 640;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const post = NeonFX.createPost(document.getElementById('fx'));

  // ---------- DOM ----------
  const $score = document.getElementById('score');
  const $level = document.getElementById('level');
  const $lives = document.getElementById('lives');
  const $combo = document.getElementById('combo-badge');
  const $comboText = document.getElementById('combo-text');
  const $overlay = document.getElementById('overlay');
  const $overlayPanel = $overlay.querySelector('.overlay-panel');
  const $overlayTitle = $overlay.querySelector('.title');
  const $overlaySub = document.getElementById('overlay-subtitle');
  const $overlayStats = document.getElementById('overlay-stats');
  const $startBtn = document.getElementById('start-btn');
  const $muteBtn = document.getElementById('mute-btn');
  const $musicBtn = document.getElementById('music-btn');
  const $nameEntry = document.getElementById('name-entry');
  const $nameInput = document.getElementById('name-input');
  const $saveScore = document.getElementById('save-score');
  const $scoreboard = document.getElementById('scoreboard');
  const $scoreList = document.getElementById('score-list');

  // ============================================================
  //  Responsywne skalowanie z zachowaniem proporcji + DPR
  // ============================================================
  let scale = 1;
  let px = 1;       // piksele ekranu na jednostkę świata gry
  let resScale = 1; // obniżane przez automatyczną jakość
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * resScale;
    const margin = 28;
    scale = Math.min((window.innerWidth - margin) / W, (window.innerHeight - margin) / H);
    canvas.style.width = (W * scale) + 'px';
    canvas.style.height = (H * scale) + 'px';
    px = scale * dpr;
    canvas.width = Math.round(W * px);
    canvas.height = Math.round(H * px);
    ctx.setTransform(px, 0, 0, px, 0, 0);
    const fx = document.getElementById('fx').style;
    fx.width = canvas.style.width; fx.height = canvas.style.height;
  }
  window.addEventListener('resize', resize);
  resize();

  const quality = NeonFX.createQuality((q) => {
    resScale = q.res; post.setEnabled(q.post); resize();
  });
  // systemowe „ogranicz animacje": słabsze wstrząsy, błyski i fale
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motion = () => reducedMotion.matches ? 0.25 : 1;

  // ============================================================
  //  Audio — SFX syntezowane + muzyka w tle (Web Audio)
  // ============================================================
  const Audio = (() => {
    let actx = null, master = null, sfx = null, musicGain = null;
    let muted = false, musicOn = false;
    let schedTimer = null, step = 0, nextTime = 0;
    let trackIdx = 0, intensity = 0, forcedTrack = false;
    const STEP_DUR = 0.2272; // ~110 BPM, ósemka
    const clampA = (v) => v < 0 ? 0 : v > 1 ? 1 : v;

    const VKEY = 'neonBreakoutVol';
    let vol = { master: 0.7, music: 0.6, sfx: 0.9 };
    try { vol = Object.assign(vol, JSON.parse(localStorage.getItem(VKEY)) || {}); } catch {}
    function saveVol() { try { localStorage.setItem(VKEY, JSON.stringify(vol)); } catch {} }

    function ensure() {
      if (actx) return;
      actx = new (window.AudioContext || window.webkitAudioContext)();
      master = actx.createGain(); master.gain.value = muted ? 0 : vol.master; master.connect(actx.destination);
      sfx = actx.createGain(); sfx.gain.value = vol.sfx; sfx.connect(master);
      musicGain = actx.createGain(); musicGain.gain.value = 0.0; musicGain.connect(master);
    }
    function resume() { ensure(); if (actx.state === 'suspended') actx.resume(); }

    function tone(freq, dur, type = 'sine', vol = 0.3, glideTo = null) {
      if (muted) return; resume();
      const t = actx.currentTime;
      const osc = actx.createOscillator(), g = actx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(freq, t);
      if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(sfx);
      osc.start(t); osc.stop(t + dur + 0.02);
    }
    function noise(dur, v = 0.25, hp = 800, dest) {
      if (muted) return; resume();
      const t = actx.currentTime;
      const buf = actx.createBuffer(1, actx.sampleRate * dur, actx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const src = actx.createBufferSource(); src.buffer = buf;
      const g = actx.createGain(); g.gain.value = v;
      const f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
      src.connect(f); f.connect(g); g.connect(dest || sfx); src.start(t);
    }

    // ----- Muzyka: 3 utwory (progresje akordów) -----
    const TRACKS = [
      { name: 'Synthwave', wave: ['triangle', 'square', 'triangle'], bars: [
        { root: 110.00, arp: [220.00, 261.63, 329.63, 440.00], pad: [220, 261.63, 329.63] },
        { root: 87.31, arp: [174.61, 220.00, 261.63, 349.23], pad: [174.61, 220, 261.63] },
        { root: 130.81, arp: [261.63, 329.63, 392.00, 523.25], pad: [261.63, 329.63, 392] },
        { root: 98.00, arp: [196.00, 246.94, 293.66, 392.00], pad: [196, 246.94, 293.66] } ] },
      { name: 'Darkwave', wave: ['sine', 'triangle', 'sawtooth'], bars: [
        { root: 73.42, arp: [146.83, 174.61, 220.00, 293.66], pad: [146.83, 174.61, 220.00] },
        { root: 116.54, arp: [116.54, 146.83, 233.08, 293.66], pad: [116.54, 146.83, 174.61] },
        { root: 87.31, arp: [174.61, 220.00, 261.63, 349.23], pad: [174.61, 220.00, 261.63] },
        { root: 130.81, arp: [130.81, 164.81, 196.00, 261.63], pad: [130.81, 164.81, 196.00] } ] },
      { name: 'Drive', wave: ['sawtooth', 'square', 'triangle'], bars: [
        { root: 82.41, arp: [164.81, 196.00, 246.94, 329.63], pad: [164.81, 196.00, 246.94] },
        { root: 130.81, arp: [130.81, 164.81, 196.00, 329.63], pad: [130.81, 164.81, 196.00] },
        { root: 98.00, arp: [196.00, 246.94, 293.66, 392.00], pad: [196.00, 246.94, 293.66] },
        { root: 73.42, arp: [146.83, 185.00, 220.00, 293.66], pad: [146.83, 185.00, 220.00] } ] }
    ];
    function mTone(freq, time, dur, type, v, cut) {
      const osc = actx.createOscillator(), g = actx.createGain(), f = actx.createBiquadFilter();
      osc.type = type; osc.frequency.value = freq;
      f.type = 'lowpass'; f.frequency.value = cut || 2000;
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(v, time + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(f); f.connect(g); g.connect(musicGain);
      osc.start(time); osc.stop(time + dur + 0.05);
    }
    function mHat(time, v) {
      const dur = 0.05;
      const buf = actx.createBuffer(1, actx.sampleRate * dur, actx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const src = actx.createBufferSource(); src.buffer = buf;
      const g = actx.createGain(); g.gain.value = v;
      const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 8000;
      src.connect(f); f.connect(g); g.connect(musicGain); src.start(time);
    }
    function mKick(time, v) {
      const osc = actx.createOscillator(), g = actx.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(150, time);
      osc.frequency.exponentialRampToValueAtTime(45, time + 0.12);
      g.gain.setValueAtTime(v, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
      osc.connect(g); g.connect(musicGain); osc.start(time); osc.stop(time + 0.18);
    }
    function playStep(s, time) {
      const tr = TRACKS[trackIdx];
      const bar = tr.bars[(s >> 3) % 4];
      const i = s % 8;
      const cut = 1100 + intensity * 3400; // szerszy zakres jasności
      if (i % 2 === 0) mTone(bar.root, time, 0.42, tr.wave[0], 0.34, 600);
      const seq = [0, 1, 2, 3, 2, 1, 0, 1];
      mTone(bar.arp[seq[i]] * 2, time, 0.22, tr.wave[1], 0.05 + intensity * 0.10, cut);
      mTone(bar.arp[seq[i]], time, 0.26, tr.wave[2], 0.10, 1800);
      if (i === 0) bar.pad.forEach(f => mTone(f, time, STEP_DUR * 8, 'sawtooth', 0.035, 900));
      // warstwy dynamiczne — wyraźnie zależne od intensywności
      if (intensity > 0.25) mHat(time, 0.03 + intensity * 0.08);
      if (intensity > 0.45 && i % 2 === 1) mHat(time + STEP_DUR * 0.5, 0.04 + intensity * 0.05); // podwójny hat
      if (intensity > 0.4 && i % 4 === 0) mKick(time, 0.18 + intensity * 0.22);
      if (intensity > 0.6) mTone(bar.arp[seq[i]] * 4, time, 0.18, 'square', 0.03 + intensity * 0.05, cut + 1500); // lead
    }
    function scheduler() {
      while (nextTime < actx.currentTime + 0.25) { playStep(step, nextTime); nextTime += STEP_DUR; step++; }
    }
    function musicTarget() { return (0.05 + intensity * 0.24) * vol.music * 1.7; } // większy skok głośności
    function startMusic() {
      resume(); musicOn = true;
      musicGain.gain.cancelScheduledValues(actx.currentTime);
      musicGain.gain.linearRampToValueAtTime(musicTarget(), actx.currentTime + 1.2);
      step = 0; nextTime = actx.currentTime + 0.1;
      if (schedTimer) clearInterval(schedTimer);
      schedTimer = setInterval(scheduler, 25);
    }
    function stopMusic() {
      musicOn = false;
      if (actx) musicGain.gain.linearRampToValueAtTime(0.0001, actx.currentTime + 0.4);
      if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
    }

    return {
      brick(c) { tone(420 + Math.min(c, 14) * 45, 0.10, 'square', 0.18); },
      paddle() { tone(180, 0.09, 'sine', 0.25, 120); },
      wall() { tone(140, 0.06, 'sine', 0.12); },
      steel() { tone(2200, 0.05, 'square', 0.08, 1500); tone(700, 0.05, 'square', 0.06); },
      power() { tone(520, 0.16, 'triangle', 0.3, 880); tone(660, 0.18, 'sine', 0.2, 1100); },
      coin() { tone(880, 0.07, 'square', 0.16, 1320); tone(1320, 0.10, 'square', 0.12); },
      bad() { tone(160, 0.3, 'sawtooth', 0.3, 70); noise(0.25, 0.2, 400); },
      rocket() { tone(900, 0.14, 'sawtooth', 0.15, 200); },
      explode() { noise(0.35, 0.35, 200); tone(90, 0.4, 'sawtooth', 0.3, 40); },
      lose() { tone(220, 0.5, 'sawtooth', 0.28, 60); noise(0.4, 0.18); },
      launch() { tone(300, 0.18, 'triangle', 0.25, 700); },
      level() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.28), i * 90)); },
      gameover() { [400, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'sawtooth', 0.25), i * 160)); },
      win() { [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'square', 0.25), i * 110)); },
      toggleMute() { muted = !muted; ensure(); master.gain.value = muted ? 0 : vol.master; if (!muted) resume(); return muted; },
      toggleMusic() { if (musicOn) stopMusic(); else startMusic(); return musicOn; },
      setMaster(v) { vol.master = clampA(v); saveVol(); if (master && !muted) master.gain.value = vol.master; },
      setMusicVol(v) { vol.music = clampA(v); saveVol(); if (musicOn && musicGain) musicGain.gain.value = musicTarget(); },
      setSfxVol(v) { vol.sfx = clampA(v); saveVol(); if (sfx) sfx.gain.value = vol.sfx; },
      setIntensity(x) { intensity = clampA(x); if (musicOn && musicGain) musicGain.gain.value = musicTarget(); },
      setTrack(i) { trackIdx = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length; },
      autoTrack(i) { if (!forcedTrack) trackIdx = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length; },
      cycleTrack() { forcedTrack = true; trackIdx = (trackIdx + 1) % TRACKS.length; if (!musicOn) startMusic(); return TRACKS[trackIdx].name; },
      trackName() { return TRACKS[trackIdx].name; },
      get trackCount() { return TRACKS.length; },
      get vol() { return vol; },
      get muted() { return muted; },
      get musicOn() { return musicOn; }
    };
  })();

  // ============================================================
  //  Pomocnicze
  // ============================================================
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;
  const hsl = (h, s, l, a = 1) => `hsla(${h}, ${s}%, ${l}%, ${a})`;

  // ============================================================
  //  Motywy / skórki
  // ============================================================
  const THEMES = {
    neon: {
      name: 'NEON', nebula: '157, 78, 221', stars: ['#bfefff', '#7a6bff'],
      grid: 'rgba(0, 240, 255, 0.06)', accent: 190, accentColor: '#00f0ff',
      paddle: ['#aefcff', '#00f0ff', '#0077aa'], paddleGlow: '#00f0ff', paddleEnd: '#ff00e6',
      ball: ['#ffffff', '#aefcff', '#00d6ff'], ballGlow: '#9fefff', ballTrail: 190,
      brick: (h) => ({ h, s: 92 }),
      css: { cyan: '#00f0ff', magenta: '#ff00e6', purple: '#9d4edd' }, scan: false, tint: null
    },
    vapor: {
      name: 'VAPORWAVE', nebula: '180, 90, 255', stars: ['#ffd6f6', '#8be9ff'],
      grid: 'rgba(255, 120, 230, 0.07)', accent: 300, accentColor: '#ff77e6',
      paddle: ['#fff0fb', '#ff77e6', '#7a2bd6'], paddleGlow: '#ff77e6', paddleEnd: '#26e0ff',
      ball: ['#ffffff', '#ffd6f6', '#26e0ff'], ballGlow: '#ffb3ec', ballTrail: 300,
      brick: (h) => ({ h: (h + 110) % 360, s: 95 }),
      css: { cyan: '#26e0ff', magenta: '#ff77e6', purple: '#b15cff' }, scan: false, tint: 'rgba(60, 0, 60, 0.06)'
    },
    crt: {
      name: 'CRT RETRO', nebula: '120, 90, 30', stars: ['#ffe7a0', '#bf8f3f'],
      grid: 'rgba(255, 176, 0, 0.07)', accent: 40, accentColor: '#ffb000',
      paddle: ['#fff0c0', '#ffb000', '#a05a00'], paddleGlow: '#ffb000', paddleEnd: '#ff7000',
      ball: ['#ffffff', '#ffe7a0', '#ffb000'], ballGlow: '#ffd060', ballTrail: 40,
      brick: (h) => ({ h: 32 + (h / 360) * 22, s: 88 }),
      css: { cyan: '#ffb000', magenta: '#ff7000', purple: '#c98a00' }, scan: true, tint: 'rgba(40, 24, 0, 0.10)'
    },
    matrix: {
      name: 'MATRIX', nebula: '0, 200, 60', stars: ['#b6ffb6', '#39ff14'],
      grid: 'rgba(57, 255, 20, 0.08)', accent: 130, accentColor: '#39ff14',
      paddle: ['#d6ffd6', '#39ff14', '#0a7a0a'], paddleGlow: '#39ff14', paddleEnd: '#aaffaa',
      ball: ['#ffffff', '#aaffaa', '#39ff14'], ballGlow: '#39ff14', ballTrail: 130,
      brick: (h) => ({ h: 110 + (h / 360) * 40, s: 100 }),
      css: { cyan: '#39ff14', magenta: '#aaffaa', purple: '#1fbf0a' }, scan: true, tint: 'rgba(0, 40, 0, 0.12)'
    }
  };
  const THEME_KEY = 'neonBreakoutTheme';
  let themeKey = 'neon';
  try { const s = localStorage.getItem(THEME_KEY); if (s && THEMES[s]) themeKey = s; } catch {}
  let T = THEMES[themeKey];

  function applyTheme(key) {
    if (!THEMES[key]) return;
    themeKey = key; T = THEMES[key];
    try { localStorage.setItem(THEME_KEY, key); } catch {}
    const root = document.documentElement.style;
    root.setProperty('--neon-cyan', T.css.cyan);
    root.setProperty('--neon-magenta', T.css.magenta);
    root.setProperty('--neon-purple', T.css.purple);
    document.querySelectorAll('#theme-row .theme-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.theme === key));
  }

  // ============================================================
  //  Tryby gry + wyzwania + modyfikatory
  // ============================================================
  const MODES = {
    classic:    { label: 'Klasyczny', desc: '25 poziomów, 3 życia', lives: 3, gravity: 0, time: 0, endless: false },
    endless:    { label: 'Niekończący', desc: 'Bez końca, rosnąca trudność', lives: 3, gravity: 0, time: 0, endless: true },
    timeattack: { label: 'Na czas', desc: '90 s — maksimum punktów', lives: 99, gravity: 0, time: 90, endless: true, noLifeLoss: true },
    onelife:    { label: 'Jedno życie', desc: 'Jeden błąd i koniec', lives: 1, gravity: 0, time: 0, endless: false },
    gravity:    { label: 'Grawitacja', desc: 'Piłka wygina tor w dół', lives: 3, gravity: 0.14, time: 0, endless: false },
  };
  let selectedMode = 'classic';
  try { const m = localStorage.getItem('neonBreakoutMode'); if (m && MODES[m]) selectedMode = m; } catch {}
  let mode = 'classic', endless = false, noLifeLoss = false, timeLeft = 0;
  let mods = { fast: 0, tiny: 0, gravity: 0, tough: 0, chaos: 0, big: 0 };
  let challengeMods = null, challengeKey = null;
  let customCells = null, startCustom = false; // edytor planszy
  let gravityStrength = 0.14; // regulowana siła grawitacji (tryb/wyzwanie)
  try { const g = parseFloat(localStorage.getItem('neonBreakoutGravity')); if (g >= 0.04 && g <= 0.32) gravityStrength = g; } catch {}

  // seedowany RNG (mulberry32) dla wyzwania dnia
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function dateSeed(d) { return (d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()) | 0; }
  const MOD_POOL = [
    { k: 'fast', icon: '»»', name: 'Szybka piłka' },
    { k: 'tiny', icon: '><', name: 'Mała paletka' },
    { k: 'gravity', icon: '⬇', name: 'Grawitacja' },
    { k: 'tough', icon: '🧱', name: 'Twardsze cegły' },
    { k: 'chaos', icon: '🎲', name: 'Chaos bonusów' },
    { k: 'big', icon: '⬤', name: 'Wielka piłka' },
  ];
  function buildDailyMods(seed) {
    const r = mulberry32(seed);
    const pool = MOD_POOL.slice();
    const picked = {};
    const n = 2 + Math.floor(r() * 2); // 2-3 modyfikatory
    for (let i = 0; i < n && pool.length; i++) {
      const idx = Math.floor(r() * pool.length);
      picked[pool.splice(idx, 1)[0].k] = 1;
    }
    return picked;
  }

  // ============================================================
  //  Encje
  // ============================================================
  const paddle = { w: 130, h: 16, x: W / 2 - 65, y: H - 56, targetX: W / 2, vx: 0, glow: 0, squash: 0 };

  let balls = [];
  function newBall(x, y, vx, vy) { return { x, y, vx, vy, r: 9, trail: [], stuck: false, stickDX: 0 }; }

  let bricks = [];
  let particles = [];
  let shards = []; // odłamki rozbitych cegieł
  let powerups = [];
  let rockets = [];
  let floats = [];
  let boss = null;
  let bossShots = [];
  let shake = 0, flash = 0, flashHue = 320;
  let hitStop = 0, zoom = 1, bgEnergy = 0, gravity = 0; // juice + dynamiczne tło + grawitacja
  const isBossLevel = (lvl) => lvl % 5 === 0;
  function shockwave(x, y, strength) { post.wave(x / W, y / H, strength * motion()); }
  function punch(z, hs) { zoom = Math.max(zoom, z); hitStop = Math.max(hitStop, hs); }
  let onBossDamaged = null, onBossDefeated = null; // hooki dla osiągnięć

  // ---------- Aktywne efekty (czas w klatkach 60 fps) ----------
  const FX = {
    wide: 0, slow: 0, sticky: 0, rockets: 0, fireball: 0, big: 0, magnet: 0, shield: 0, double: 0, // pozytywne
    shrink: 0, speedup: 0, reverse: 0 // negatywne
  };
  function grant(k, frames) { FX[k] = Math.max(FX[k], frames); }
  let rocketCd = 0;

  // ---------- Stan gry ----------
  const State = { MENU: 0, READY: 1, PLAYING: 2, PAUSED: 3, LEVELCLEAR: 4, GAMEOVER: 5, WIN: 6 };
  let state = State.MENU;
  let score = 0, lives = 3, level = 1, combo = 0, comboTimer = 0;
  let levelClearTimer = 0, awaitingName = false, lostThisLevel = false;

  const BASE_SPEED = 6.2;
  const MAX_LEVEL = 25;

  function speedTarget() {
    let s = BASE_SPEED + (level - 1) * 0.3;
    if (FX.slow > 0) s *= 0.66;
    if (FX.speedup > 0) s *= 1.5;
    if (mods.fast) s *= 1.3;
    return s;
  }
  function paddleTargetW() {
    let w = 130;
    if (FX.wide > 0) w *= 1.6;
    if (FX.shrink > 0) w *= 0.58;
    if (mods.tiny) w *= 0.62;
    return w;
  }
  function ballRadius() { return (FX.big > 0 || mods.big) ? 15 : 9; }

  // ============================================================
  //  Poziomy (proceduralne wzory)
  // ============================================================
  const COLS = 13, ROWS = 8, brickW = 56, brickH = 24, gapX = 6, gapY = 8, fieldTop = 84;
  const fieldLeft = (W - (COLS * (brickW + gapX) - gapX)) / 2;

  const patterns = [
    (c, r) => (r >= 1 && r <= 5 && c >= r && c <= COLS - 1 - r) ? (6 - r) : 0,
    (c, r) => (r % 2 === 0 && r < 6) ? (r < 2 ? 3 : 2) : (r < 6 ? 1 : 0),
    (c, r) => { const cc = COLS / 2 - 0.5, d = Math.abs(c - cc) + Math.abs(r - 3) * 1.4; return d < 5 ? (d < 2 ? 4 : d < 3.5 ? 2 : 1) : 0; },
    (c, r) => r < 6 ? ((c + r) % 2 === 0 ? 3 : 1) : 0,
    (c, r) => { if (r > 6) return 0; const w = Math.sin(c * 0.6 + r * 0.4); return w > -0.2 ? (r < 2 ? 4 : 2) : (r < 4 ? 1 : 0); }
  ];

  // Losuje typ cegły specjalnej — szanse rosną z poziomem
  function rollBrickType() {
    const roll = Math.random();
    if (roll < 0.05) return 'multiplier';                 // złota — gwarantowany bonus
    if (level >= 2 && roll < 0.13) return 'explosive';    // wybuchowa
    if (level >= 3 && roll < 0.20) return 'steel';        // stalowa (nierozbijalna)
    if (level >= 4 && roll < 0.27) return 'moving';       // ruchoma
    if (level >= 5 && roll < 0.33) return 'regen';        // regenerująca
    return 'normal';
  }

  // ---- Plansze "artystyczne" (napis z cegieł) ----
  const FONT5 = {
    L: ['X..', 'X..', 'X..', 'X..', 'XXX'],
    O: ['XXX', 'X.X', 'X.X', 'X.X', 'XXX'],
    E: ['XXX', 'X..', 'XXX', 'X..', 'XXX'],
    K: ['X.X', 'XX.', 'X..', 'XX.', 'X.X']
  };
  function wordBitmap(word) {
    const rows = ['', '', '', '', ''];
    word.split('').forEach((ch, i) => {
      const g = FONT5[ch];
      for (let r = 0; r < 5; r++) rows[r] += (i ? '.' : '') + g[r];
    });
    return rows;
  }
  // które poziomy są artystyczne i jaki mają napis
  function artWordFor(lvl) {
    return (lvl % 5 === 3) ? 'LOLEK' : null; // poziomy 3, 8, 13, 18, 23
  }

  function buildArtLevel(word) {
    bricks = [];
    const rows = wordBitmap(word);
    const cols = rows[0].length, rws = rows.length;
    const cw = 40, ch = 26, gx = 5, gy = 7;
    const cellW = cw + gx, cellH = ch + gy;
    const left = (W - (cols * cellW - gx)) / 2;
    const top = fieldTop + 36;
    for (let r = 0; r < rws; r++) {
      for (let c = 0; c < cols; c++) {
        if (rows[r][c] !== 'X') continue;
        const x = left + c * cellW, y = top + r * cellH;
        bricks.push({
          x, y, w: cw, h: ch, hp: 2, maxHp: 2,
          hue: ((c / cols) * 300 + 180) % 360, alive: true, hit: 0,
          type: 'normal', vx: 0, originX: x, range: 0, regen: 0, heal: 0, pulse: rand(0, TAU)
        });
      }
    }
  }

  function makeBrickFromCode(c, r, code) {
    if (!code || code === '.') return null;
    const x = fieldLeft + c * (brickW + gapX), y = fieldTop + r * (brickH + gapY);
    const br = { x, y, w: brickW, h: brickH, hp: 1, maxHp: 1, hue: ((r / ROWS) * 280 + 180) % 360, alive: true, hit: 0, type: 'normal', vx: 0, originX: x, range: 0, regen: 0, heal: 0, pulse: rand(0, TAU) };
    if (code === '2') { br.hp = br.maxHp = 2; }
    else if (code === '3') { br.hp = br.maxHp = 3; }
    else if (code === 'S') { br.type = 'steel'; }
    else if (code === 'X') { br.type = 'explosive'; }
    else if (code === 'M') { br.type = 'moving'; br.vx = (Math.random() < 0.5 ? -1 : 1) * 1.2; br.range = brickW + gapX; }
    else if (code === 'R') { br.type = 'regen'; br.hp = br.maxHp = 2; }
    else if (code === 'G') { br.type = 'multiplier'; }
    return br;
  }
  function buildCustomLevel() {
    bricks = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const br = makeBrickFromCode(c, r, customCells[r * COLS + c]);
        if (br) bricks.push(br);
      }
  }

  function buildLevel() {
    boss = null; bossShots = [];
    if (mode === 'custom' && customCells) { Audio.autoTrack(0); buildCustomLevel(); return; }
    Audio.autoTrack(isBossLevel(level) ? 2 : (level - 1) % 3);
    if (isBossLevel(level)) { buildBossLevel(); return; }
    const word = artWordFor(level);
    if (word) { buildArtLevel(word); return; }
    bricks = [];
    const pat = patterns[(level - 1) % patterns.length];
    const extra = Math.floor((level - 1) / patterns.length);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let hp = pat(c, r);
        if (hp <= 0) continue;
        hp += extra; if (mods.tough) hp += 1;
        const x = fieldLeft + c * (brickW + gapX);
        const y = fieldTop + r * (brickH + gapY);
        const type = rollBrickType();
        const br = {
          x, y, w: brickW, h: brickH, hp, maxHp: hp,
          hue: ((r / ROWS) * 280 + 180) % 360, alive: true, hit: 0,
          type, vx: 0, originX: x, range: 0, regen: 0, heal: 0, pulse: rand(0, TAU)
        };
        if (type === 'explosive' || type === 'multiplier' || type === 'steel') { br.hp = 1; br.maxHp = 1; }
        else if (type === 'regen') { br.hp = br.maxHp = Math.max(2, hp); }
        else if (type === 'moving') {
          br.vx = (Math.random() < 0.5 ? -1 : 1) * (0.8 + level * 0.06);
          br.range = brickW + gapX; // patrol ±1 komórka
        }
        bricks.push(br);
      }
    }
  }

  // ============================================================
  //  Definicje power-upów
  // ============================================================
  // POZYTYWNE (warto łapać)
  const GOOD = [
    { id: 'multi',   label: '×3',  hue: 300, fn: applyMulti },
    { id: 'wide',    label: '↔',   hue: 190, fn: () => grant('wide', 780) },
    { id: 'slow',    label: '⏳',  hue: 150, fn: () => grant('slow', 600) },
    { id: 'sticky',  label: '⊕',   hue: 95,  fn: () => grant('sticky', 660) },
    { id: 'rockets', label: '🚀',  hue: 205, fn: () => grant('rockets', 600) },
    { id: 'fireball',label: '🔥',  hue: 25,  fn: () => grant('fireball', 480) },
    { id: 'big',     label: '⬤',   hue: 270, fn: () => grant('big', 600) },
    { id: 'shield',  label: '🛡',  hue: 180, fn: () => grant('shield', 900) },
    { id: 'magnet',  label: '🧲',  hue: 330, fn: () => grant('magnet', 780) },
    { id: 'double',  label: '2×',  hue: 55,  fn: () => grant('double', 660) },
    { id: 'life',    label: '♥',   hue: 340, fn: () => { lives++; updateHUD(); } },
    { id: 'score',   label: '★',   hue: 50,  fn: () => addScore(500) },
  ];
  // NEGATYWNE (uciekaj!)
  const BAD = [
    { id: 'bomb',    label: '💣',  fn: bombHit },
    { id: 'negate',  label: '✖',   fn: negateAll },
    { id: 'shrink',  label: '><',  fn: () => grant('shrink', 540) },
    { id: 'speedup', label: '»»',  fn: () => grant('speedup', 480) },
    { id: 'reverse', label: '⇄',   fn: () => grant('reverse', 420) },
  ];

  function applyMulti() {
    const src = balls.find(b => !b.stuck) || balls[0];
    if (!src) return;
    const speed = Math.hypot(src.vx, src.vy) || speedTarget();
    for (let i = 0; i < 2; i++) {
      const dir = Math.atan2(src.vy || -1, src.vx || 0) + rand(-0.6, 0.6);
      balls.push(newBall(src.x, src.y, Math.cos(dir) * speed, Math.sin(dir) * speed));
    }
  }
  function negateAll() {
    ['wide', 'slow', 'sticky', 'rockets', 'fireball', 'big', 'magnet', 'shield', 'double'].forEach(k => FX[k] = 0);
    flash = 0.6; flashHue = 280; shake = 12;
    floatText(paddle.x + paddle.w / 2, paddle.y - 30, 'NEGACJA!', 280);
  }
  function bombHit() {
    flash = 0.85; flashHue = 15; shake = 28; punch(1.06, 4);
    shockwave(paddle.x + paddle.w / 2, paddle.y, 1.2);
    Audio.explode();
    for (let k = 0; k < 36; k++) burst(rand(paddle.x, paddle.x + paddle.w), paddle.y, rand(10, 40), 6, 1.6);
    lives--; updateHUD();
    if (lives <= 0) gameOver();
  }

  function spawnPowerup(x, y) {
    const spawnChance = 0.20 + combo * 0.008 + (mods.chaos ? 0.18 : 0);
    if (Math.random() > spawnChance) return;
    const badChance = Math.min(0.14 + level * 0.012 + (mods.chaos ? 0.10 : 0), 0.40);
    const bad = Math.random() < badChance;
    const def = bad ? BAD[(Math.random() * BAD.length) | 0] : GOOD[(Math.random() * GOOD.length) | 0];
    powerups.push({ x, y, vy: bad ? 3.0 : 2.4, r: 16, def, good: !bad, spin: rand(0, TAU), pulse: 0 });
  }

  // gwarantowany dobry bonus (z cegły mnożnikowej)
  function spawnGood(x, y) {
    const def = GOOD[(Math.random() * GOOD.length) | 0];
    powerups.push({ x, y, vy: 2.4, r: 16, def, good: true, spin: rand(0, TAU), pulse: 0 });
  }

  // ============================================================
  //  Cząsteczki / floating text
  // ============================================================
  const MAX_PARTICLES = 600, MAX_SHARDS = 200;
  let nextSlot = 0;
  function addParticle(p) {
    if (particles.length < MAX_PARTICLES) particles.push(p);
    else particles[nextSlot = (nextSlot + 1) % MAX_PARTICLES] = p; // pełno: nowa zastępuje którąś z obecnych
  }
  // cegła pęka na siatkę 4×2 z poprzesuwanymi wierzchołkami
  function shatter(br, color) {
    const nx = 4, ny = 2, cx = br.x + br.w / 2, cy = br.y + br.h / 2, grid = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) grid.push({
      x: br.x + (br.w * i) / nx + (i % nx ? rand(-5, 5) : 0),
      y: br.y + (br.h * j) / ny + (j % ny ? rand(-4, 4) : 0)
    });
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (shards.length >= MAX_SHARDS) return;
      const k = j * (nx + 1) + i, quad = [grid[k], grid[k + 1], grid[k + nx + 2], grid[k + nx + 1]];
      const x = (quad[0].x + quad[2].x) / 2, y = (quad[0].y + quad[2].y) / 2;
      shards.push({
        x, y, pts: quad.map(q => [q.x - x, q.y - y]), color,
        vx: (x - cx) * 0.09 + rand(-0.8, 0.8), vy: (y - cy) * 0.12 + rand(-2.4, 0.2),
        rot: 0, vr: rand(-0.16, 0.16), life: 1, decay: rand(0.014, 0.026)
      });
    }
  }
  function burst(x, y, hue, n = 14, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(1, 6) * power;
      addParticle({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, life: 1, decay: rand(0.012, 0.03), r: rand(1.5, 4), hue: hue + rand(-25, 25) });
    }
  }
  function floatText(x, y, text, hue) { floats.push({ x, y, text, hue, life: 1, vy: -0.8 }); }

  // ============================================================
  //  HUD
  // ============================================================
  function updateHUD() {
    $score.textContent = score.toLocaleString('pl-PL');
    $level.textContent = level;
    $lives.textContent = lives > 0 ? '♥'.repeat(Math.min(lives, 6)) : '–';
  }
  function addScore(n) {
    const mult = (1 + combo * 0.08) * (FX.double > 0 ? 2 : 1);
    score += Math.round(n * mult);
    updateHUD();
  }
  function showCombo() {
    if (combo > stats.maxCombo) { stats.maxCombo = combo; bumpStats(); }
    if (combo < 2) return;
    $comboText.textContent = 'x' + combo;
    $combo.classList.remove('show'); void $combo.offsetWidth; $combo.classList.add('show');
    clearTimeout(showCombo._t);
    showCombo._t = setTimeout(() => $combo.classList.remove('show'), 800);
  }

  // ============================================================
  //  Sterowanie
  // ============================================================
  const keys = { left: false, right: false };
  let usingMouse = false, lastPointerX = W / 2;

  function applyPointer(worldX) {
    lastPointerX = worldX;
    const x = FX.reverse > 0 ? (W - worldX) : worldX;
    paddle.targetX = clamp(x, paddle.w / 2, W - paddle.w / 2);
  }

  window.addEventListener('keydown', (e) => {
    if (e.target === $nameInput) return; // nie przechwytuj klawiszy podczas wpisywania nicku
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.left = true; usingMouse = false; }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.right = true; usingMouse = false; }
    if (e.code === 'Space') { e.preventDefault(); onAction(); }
    if (e.code === 'KeyP' || e.code === 'Escape') { e.preventDefault(); if (state === State.PLAYING || state === State.PAUSED) togglePause(); }
    if (e.code === 'Enter' && !awaitingName && (state === State.MENU || state === State.GAMEOVER || state === State.WIN)) startGame();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  });

  function pointerToWorld(clientX) {
    const rect = canvas.getBoundingClientRect();
    return (clientX - rect.left) / rect.width * W;
  }
  canvas.addEventListener('mousemove', (e) => { usingMouse = true; applyPointer(pointerToWorld(e.clientX)); });
  canvas.addEventListener('mousedown', () => onAction());
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); if (e.touches[0]) { usingMouse = true; applyPointer(pointerToWorld(e.touches[0].clientX)); } }, { passive: false });
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); onAction(); }, { passive: false });

  bindTouch('touch-left', () => keys.left = true, () => keys.left = false);
  bindTouch('touch-right', () => keys.right = true, () => keys.right = false);
  bindTouch('touch-launch', () => onAction());
  function bindTouch(id, on, off) {
    const el = document.getElementById(id); if (!el) return;
    el.addEventListener('touchstart', (e) => { e.preventDefault(); usingMouse = false; on(); }, { passive: false });
    el.addEventListener('touchend', (e) => { e.preventDefault(); off && off(); }, { passive: false });
    el.addEventListener('mousedown', (e) => { e.preventDefault(); on(); });
    el.addEventListener('mouseup', () => off && off());
  }

  // Akcja kontekstowa: wystrzel piłkę / odklej / pauza
  function onAction() {
    if (state === State.READY) { releaseStuck(); state = State.PLAYING; Audio.launch(); return; }
    if (state === State.PLAYING) {
      if (balls.some(b => b.stuck)) { releaseStuck(); Audio.launch(); return; }
      togglePause();
    } else if (state === State.PAUSED) { togglePause(); }
  }

  $startBtn.addEventListener('click', () => {
    if (state === State.PAUSED) togglePause();
    else if (state === State.MENU || state === State.GAMEOVER || state === State.WIN) startGame();
  });
  $muteBtn.addEventListener('click', () => {
    const m = Audio.toggleMute();
    $muteBtn.textContent = m ? '🔇 WYCISZONE' : '🔊 DŹWIĘK';
    $muteBtn.classList.toggle('off', m);
  });
  $musicBtn.addEventListener('click', () => {
    const on = Audio.toggleMusic();
    $musicBtn.textContent = on ? '🎵 MUZYKA' : '🎵 MUZYKA (off)';
    $musicBtn.classList.toggle('off', !on);
  });
  const $trackBtn = document.getElementById('track-btn');
  $trackBtn.addEventListener('click', () => {
    const name = Audio.cycleTrack(); // włącza muzykę jeśli wyłączona
    $trackBtn.textContent = '🎶 ' + name;
    $musicBtn.textContent = '🎵 MUZYKA'; $musicBtn.classList.remove('off');
  });
  document.querySelectorAll('#theme-row .theme-btn').forEach(btn => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
  });
  // suwaki głośności
  const $volMaster = document.getElementById('vol-master');
  const $volMusic = document.getElementById('vol-music');
  const $volSfx = document.getElementById('vol-sfx');
  $volMaster.value = Math.round(Audio.vol.master * 100);
  $volMusic.value = Math.round(Audio.vol.music * 100);
  $volSfx.value = Math.round(Audio.vol.sfx * 100);
  $volMaster.addEventListener('input', () => Audio.setMaster($volMaster.value / 100));
  $volMusic.addEventListener('input', () => Audio.setMusicVol($volMusic.value / 100));
  $volSfx.addEventListener('input', () => { Audio.setSfxVol($volSfx.value / 100); });
  $volSfx.addEventListener('change', () => Audio.power());

  // suwak siły grawitacji
  const $gravRow = document.getElementById('gravity-row');
  const $gravSlider = document.getElementById('grav-slider');
  const $gravVal = document.getElementById('grav-val');
  function syncGravLabel() { $gravSlider.value = Math.round(gravityStrength * 100); $gravVal.textContent = gravityStrength.toFixed(2); }
  syncGravLabel();
  $gravSlider.addEventListener('input', () => {
    gravityStrength = clamp($gravSlider.value / 100, 0.04, 0.32);
    $gravVal.textContent = gravityStrength.toFixed(2);
    try { localStorage.setItem('neonBreakoutGravity', gravityStrength); } catch {}
    if (mode === 'gravity' || mods.gravity) gravity = gravityStrength; // na żywo
  });
  // pokazuj suwak gdy istotny: w menu dla trybu Grawitacja, w pauzie gdy grawitacja aktywna
  function refreshGravityRow(forceActive) {
    $gravRow.classList.toggle('show', forceActive || selectedMode === 'gravity');
  }

  // wybór trybu gry
  function setMode(m) {
    if (!MODES[m]) return;
    selectedMode = m; challengeMods = null; challengeKey = null;
    try { localStorage.setItem('neonBreakoutMode', m); } catch {}
    document.querySelectorAll('#mode-row .mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
    refreshGravityRow(false);
  }
  document.querySelectorAll('#mode-row .mode-btn').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  setMode(selectedMode);

  // wyzwanie dnia
  const $challengeInfo = document.getElementById('challenge-info');
  function refreshChallengeInfo() {
    const m = buildDailyMods(dateSeed(new Date()));
    const names = MOD_POOL.filter(p => m[p.k]).map(p => p.icon + ' ' + p.name).join(' · ');
    let best = '';
    try { const d = JSON.parse(localStorage.getItem('neonBreakoutDaily') || '{}'); const k = 'd' + dateSeed(new Date()); if (d[k]) best = ' · rekord ' + d[k].toLocaleString('pl-PL'); } catch {}
    $challengeInfo.textContent = 'Dziś: ' + names + best;
  }
  refreshChallengeInfo();
  document.getElementById('challenge-btn').addEventListener('click', () => {
    const seed = dateSeed(new Date());
    challengeKey = 'd' + seed;
    challengeMods = buildDailyMods(seed);
    startGame();
  });

  // ============================================================
  //  Edytor planszy
  // ============================================================
  const EBRUSHES = [
    { code: '.', name: 'Pusto', col: 'transparent', label: '' },
    { code: '1', name: 'HP1', col: '#00d6ff', label: '' },
    { code: '2', name: 'HP2', col: '#5aa0ff', label: '2' },
    { code: '3', name: 'HP3', col: '#9d7bff', label: '3' },
    { code: 'S', name: 'Stal', col: '#9aa6b4', label: 'S' },
    { code: 'X', name: 'Bomba', col: '#ff7a1f', label: '💥' },
    { code: 'M', name: 'Ruch', col: '#ff5db0', label: '↔' },
    { code: 'R', name: 'Regen', col: '#39d65a', label: '♻' },
    { code: 'G', name: 'Złota', col: '#ffd23a', label: '★' },
  ];
  const codeMeta = (c) => EBRUSHES.find(b => b.code === c) || EBRUSHES[0];
  let edBrush = '1', edPainting = false;
  let edCells = new Array(COLS * ROWS).fill('.');
  const $edGrid = document.getElementById('ed-grid');
  const $edPalette = document.getElementById('ed-palette');
  const $edCode = document.getElementById('ed-code');
  const $editor = document.getElementById('editor');
  const edCellEls = [];

  EBRUSHES.forEach(b => {
    const el = document.createElement('button');
    el.className = 'ed-brush' + (b.code === edBrush ? ' active' : '');
    el.dataset.code = b.code;
    el.innerHTML = `<span class="sw" style="background:${b.col === 'transparent' ? 'rgba(255,255,255,0.1)' : b.col}"></span>${b.name}`;
    el.addEventListener('click', () => {
      edBrush = b.code;
      document.querySelectorAll('#ed-palette .ed-brush').forEach(x => x.classList.toggle('active', x.dataset.code === edBrush));
    });
    $edPalette.appendChild(el);
  });

  function styleCell(i) {
    const m = codeMeta(edCells[i]);
    const el = edCellEls[i];
    el.style.background = m.col === 'transparent' ? 'rgba(255,255,255,0.04)' : m.col;
    el.textContent = m.label;
  }
  for (let i = 0; i < COLS * ROWS; i++) {
    const el = document.createElement('div');
    el.className = 'ed-cell'; el.dataset.i = i;
    edCellEls.push(el); $edGrid.appendChild(el);
    styleCell(i);
  }
  function paintAt(i) { if (i >= 0 && i < edCells.length && edCells[i] !== edBrush) { edCells[i] = edBrush; styleCell(i); } }
  $edGrid.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('.ed-cell'); if (!t) return;
    e.preventDefault(); edPainting = true; paintAt(+t.dataset.i);
  });
  $edGrid.addEventListener('pointermove', (e) => {
    if (!edPainting) return;
    const t = document.elementFromPoint(e.clientX, e.clientY);
    if (t && t.classList.contains('ed-cell')) paintAt(+t.dataset.i);
  });
  window.addEventListener('pointerup', () => edPainting = false);

  function edEncode() { try { return btoa(edCells.join('')); } catch { return ''; } }
  function edDecode(str) {
    try {
      const s = atob(str.trim());
      if (s.length !== COLS * ROWS || !/^[.123SXMRG]+$/.test(s)) return false;
      edCells = s.split(''); for (let i = 0; i < edCells.length; i++) styleCell(i); return true;
    } catch { return false; }
  }

  document.getElementById('editor-btn').addEventListener('click', () => { $editor.classList.remove('hidden'); });
  document.getElementById('ed-close').addEventListener('click', () => { $editor.classList.add('hidden'); });
  document.getElementById('ed-clear').addEventListener('click', () => { edCells.fill('.'); for (let i = 0; i < edCells.length; i++) styleCell(i); });
  document.getElementById('ed-export').addEventListener('click', () => {
    const code = edEncode(); $edCode.value = code;
    try { navigator.clipboard.writeText(code); } catch {}
    $edCode.select();
  });
  document.getElementById('ed-import').addEventListener('click', () => {
    if (edDecode($edCode.value)) Audio.power(); else { $edCode.value = ''; $edCode.placeholder = 'błędny kod!'; }
  });
  document.getElementById('ed-play').addEventListener('click', () => {
    if (edCells.every(c => c === '.')) { $edCode.placeholder = 'narysuj coś najpierw!'; return; }
    customCells = edCells.slice(); startCustom = true;
    $editor.classList.add('hidden');
    startGame();
  });

  // podziel się wynikiem (Web Share API + fallback do schowka)
  const $shareBtn = document.getElementById('share-btn');

  // rysuje kartę wyniku (obrazek) do udostępnienia
  function makeShareCanvas() {
    const cw = 1000, ch = 560;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const x = cv.getContext('2d');
    const g = x.createLinearGradient(0, 0, cw, ch);
    g.addColorStop(0, '#160a33'); g.addColorStop(0.55, '#0a0420'); g.addColorStop(1, '#05010f');
    x.fillStyle = g; x.fillRect(0, 0, cw, ch);
    // ramka neon
    x.strokeStyle = T.css.cyan; x.lineWidth = 4; x.shadowColor = T.css.cyan; x.shadowBlur = 30;
    x.strokeRect(24, 24, cw - 48, ch - 48); x.shadowBlur = 0;
    x.textAlign = 'center';
    // tytuł
    x.font = '900 64px Orbitron, sans-serif'; x.fillStyle = '#fff';
    x.shadowColor = T.css.magenta; x.shadowBlur = 24; x.fillText('NEON BREAKOUT', cw / 2, 120); x.shadowBlur = 0;
    // wynik
    x.font = '900 150px Orbitron, sans-serif'; x.fillStyle = T.css.cyan;
    x.shadowColor = T.css.cyan; x.shadowBlur = 36; x.fillText(score.toLocaleString('pl-PL'), cw / 2, 300); x.shadowBlur = 0;
    x.font = '700 30px Rajdhani, sans-serif'; x.fillStyle = '#b9c7ff';
    x.fillText('PUNKTÓW', cw / 2, 345);
    // szczegóły
    const modeNote = mode === 'challenge' ? 'wyzwanie dnia' : (MODES[mode] ? MODES[mode].label : '');
    x.font = '700 34px Rajdhani, sans-serif'; x.fillStyle = '#fff';
    x.fillText(`poziom ${level}  ·  ${modeNote}`, cw / 2, 410);
    // zachęta
    x.font = '700 30px Rajdhani, sans-serif'; x.fillStyle = '#ffd86b';
    x.fillText('🎮 Pobijesz mój wynik?', cw / 2, 470);
    x.font = '600 26px Rajdhani, sans-serif'; x.fillStyle = T.css.cyan;
    x.fillText('lolekst1.github.io/Best-Brakeout', cw / 2, 512);
    return cv;
  }
  function canvasToBlob(cv) { return new Promise(res => { try { cv.toBlob(b => res(b), 'image/png'); } catch { res(null); } }); }

  $shareBtn.addEventListener('click', async () => {
    const url = location.href.split('#')[0];
    const msg = `Zdobyłem ${score.toLocaleString('pl-PL')} pkt (poziom ${level}) w NEON BREAKOUT! 🎮 Pobijesz mój wynik? Zagraj: ${url}`;
    const reset = () => setTimeout(() => $shareBtn.textContent = '📣 PODZIEL SIĘ WYNIKIEM', 1800);
    let blob = null;
    try { blob = await canvasToBlob(makeShareCanvas()); } catch {}
    const file = blob ? new File([blob], 'neon-breakout.png', { type: 'image/png' }) : null;
    try {
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: 'NEON BREAKOUT', text: msg, files: [file] });
      } else if (navigator.share) {
        await navigator.share({ title: 'NEON BREAKOUT', text: msg, url });
      } else {
        try { await navigator.clipboard.writeText(msg); } catch {}
        if (blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'neon-breakout-wynik.png'; a.click(); URL.revokeObjectURL(a.href); }
        $shareBtn.textContent = '✓ SKOPIOWANO + OBRAZEK'; reset();
      }
    } catch { /* anulowano */ }
  });

  // ============================================================
  //  Tabela najlepszych wyników (localStorage)
  // ============================================================
  const HS_KEY = 'neonBreakoutScores';
  function loadScores() { try { return JSON.parse(localStorage.getItem(HS_KEY)) || []; } catch { return []; } }
  function saveScores(a) { try { localStorage.setItem(HS_KEY, JSON.stringify(a)); } catch {} }
  function qualifies(s) { const a = loadScores(); return s > 0 && (a.length < 10 || s > a[a.length - 1].score); }
  function addScoreEntry(name, s, lvl) {
    const a = loadScores();
    a.push({ name, score: s, level: lvl });
    a.sort((x, y) => y.score - x.score);
    a.splice(10);
    saveScores(a);
    return a;
  }
  let lastMeIdx = -1;
  function renderScoreboard(meIdx = -1) {
    lastMeIdx = meIdx;
    const a = loadScores();
    $scoreList.innerHTML = '';
    if (a.length === 0) {
      $scoreList.innerHTML = '<li class="empty"><span class="nm">— brak wyników —</span></li>';
    } else {
      a.forEach((e, i) => {
        const li = document.createElement('li');
        if (i === meIdx) li.className = 'me';
        li.innerHTML = `<span class="nm">${escapeHtml(e.name)}</span><span class="sc">${e.score.toLocaleString('pl-PL')}</span>`;
        $scoreList.appendChild(li);
      });
    }
  }
  function escapeHtml(s) { return String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])); }

  // ============================================================
  //  Osiągnięcia i statystyki (localStorage)
  // ============================================================
  const ACHIEVEMENTS = [
    { id: 'first', icon: '🧱', name: 'Pierwsze starcie', desc: 'Rozbij 100 cegieł', test: s => s.bricks >= 100 },
    { id: 'breaker', icon: '🏗️', name: 'Burzyciel', desc: 'Rozbij 1000 cegieł', test: s => s.bricks >= 1000 },
    { id: 'collector', icon: '🎁', name: 'Zbieracz', desc: 'Złap 100 power-upów', test: s => s.powerups >= 100 },
    { id: 'sapper', icon: '💣', name: 'Saper', desc: 'Odpal 50 wybuchowych cegieł', test: s => s.explosives >= 50 },
    { id: 'gold', icon: '⭐', name: 'Złotko', desc: 'Rozbij 25 mnożnikowych cegieł', test: s => s.multipliers >= 25 },
    { id: 'combo10', icon: '🔥', name: 'Kombinator', desc: 'Osiągnij combo ×10', test: s => s.maxCombo >= 10 },
    { id: 'combo20', icon: '⚡', name: 'Mistrz combo', desc: 'Osiągnij combo ×20', test: s => s.maxCombo >= 20 },
    { id: 'flawless', icon: '🛡️', name: 'Bez skazy', desc: 'Ukończ poziom bez utraty życia', test: s => s.flawless },
    { id: 'boss1', icon: '👹', name: 'Pogromca', desc: 'Pokonaj pierwszego bossa', test: s => s.bosses >= 1 },
    { id: 'survivor', icon: '🚀', name: 'Wytrwały', desc: 'Dojdź do poziomu 10', test: s => s.maxLevel >= 10 },
    { id: 'highroller', icon: '💎', name: 'Wysokie loty', desc: 'Zdobądź 50 000 pkt w jednej grze', test: s => s.bestScore >= 50000 },
    { id: 'champion', icon: '👑', name: 'Legenda neonu', desc: 'Ukończ całą grę (poziom 25)', test: s => s.won },
  ];
  const STATS_KEY = 'neonBreakoutStats', ACH_KEY = 'neonBreakoutAch';
  const defaultStats = () => ({ bricks: 0, powerups: 0, explosives: 0, multipliers: 0, bosses: 0, maxLevel: 1, maxCombo: 0, bestScore: 0, games: 0, flawless: false, won: false });
  let stats = defaultStats();
  try { stats = Object.assign(defaultStats(), JSON.parse(localStorage.getItem(STATS_KEY)) || {}); } catch {}
  let unlocked = new Set();
  try { unlocked = new Set(JSON.parse(localStorage.getItem(ACH_KEY)) || []); } catch {}
  function saveStats() { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch {} }
  function saveUnlocked() { try { localStorage.setItem(ACH_KEY, JSON.stringify([...unlocked])); } catch {} }
  let statsDirty = false;
  function bumpStats() { statsDirty = true; checkAchievements(); } // zapis throttlowany niżej
  setInterval(() => { if (statsDirty) { saveStats(); statsDirty = false; } }, 1500);
  window.addEventListener('beforeunload', () => { if (statsDirty) saveStats(); });
  function checkAchievements() {
    for (const a of ACHIEVEMENTS) {
      if (!unlocked.has(a.id) && a.test(stats)) {
        unlocked.add(a.id); saveUnlocked(); toastAchievement(a);
      }
    }
  }

  const $achList = document.getElementById('ach-list');
  const $achStats = document.getElementById('ach-stats');
  const $achievements = document.getElementById('achievements');
  const $panelTabs = document.getElementById('panel-tabs');
  const $toast = document.getElementById('ach-toast');

  function renderAchievements() {
    const got = ACHIEVEMENTS.filter(a => unlocked.has(a.id)).length;
    $achStats.innerHTML =
      `<span>🏅 ${got}/${ACHIEVEMENTS.length}</span>` +
      `<span>🧱 ${stats.bricks}</span>` +
      `<span>🎁 ${stats.powerups}</span>` +
      `<span>👹 ${stats.bosses}</span>` +
      `<span>🔥 ×${stats.maxCombo}</span>` +
      `<span>💎 ${stats.bestScore.toLocaleString('pl-PL')}</span>`;
    $achList.innerHTML = '';
    for (const a of ACHIEVEMENTS) {
      const has = unlocked.has(a.id);
      const div = document.createElement('div');
      div.className = 'ach-item' + (has ? ' got' : '');
      div.innerHTML = `<span class="ach-ic">${a.icon}</span><span class="ach-tx"><b>${a.name}</b><i>${a.desc}</i></span><span class="ach-st">${has ? '✓' : '🔒'}</span>`;
      $achList.appendChild(div);
    }
  }

  const toastQ = [];
  function toastAchievement(a) { toastQ.push(a); if (toastQ.length === 1) showNextToast(); }
  function showNextToast() {
    const a = toastQ[0]; if (!a) return;
    $toast.innerHTML = `<span class="t-ic">${a.icon}</span><span class="t-tx"><b>OSIĄGNIĘCIE</b><span>${a.name}</span></span>`;
    $toast.classList.add('show');
    Audio.power();
    setTimeout(() => {
      $toast.classList.remove('show');
      setTimeout(() => { toastQ.shift(); showNextToast(); }, 420);
    }, 2600);
  }

  // ============================================================
  //  Waluta + sklep
  // ============================================================
  let coins = 0;
  try { coins = parseInt(localStorage.getItem('neonBreakoutCoins')) || 0; } catch {}
  let shop = { owned: ['ball_default', 'pad_default'], ball: 'ball_default', pad: 'pad_default', perks: [] };
  try { shop = Object.assign(shop, JSON.parse(localStorage.getItem('neonBreakoutShop')) || {}); } catch {}
  function saveCoins() { try { localStorage.setItem('neonBreakoutCoins', coins); } catch {} }
  function saveShop() { try { localStorage.setItem('neonBreakoutShop', JSON.stringify(shop)); } catch {} }

  const SHOP_ITEMS = [
    { id: 'ball_default', type: 'ball', name: 'Klasyczna', price: 0, ball: null },
    { id: 'ball_gold', type: 'ball', name: 'Złota kula', price: 300, ball: ['#fff', '#ffe28a', '#ff9d00'], glow: '#ffcf5a', trail: 45 },
    { id: 'ball_plasma', type: 'ball', name: 'Plazma', price: 500, ball: ['#fff', '#ff8af0', '#a020ff'], glow: '#ff8af0', trail: 300 },
    { id: 'ball_toxic', type: 'ball', name: 'Toksyna', price: 500, ball: ['#fff', '#c6ff6a', '#39c000'], glow: '#aaff39', trail: 110 },
    { id: 'pad_default', type: 'pad', name: 'Klasyczna', price: 0, pad: null },
    { id: 'pad_gold', type: 'pad', name: 'Złota paletka', price: 400, pad: ['#fff3c0', '#ffc83a', '#a06a00'], glow: '#ffc83a', end: '#ff7a00' },
    { id: 'pad_ice', type: 'pad', name: 'Lód', price: 400, pad: ['#ffffff', '#bdf0ff', '#3aa0d6'], glow: '#bdf0ff', end: '#7affff' },
    { id: 'perk_life', type: 'perk', name: '+1 życie na start', price: 800 },
    { id: 'perk_shield', type: 'perk', name: 'Tarcza na start poziomu', price: 700 },
    { id: 'perk_rockets', type: 'perk', name: 'Rakiety na start poziomu', price: 700 },
    { id: 'perk_double', type: 'perk', name: 'Podwójne monety', price: 1000 },
  ];
  const itemById = (id) => SHOP_ITEMS.find(i => i.id === id);
  const ownsPerk = (id) => shop.owned.includes(id);
  function ballStyle() { const it = itemById(shop.ball); return it && it.ball ? it : null; }
  function padStyle() { const it = itemById(shop.pad); return it && it.pad ? it : null; }

  const $shop = document.getElementById('shop');
  const $shopList = document.getElementById('shop-list');
  const $shopCoins = document.getElementById('shop-coins');
  function renderShop() {
    $shopCoins.innerHTML = `🪙 <b>${coins.toLocaleString('pl-PL')}</b> monet`;
    $shopList.innerHTML = '';
    for (const it of SHOP_ITEMS) {
      const owned = shop.owned.includes(it.id);
      const equipped = (it.type === 'ball' && shop.ball === it.id) || (it.type === 'pad' && shop.pad === it.id);
      let btn;
      if (!owned) btn = `<button class="shop-buy" data-id="${it.id}" ${coins < it.price ? 'disabled' : ''}>Kup · ${it.price}🪙</button>`;
      else if (it.type === 'perk') btn = `<span class="shop-on">✓ aktywny</span>`;
      else if (equipped) btn = `<span class="shop-on">✓ założone</span>`;
      else btn = `<button class="shop-equip" data-id="${it.id}">Wybierz</button>`;
      const icon = it.type === 'perk' ? '⭐' : (it.type === 'ball' ? '⬤' : '▬');
      const div = document.createElement('div');
      div.className = 'shop-item' + (owned ? ' owned' : '');
      div.innerHTML = `<span class="shop-ic">${icon}</span><span class="shop-tx"><b>${it.name}</b><i>${it.type === 'perk' ? 'bonus' : (it.type === 'ball' ? 'skórka piłki' : 'skórka paletki')}</i></span>${btn}`;
      $shopList.appendChild(div);
    }
  }
  $shopList.addEventListener('click', (e) => {
    const buy = e.target.closest('.shop-buy'); const eq = e.target.closest('.shop-equip');
    if (buy) {
      const it = itemById(buy.dataset.id);
      if (it && coins >= it.price && !shop.owned.includes(it.id)) {
        coins -= it.price; shop.owned.push(it.id);
        if (it.type === 'ball') shop.ball = it.id;
        if (it.type === 'pad') shop.pad = it.id;
        saveCoins(); saveShop(); Audio.coin(); renderShop();
      }
    } else if (eq) {
      const it = itemById(eq.dataset.id);
      if (it && shop.owned.includes(it.id)) {
        if (it.type === 'ball') shop.ball = it.id;
        if (it.type === 'pad') shop.pad = it.id;
        saveShop(); Audio.power(); renderShop();
      }
    }
  });

  // ---- Menedżer paneli (TOP 10 / Osiągnięcia / Sklep) ----
  let activePanel = 'scores';
  function setPanel(p) {
    activePanel = p;
    $scoreboard.classList.toggle('hidden', p !== 'scores');
    $achievements.classList.toggle('hidden', p !== 'ach');
    $shop.classList.toggle('hidden', p !== 'shop');
    document.querySelectorAll('#panel-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.panel === p));
  }
  function showPanels() {
    renderScoreboard(lastMeIdx); renderAchievements(); renderShop();
    $panelTabs.classList.remove('hidden');
    setPanel(activePanel);
  }
  function hidePanels() {
    $panelTabs.classList.add('hidden');
    $scoreboard.classList.add('hidden');
    $achievements.classList.add('hidden');
    $shop.classList.add('hidden');
  }
  document.querySelectorAll('#panel-tabs .tab-btn').forEach(b =>
    b.addEventListener('click', () => setPanel(b.dataset.panel)));

  $saveScore.addEventListener('click', commitName);
  $nameInput.addEventListener('keydown', (e) => { if (e.code === 'Enter') { e.preventDefault(); commitName(); } });
  function commitName() {
    if (!awaitingName) return;
    const name = ($nameInput.value.trim() || 'GRACZ').slice(0, 12).toUpperCase();
    const arr = addScoreEntry(name, score, level);
    const idx = arr.findIndex(e => e.name === name && e.score === score && e.level === level);
    awaitingName = false;
    $nameEntry.classList.add('hidden');
    renderScoreboard(idx);
    setPanel('scores'); showPanels();
    $startBtn.classList.remove('start-hidden');
  }

  // ============================================================
  //  Przepływ gry
  // ============================================================
  function resetFX() { for (const k in FX) FX[k] = 0; }

  function startGame() {
    // konfiguracja trybu (custom / wyzwanie / standardowy)
    const isCustom = startCustom; startCustom = false;
    const isChallenge = !isCustom && !!challengeMods;
    const cfg = isCustom ? { lives: 3, gravity: 0, time: 0, endless: false }
      : isChallenge ? { lives: 3, gravity: 0, time: 0, endless: true } : MODES[selectedMode];
    mode = isCustom ? 'custom' : (isChallenge ? 'challenge' : selectedMode);
    mods = Object.assign({ fast: 0, tiny: 0, gravity: 0, tough: 0, chaos: 0, big: 0 }, isChallenge ? challengeMods : {});
    endless = !!cfg.endless;
    noLifeLoss = !!cfg.noLifeLoss;
    gravity = (cfg.gravity > 0 || mods.gravity) ? gravityStrength : 0;
    timeLeft = cfg.time ? cfg.time * 60 : 0;

    score = 0; lives = cfg.lives + (ownsPerk('perk_life') ? 1 : 0); level = 1; combo = 0;
    powerups = []; particles = []; shards = []; floats = []; rockets = [];
    resetFX();
    paddle.w = 130;
    awaitingName = false;
    lostThisLevel = false;
    stats.games++; bumpStats();
    $nameEntry.classList.add('hidden');
    hidePanels();
    $shareBtn.classList.add('start-hidden');
    $startBtn.classList.remove('start-hidden');
    buildLevel();
    applyLevelStartPerks();
    resetBallOnPaddle();
    updateHUD();
    hideOverlay();
    state = State.READY;
  }

  function applyLevelStartPerks() {
    if (ownsPerk('perk_shield')) grant('shield', 480);
    if (ownsPerk('perk_rockets')) grant('rockets', 420);
  }

  function resetBallOnPaddle() {
    balls = [newBall(paddle.x + paddle.w / 2, paddle.y - 14, 0, 0)];
    balls[0].stuck = true;
    balls[0].stickDX = paddle.w / 2;
  }

  function releaseStuck() {
    for (const b of balls) {
      if (!b.stuck) continue;
      const off = clamp((b.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2), -0.85, 0.85);
      const ang = off * (Math.PI * 0.4) - Math.PI / 2;
      const s = speedTarget();
      b.vx = Math.cos(ang) * s; b.vy = Math.sin(ang) * s; b.stuck = false;
    }
  }

  function togglePause() {
    if (state === State.PLAYING) {
      state = State.PAUSED;
      showOverlay('PAUZA', 'Naciśnij SPACJĘ / P aby kontynuować', null, 'WZNÓW');
      showPanels(); setPanel('ach'); // pokaż bieżący postęp osiągnięć podczas pauzy
      refreshGravityRow(gravity > 0); // suwak grawitacji dostępny w pauzie, jeśli aktywna
    } else if (state === State.PAUSED) { hideOverlay(); state = State.PLAYING; }
  }

  function loseLife() {
    shake = 18; flash = 0.5; flashHue = 320; combo = 0;
    Audio.lose();
    if (noLifeLoss) { // tryb na czas — bez utraty życia, szybki respawn
      bossShots = []; resetBallOnPaddle(); state = State.READY; return;
    }
    lives--; updateHUD();
    lostThisLevel = true;
    if (lives <= 0) { gameOver(); return; }
    resetFX();
    bossShots = [];
    paddle.w = paddleTargetW();
    resetBallOnPaddle();
    state = State.READY;
  }

  function gameOver() {
    state = State.GAMEOVER;
    balls = [];
    Audio.gameover();
    showEndScreen('GAME OVER', 'Neon przygasł...');
  }

  function nextLevel() {
    if (mode === 'custom') { // własna plansza = pojedynczy poziom
      state = State.WIN; Audio.win();
      showEndScreen('UKOŃCZONO!', 'Twoja plansza pokonana 🎉');
      return;
    }
    // poziom właśnie ukończony — czy bez utraty życia?
    if (!lostThisLevel) { stats.flawless = true; bumpStats(); }
    if (!endless && level >= MAX_LEVEL) {
      stats.won = true; bumpStats();
      state = State.WIN;
      Audio.win();
      showEndScreen('ZWYCIĘSTWO!', `Opanowałeś wszystkie ${MAX_LEVEL} poziomów`);
      return;
    }
    level++;
    stats.maxLevel = Math.max(stats.maxLevel, level); bumpStats();
    lostThisLevel = false;
    powerups = []; rockets = [];
    resetFX();
    buildLevel();
    applyLevelStartPerks();
    resetBallOnPaddle();
    updateHUD();
    Audio.level();
    state = State.READY;
  }

  // ============================================================
  //  Overlay
  // ============================================================
  function showOverlay(title, sub, statsHTML, btn) {
    $overlayTitle.textContent = title;
    $overlayTitle.setAttribute('data-text', title);
    $overlaySub.textContent = sub;
    if (statsHTML) { $overlayStats.innerHTML = statsHTML; $overlayStats.classList.remove('hidden'); }
    else $overlayStats.classList.add('hidden');
    $nameEntry.classList.add('hidden');
    hidePanels();
    $overlayPanel.classList.add('compact'); // pauza — zwięzły panel
    $shareBtn.classList.add('start-hidden');
    $startBtn.textContent = btn || 'START';
    $startBtn.classList.remove('start-hidden');
    $overlay.classList.remove('hidden');
  }
  function hideOverlay() { $overlay.classList.add('hidden'); }

  function showEndScreen(title, sub) {
    $overlayTitle.textContent = title;
    $overlayTitle.setAttribute('data-text', title);
    $overlayPanel.classList.remove('compact');
    refreshGravityRow(false); // wróć do widoczności wg wybranego trybu
    $overlaySub.textContent = sub;
    // naliczenie monet
    let earned = Math.floor(score / 100) + (level - 1) * 5;
    if (ownsPerk('perk_double')) earned *= 2;
    coins += earned; saveCoins();
    if (earned > 0) Audio.coin();
    const modeNote = mode === 'challenge' ? '🎯 wyzwanie dnia' : (MODES[mode] ? MODES[mode].label : '');
    $overlayStats.innerHTML = `<div><span class="big">${score.toLocaleString('pl-PL')}</span></div><div>poziom ${level} · ${modeNote}</div><div style="color:#ffd86b;margin-top:6px">🪙 +${earned} monet (masz ${coins.toLocaleString('pl-PL')})</div>`;
    $overlayStats.classList.remove('hidden');
    $startBtn.textContent = 'JESZCZE RAZ';
    $shareBtn.classList.remove('start-hidden');
    $overlay.classList.remove('hidden');

    // zapis statystyk z gry
    stats.bestScore = Math.max(stats.bestScore, score); bumpStats();
    // najlepszy wynik wyzwania dnia
    if (mode === 'challenge' && challengeKey) {
      try {
        const d = JSON.parse(localStorage.getItem('neonBreakoutDaily') || '{}');
        if (!d[challengeKey] || score > d[challengeKey]) { d[challengeKey] = score; localStorage.setItem('neonBreakoutDaily', JSON.stringify(d)); }
      } catch {}
    }

    if (qualifies(score)) {
      awaitingName = true;
      $nameEntry.classList.remove('hidden');
      hidePanels();
      $startBtn.classList.add('start-hidden');
      $nameInput.value = '';
      setTimeout(() => $nameInput.focus(), 60);
    } else {
      awaitingName = false;
      $nameEntry.classList.add('hidden');
      renderScoreboard(-1);
      showPanels();
      $startBtn.classList.remove('start-hidden');
    }
  }

  // ============================================================
  //  Update
  // ============================================================
  function update(dt) {
    shake *= 0.86; if (shake < 0.1) shake = 0;
    flash *= 0.9; if (flash < 0.01) flash = 0;
    paddle.glow *= 0.9;
    paddle.squash *= 0.85;
    bgEnergy = lerp(bgEnergy, clamp(combo / 12, 0, 1), 0.05);

    // timery efektów
    for (const k in FX) if (FX[k] > 0) FX[k] = Math.max(0, FX[k] - dt);

    updateParticles(dt);
    updateFloats(dt);
    updateRockets(dt);

    if (state !== State.PLAYING && state !== State.READY) return;

    // ---- Paletka ----
    if (!usingMouse) {
      const dir = FX.reverse > 0 ? -1 : 1;
      if (keys.left) paddle.targetX -= 11 * dt * dir;
      if (keys.right) paddle.targetX += 11 * dt * dir;
    }
    paddle.w = lerp(paddle.w, paddleTargetW(), 0.15);
    paddle.targetX = clamp(paddle.targetX, paddle.w / 2, W - paddle.w / 2);
    const cx = paddle.x + paddle.w / 2;
    const nx = lerp(cx, paddle.targetX, 0.3);
    paddle.vx = nx - cx;
    paddle.x = clamp(nx - paddle.w / 2, 0, W - paddle.w);
    paddle.y = H - 56;

    // auto-fire rakiet
    if (FX.rockets > 0 && state === State.PLAYING) {
      rocketCd -= dt;
      if (rocketCd <= 0) { fireRockets(); rocketCd = 16; }
    }

    // ---- Power-upy spadają ----
    const pcx = paddle.x + paddle.w / 2;
    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      p.y += p.vy * dt; p.spin += 0.08 * dt; p.pulse += 0.15 * dt;
      // magnes: przyciąga dobre, odpycha złe
      if (FX.magnet > 0) {
        const pull = (p.good ? 1 : -1) * 0.05;
        p.x += (pcx - p.x) * pull * dt;
      }
      const caught = p.y + p.r > paddle.y && p.y - p.r < paddle.y + paddle.h &&
        p.x > paddle.x - p.r && p.x < paddle.x + paddle.w + p.r;
      if (caught) {
        p.def.fn();
        if (p.good) {
          Audio.power();
          burst(p.x, p.y, p.def.hue, 22, 1.3);
          floatText(p.x, p.y - 10, p.def.label, p.def.hue);
          paddle.glow = 1;
          stats.powerups++; bumpStats();
        } else {
          Audio.bad();
          burst(p.x, p.y, 10, 22, 1.3);
        }
        powerups.splice(i, 1);
      } else if (p.y - p.r > H) {
        powerups.splice(i, 1);
      }
    }

    if (comboTimer > 0) { comboTimer -= dt; if (comboTimer <= 0) combo = 0; }

    updateBricks(dt);
    if (state === State.PLAYING) {
      updateBoss(dt); updateBossShots(dt);
      Audio.setIntensity(clamp(combo / 14 + (boss && boss.alive ? 0.3 : 0) + (lives <= 1 ? 0.25 : 0) + (timeLeft > 0 && timeLeft < 600 ? 0.3 : 0), 0, 1));
      if (timeLeft > 0) { timeLeft -= dt; if (timeLeft <= 0) { timeLeft = 0; gameOver(); return; } }
    }

    // ---- Piłki ----
    if (state === State.READY) {
      const b = balls[0];
      if (b) { b.r = ballRadius(); b.x = paddle.x + paddle.w / 2; b.y = paddle.y - b.r - 5; pushTrail(b); }
      return;
    }

    const starget = speedTarget();
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      b.r = ballRadius();
      if (b.stuck) {
        b.x = clamp(paddle.x + b.stickDX, b.r, W - b.r);
        b.y = paddle.y - b.r - 2;
        pushTrail(b);
        continue;
      }
      // normalizacja prędkości do bieżącego targetu
      const m = Math.hypot(b.vx, b.vy);
      if (m > 0) { b.vx = b.vx / m * starget; b.vy = b.vy / m * starget; }
      stepBall(b, dt);
      if (b.y - b.r > H) { burst(b.x, H - 6, 0, 16, 1); balls.splice(i, 1); }
    }

    // jeśli sticky wygasł, odklej piłki
    if (FX.sticky <= 0 && state === State.PLAYING && balls.some(b => b.stuck)) releaseStuck();

    if (balls.length === 0) { loseLife(); return; }

    if (bricks.every(br => !br.alive || br.type === 'steel') && (!boss || !boss.alive)) {
      state = State.LEVELCLEAR; levelClearTimer = 70; shake = 14; punch(1.06, 5);
      for (let k = 0; k < 40; k++) burst(rand(0, W), rand(fieldTop, H / 2), rand(180, 320), 6, 1.4);
    }
  }

  function updateBricks(dt) {
    for (const br of bricks) {
      if (!br.alive) continue;
      if (br.type === 'moving') {
        br.x += br.vx * dt;
        const lo = Math.max(2, br.originX - br.range);
        const hi = Math.min(W - br.w - 2, br.originX + br.range);
        if (br.x < lo) { br.x = lo; br.vx = Math.abs(br.vx); }
        else if (br.x > hi) { br.x = hi; br.vx = -Math.abs(br.vx); }
      } else if (br.type === 'regen' && br.hp < br.maxHp) {
        br.regen += dt;
        if (br.regen > 150) { br.hp++; br.regen = 0; br.heal = 1; }
      }
      if (br.heal > 0) br.heal *= 0.92;
      br.pulse += 0.05 * dt;
    }
  }

  function pushTrail(b) { b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 14) b.trail.shift(); }

  function stepBall(b, dt) {
    if (gravity) b.vy += gravity * dt; // tryb grawitacji — tor wygina się w dół
    const steps = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy) * dt / 4));
    const sx = (b.vx * dt) / steps, sy = (b.vy * dt) / steps;
    for (let s = 0; s < steps; s++) {
      b.x += sx; b.y += sy;

      if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx); Audio.wall(); burst(b.x, b.y, 200, 5, 0.7); }
      else if (b.x + b.r > W) { b.x = W - b.r; b.vx = -Math.abs(b.vx); Audio.wall(); burst(b.x, b.y, 200, 5, 0.7); }
      if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy); Audio.wall(); burst(b.x, b.y, 200, 5, 0.7); }

      // tarcza (dolna bariera)
      if (FX.shield > 0 && b.vy > 0 && b.y + b.r > H - 14 && b.y < H - 6) {
        b.y = H - 14 - b.r; b.vy = -Math.abs(b.vy);
        burst(b.x, H - 14, 180, 8, 0.9); Audio.wall();
      }

      // paletka
      if (b.vy > 0 && !b.stuck && b.y + b.r > paddle.y && b.y - b.r < paddle.y + paddle.h &&
          b.x > paddle.x - b.r && b.x < paddle.x + paddle.w + b.r) {
        if (FX.sticky > 0) {
          b.stuck = true; b.vx = 0; b.vy = 0;
          b.stickDX = clamp(b.x - paddle.x, 8, paddle.w - 8);
          paddle.glow = 1; Audio.paddle();
          return;
        }
        b.y = paddle.y - b.r;
        const rel = (b.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
        const ang = rel * (Math.PI * 0.42) - Math.PI / 2;
        const spd = speedTarget();
        b.vx = Math.cos(ang) * spd + paddle.vx * 0.35;
        b.vy = Math.sin(ang) * spd;
        const m = Math.hypot(b.vx, b.vy); b.vx = b.vx / m * spd; b.vy = b.vy / m * spd;
        paddle.glow = 1; paddle.squash = 1; Audio.paddle();
        burst(b.x, paddle.y, 190, 8, 0.8);
        combo = 0;
      }

      const hb = hitBricks(b);
      const bb = hb ? false : hitBoss(b);
      if (hb || bb) break; // jedno odbicie na klatkę — zapobiega zacinaniu w blokach
    }
    pushTrail(b);
  }

  // odbicie zależne od kierunku ruchu — odwraca prędkość tylko gdy piłka wchodzi w blok
  function bounceOff(br, b) {
    const oL = (b.x + b.r) - br.x, oR = (br.x + br.w) - (b.x - b.r);
    const oT = (b.y + b.r) - br.y, oB = (br.y + br.h) - (b.y - b.r);
    const minX = Math.min(oL, oR), minY = Math.min(oT, oB);
    const eps = 0.5;
    if (minX < minY) {
      if (oL < oR) { b.x = br.x - b.r - eps; if (b.vx > 0) b.vx = -b.vx; }
      else { b.x = br.x + br.w + b.r + eps; if (b.vx < 0) b.vx = -b.vx; }
    } else {
      if (oT < oB) { b.y = br.y - b.r - eps; if (b.vy > 0) b.vy = -b.vy; }
      else { b.y = br.y + br.h + b.r + eps; if (b.vy < 0) b.vy = -b.vy; }
    }
  }

  function hitBricks(b) {
    let collided = false;
    for (let i = 0; i < bricks.length; i++) {
      const br = bricks[i];
      if (!br.alive) continue;
      if (b.x + b.r < br.x || b.x - b.r > br.x + br.w || b.y + b.r < br.y || b.y - b.r > br.y + br.h) continue;

      // stalowa — zawsze odbija i blokuje (nawet ognistą kulę), nie do zniszczenia
      if (br.type === 'steel') {
        bounceOff(br, b); br.hit = 1;
        Audio.steel(); burst(b.x, b.y, 205, 6, 0.8);
        return true;
      }
      if (FX.fireball > 0) { damageBrick(br, b, true); continue; } // przebija resztę
      bounceOff(br, b);
      damageBrick(br, b, false);
      return true;
    }
    return collided;
  }

  function damageBrick(br, b, pierce) {
    if (br.type === 'steel') return;
    if (pierce) br.hp = 0; else br.hp--;
    br.hit = 1; br.regen = 0;
    combo++; comboTimer = 90; showCombo();
    Audio.brick(combo);
    burst(b.x, b.y, br.hue, 8, 0.9);
    if (br.hp <= 0) destroyBrick(br, true);
    else addScore(15);
  }

  function destroyBrick(br, allowDrop) {
    if (!br.alive) return;
    br.alive = false;
    const isMult = br.type === 'multiplier';
    stats.bricks++; if (isMult) stats.multipliers++; bumpStats();
    const pts = (isMult ? 300 : 80) * Math.max(1, br.maxHp);
    addScore(pts);
    const hue = isMult ? 48 : (br.type === 'explosive' ? 18 : br.hue);
    floatText(br.x + br.w / 2, br.y, (isMult ? '★ +' : '+') + Math.round(pts), hue);
    burst(br.x + br.w / 2, br.y + br.h / 2, hue, isMult ? 30 : 20, 1.2);
    const look = brickLook(br);
    shatter(br, hsl(look.hue, look.sat, 58));
    shake = Math.min(shake + 3, 12);
    if (allowDrop) {
      if (isMult) spawnGood(br.x + br.w / 2, br.y + br.h / 2);
      else spawnPowerup(br.x + br.w / 2, br.y + br.h / 2);
    }
    if (br.type === 'explosive') explode(br);
  }

  // wybuch — niszczy sąsiadów w promieniu (łańcuchowo dla kolejnych wybuchowych)
  function explode(src) {
    Audio.explode();
    stats.explosives++; bumpStats();
    punch(1.05, 3);
    shake = Math.min(shake + 8, 22); flash = Math.max(flash, 0.32); flashHue = 25;
    const cx = src.x + src.w / 2, cy = src.y + src.h / 2, radius = 80;
    burst(cx, cy, 25, 36, 1.9);
    shockwave(cx, cy, 1);
    for (const br of bricks) {
      if (!br.alive || br === src || br.type === 'steel') continue;
      const bx = br.x + br.w / 2, by = br.y + br.h / 2;
      if (Math.hypot(bx - cx, by - cy) < radius) destroyBrick(br, false);
    }
  }

  // ============================================================
  //  BOSS (co 5. poziom)
  // ============================================================
  function buildBossLevel() {
    bricks = [];
    const tier = level / 5;
    const hp = Math.round(16 + tier * 12);
    boss = {
      x: W / 2, y: 150, w: 210, h: 74, hp, maxHp: hp,
      vx: (1.6 + tier * 0.35) * (Math.random() < 0.5 ? 1 : -1),
      bob: rand(0, TAU), fireTimer: 150, hit: 0, alive: true, hue: 330
    };
  }

  function updateBoss(dt) {
    if (!boss || !boss.alive) return;
    boss.bob += 0.04 * dt;
    boss.x += boss.vx * dt;
    const half = boss.w / 2;
    if (boss.x - half < 12) { boss.x = 12 + half; boss.vx = Math.abs(boss.vx); }
    else if (boss.x + half > W - 12) { boss.x = W - 12 - half; boss.vx = -Math.abs(boss.vx); }
    if (boss.hit > 0) boss.hit *= 0.88;
    boss.fireTimer -= dt;
    if (boss.fireTimer <= 0) {
      const tier = level / 5;
      fireBossShots(1 + Math.min(2, Math.floor(tier / 2)));
      boss.fireTimer = Math.max(58, 150 - tier * 12);
    }
  }

  function fireBossShots(n) {
    const bx = boss.x, by = boss.y + boss.h / 2;
    const tx = paddle.x + paddle.w / 2;
    const lead = clamp((tx - bx) / 200, -1.4, 1.4);
    const sp = 3.0 + level * 0.04;
    for (let i = 0; i < n; i++) {
      bossShots.push({
        x: bx, y: by, vx: lead * 1.8 + (i - (n - 1) / 2) * 1.2 + rand(-0.4, 0.4),
        vy: sp, r: 10, spin: rand(0, TAU)
      });
    }
    Audio.bad();
  }

  function updateBossShots(dt) {
    for (let i = bossShots.length - 1; i >= 0; i--) {
      const s = bossShots[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.spin += 0.2 * dt;
      if (Math.random() < 0.5) addParticle({ x: s.x, y: s.y, vx: rand(-0.3, 0.3), vy: rand(-0.4, 0.6), life: 1, decay: 0.07, r: rand(1, 2.5), hue: 335 });
      if (s.y + s.r > paddle.y && s.y - s.r < paddle.y + paddle.h && s.x > paddle.x - s.r && s.x < paddle.x + paddle.w + s.r) {
        bossShots.splice(i, 1);
        flash = 0.7; flashHue = 335; shake = 20; Audio.explode();
        burst(s.x, paddle.y, 335, 22, 1.3);
        loseLife();
        return;
      }
      if (s.y - s.r > H || s.x < -24 || s.x > W + 24) bossShots.splice(i, 1);
    }
  }

  function hitBoss(b) {
    if (!boss || !boss.alive) return false;
    const bx = boss.x - boss.w / 2, by = boss.y - boss.h / 2;
    if (b.x + b.r < bx || b.x - b.r > bx + boss.w || b.y + b.r < by || b.y - b.r > by + boss.h) return false;
    let bounced = false;
    if (FX.fireball <= 0) {
      const oL = (b.x + b.r) - bx, oR = (bx + boss.w) - (b.x - b.r);
      const oT = (b.y + b.r) - by, oB = (by + boss.h) - (b.y - b.r);
      const minX = Math.min(oL, oR), minY = Math.min(oT, oB), eps = 0.5;
      if (minX < minY) {
        if (oL < oR) { b.x = bx - b.r - eps; if (b.vx > 0) b.vx = -b.vx; }
        else { b.x = bx + boss.w + b.r + eps; if (b.vx < 0) b.vx = -b.vx; }
      } else {
        if (oT < oB) { b.y = by - b.r - eps; if (b.vy > 0) b.vy = -b.vy; }
        else { b.y = by + boss.h + b.r + eps; if (b.vy < 0) b.vy = -b.vy; }
      }
      bounced = true;
    }
    damageBoss(b.x, b.y, FX.fireball > 0 ? 2 : 1);
    return bounced;
  }

  function damageBoss(px, py, dmg) {
    if (!boss || !boss.alive) return;
    boss.hp -= dmg; boss.hit = 1;
    combo++; comboTimer = 90; showCombo();
    Audio.brick(combo);
    burst(px, py, boss.hue, 12, 1.1);
    shockwave(px, py, 0.4);
    shake = Math.min(shake + 2, 12);
    addScore(45 * dmg);
    onBossDamaged && onBossDamaged(dmg);
    if (boss.hp <= 0) defeatBoss();
  }

  function defeatBoss() {
    boss.alive = false; bossShots = [];
    const bonus = 1000 * (level / 5);
    addScore(bonus);
    floatText(boss.x, boss.y, '★ BOSS +' + bonus, boss.hue);
    shake = 28; flash = 0.6; flashHue = 330; punch(1.09, 9);
    for (let k = 0; k < 64; k++) burst(boss.x + rand(-boss.w / 2, boss.w / 2), boss.y + rand(-boss.h / 2, boss.h / 2), rand(300, 360), 6, 1.9);
    shockwave(boss.x, boss.y, 1.8);
    Audio.explode(); Audio.win();
    onBossDefeated && onBossDefeated();
  }

  // ---- Rakiety ----
  function fireRockets() {
    rockets.push({ x: paddle.x + 12, y: paddle.y, vy: -10 });
    rockets.push({ x: paddle.x + paddle.w - 12, y: paddle.y, vy: -10 });
    Audio.rocket();
  }
  function updateRockets(dt) {
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.y += r.vy * dt;
      addParticle({ x: r.x, y: r.y + 8, vx: rand(-0.4, 0.4), vy: rand(1, 2.5), life: 1, decay: 0.08, r: rand(1.5, 3), hue: rand(20, 50) });
      let hit = false;
      for (const br of bricks) {
        if (!br.alive) continue;
        if (r.x > br.x && r.x < br.x + br.w && r.y < br.y + br.h && r.y > br.y - 6) {
          damageBrick(br, { x: r.x, y: r.y }, false);
          hit = true; break;
        }
      }
      if (!hit && boss && boss.alive &&
          r.x > boss.x - boss.w / 2 && r.x < boss.x + boss.w / 2 &&
          r.y < boss.y + boss.h / 2 && r.y > boss.y - boss.h / 2 - 6) {
        damageBoss(r.x, r.y, 1); hit = true;
      }
      if (hit || r.y < -10) rockets.splice(i, 1);
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.12 * dt; p.vx *= 0.99;
      p.life -= p.decay * dt;
      if (p.life <= 0) { particles[i] = particles[particles.length - 1]; particles.pop(); }
    }
    for (let i = shards.length - 1; i >= 0; i--) {
      const f = shards[i];
      f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 0.2 * dt; f.rot += f.vr * dt;
      f.life -= f.decay * dt;
      if (f.life <= 0) { shards[i] = shards[shards.length - 1]; shards.pop(); }
    }
  }
  function updateFloats(dt) {
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i]; f.y += f.vy * dt; f.life -= 0.018 * dt;
      if (f.life <= 0) floats.splice(i, 1);
    }
  }

  // ============================================================
  //  Render
  // ============================================================
  function render(time, dt) {
    const calm = motion();
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    if (zoom > 1.001) { const z = 1 + (zoom - 1) * calm; ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2); }
    const jolt = shake * calm;
    if (jolt > 0.2) ctx.translate(rand(-jolt, jolt), rand(-jolt, jolt));

    drawBackground(time * calm);
    drawShield(time);
    drawBricks();
    drawBallLight();
    drawBoss(time);
    drawBossShots();
    drawPowerups();
    drawRockets();
    drawPaddle();
    drawBalls();
    drawShards();
    drawParticles();
    drawFloats();
    drawActiveFX();
    drawModeHUD();
    if (state === State.READY) drawReadyHint(time);

    ctx.restore();

    if (flash > 0.01) {
      ctx.save();
      ctx.fillStyle = hsl(flashHue, 100, 55, flash * 0.5 * calm);
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // overlay motywu: scanlines (CRT/Matrix) + zabarwienie
    if (T.scan || T.tint) {
      ctx.save();
      if (T.tint) { ctx.fillStyle = T.tint; ctx.fillRect(0, 0, W, H); }
      if (T.scan && !post.active) { // z WebGL linie rysuje shader
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1.4);
      }
      ctx.restore();
    }

    post.render(canvas, { dt, crt: T.scan, split: clamp(shake / 28, 0, 1) * calm });
  }

  function drawBackground(time) {
    NeonScenery.draw(ctx, themeKey, T, W, H, px, time, bgEnergy);

    const g = ctx.createRadialGradient(W / 2, -60, 40, W / 2, H * 0.3, W);
    // mgławica reaguje na energię combo (dynamiczne tło)
    const pulse = 0.12 + Math.sin(time * 0.0006) * 0.04 + bgEnergy * 0.22;
    g.addColorStop(0, `rgba(${T.nebula}, ${pulse})`);
    g.addColorStop(0.5, 'rgba(20, 8, 48, 0)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // pierścienie energii przy wysokim combo
    if (bgEnergy > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rings = 3;
      for (let i = 0; i < rings; i++) {
        const ph = (time * 0.0004 + i / rings) % 1;
        ctx.globalAlpha = bgEnergy * 0.25 * (1 - ph);
        ctx.strokeStyle = `rgba(${T.nebula}, 1)`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(W / 2, H * 0.32, 60 + ph * W * 0.7, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawShield(time) {
    if (FX.shield <= 0) return;
    const a = 0.4 + Math.sin(time * 0.01) * 0.2;
    const fade = FX.shield < 90 ? FX.shield / 90 : 1;
    ctx.save();
    ctx.globalAlpha = a * fade;
    ctx.strokeStyle = T.accentColor; ctx.lineWidth = 4;
    ctx.shadowColor = T.accentColor; ctx.shadowBlur = 20;
    ctx.beginPath(); ctx.moveTo(0, H - 12); ctx.lineTo(W, H - 12); ctx.stroke();
    ctx.restore();
  }

  function drawBoss(time) {
    if (!boss || !boss.alive) return;
    const cx = boss.x, cy = boss.y + Math.sin(boss.bob) * 6;
    const w = boss.w, h = boss.h, x = cx - w / 2, y = cy - h / 2;
    ctx.save();
    // korpus
    ctx.shadowColor = hsl(boss.hue, 100, 60); ctx.shadowBlur = 26 + boss.hit * 34;
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, hsl(boss.hue, 95, 62 + boss.hit * 30));
    g.addColorStop(1, hsl(boss.hue, 90, 36));
    ctx.fillStyle = g; roundRect(x, y, w, h, 18); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = hsl(boss.hue, 100, 82, 0.85); ctx.lineWidth = 2;
    roundRect(x + 2, y + 2, w - 4, h - 4, 16); ctx.stroke();
    // rogi
    ctx.fillStyle = hsl(boss.hue, 90, 50);
    ctx.beginPath(); ctx.moveTo(x + 18, y + 4); ctx.lineTo(x + 36, y + 4); ctx.lineTo(x + 22, y - 16); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + w - 18, y + 4); ctx.lineTo(x + w - 36, y + 4); ctx.lineTo(x + w - 22, y - 16); ctx.closePath(); ctx.fill();
    // oczy
    const eyeY = cy - 6;
    ctx.fillStyle = '#fff'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 14;
    for (const ex of [cx - 42, cx + 42]) { ctx.beginPath(); ctx.ellipse(ex, eyeY, 15, 11, 0, 0, TAU); ctx.fill(); }
    ctx.shadowBlur = 0; ctx.fillStyle = '#1a0308';
    for (const ex of [cx - 42, cx + 42]) { ctx.beginPath(); ctx.arc(ex + clamp(boss.vx, -1, 1) * 4, eyeY + 2, 5.5, 0, TAU); ctx.fill(); }
    // paszcza z zębami
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; roundRect(cx - 50, cy + 16, 100, 16, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - 46 + i * 16, cy + 16); ctx.lineTo(cx - 38 + i * 16, cy + 16); ctx.lineTo(cx - 42 + i * 16, cy + 26); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // pasek HP
    const bw = w, bx = cx - w / 2, byy = y - 22;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; roundRect(bx - 2, byy - 2, bw + 4, 12, 5); ctx.fill();
    const frac = clamp(boss.hp / boss.maxHp, 0, 1);
    ctx.fillStyle = hsl(120 * frac, 90, 52); ctx.shadowColor = hsl(120 * frac, 90, 52); ctx.shadowBlur = 12;
    roundRect(bx, byy, bw * frac, 8, 4); ctx.fill();
    ctx.restore();
  }

  function drawBossShots() {
    for (const s of bossShots) {
      ctx.save();
      ctx.translate(s.x, s.y); ctx.rotate(s.spin);
      ctx.shadowColor = '#ff2b6b'; ctx.shadowBlur = 16;
      ctx.fillStyle = '#1a0308'; ctx.strokeStyle = '#ff2b6b'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, rr = i % 2 ? s.r - 3 : s.r + 3; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- Gotowe obrazki (rysowane raz, potem kopiowane) ----------
  const SPRITE_PAD = 24;
  let sprites = new Map(), spritesPx = 0;
  function sprite(key, w, h, draw) {
    if (spritesPx !== px || sprites.size > 500) { sprites = new Map(); spritesPx = px; }
    let cv = sprites.get(key);
    if (!cv) {
      cv = document.createElement('canvas');
      cv.width = Math.ceil(w * px); cv.height = Math.ceil(h * px);
      const c = cv.getContext('2d');
      c.scale(px, px);
      draw(c);
      sprites.set(key, cv);
    }
    return cv;
  }
  // miękka kula światła; core = biały środek (iskry), bez niego samo światło
  function glowSprite(hue, core) {
    const h = ((Math.round(hue / 15) * 15) % 360 + 360) % 360;
    return sprite('glow' + h + core, 64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      if (core) { g.addColorStop(0, hsl(h, 100, 88)); g.addColorStop(0.3, hsl(h, 100, 65)); g.addColorStop(0.5, hsl(h, 100, 60, 0.25)); }
      else { g.addColorStop(0, hsl(h, 100, 70, 0.9)); g.addColorStop(0.45, hsl(h, 100, 60, 0.3)); }
      g.addColorStop(1, hsl(h, 100, 60, 0));
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    });
  }

  function brickLook(br) {
    if (br.type === 'steel') return { hue: 210, sat: 18 };
    if (br.type === 'explosive') return { hue: 18, sat: 92 };
    if (br.type === 'regen') return { hue: 135, sat: 92 };
    if (br.type === 'multiplier') return { hue: 48, sat: 100 };
    const bc = T.brick(br.hue); // zwykłe/ruchome wg motywu
    return { hue: bc.h, sat: bc.s };
  }

  function brickSprite(br) {
    const { hue, sat } = brickLook(br);
    const damage = Math.ceil((1 - Math.min(br.hp, br.maxHp) / br.maxHp) * 4); // 0..4
    const armor = Math.min(br.hp - 1, 3);
    const variant = damage ? Math.round(br.originX + br.y) % 4 : 0;
    const key = [br.type, Math.round(hue), sat, damage, armor, variant, br.w, br.h].join('|');
    return sprite(key, br.w + SPRITE_PAD * 2, br.h + SPRITE_PAD * 2, (c) => {
      c.translate(SPRITE_PAD, SPRITE_PAD);
      paintBrick(c, br, hue, sat, damage, armor, variant);
    });
  }

  function paintBrick(c, br, hue, sat, damage, armor, variant) {
    const w = br.w, h = br.h, steel = br.type === 'steel';
    const lum = 63 - damage * 4;
    const grad = c.createLinearGradient(0, 0, 0, h);
    if (steel) { grad.addColorStop(0, '#e6eef6'); grad.addColorStop(0.5, '#8a99ab'); grad.addColorStop(1, '#566273'); }
    else { grad.addColorStop(0, hsl(hue, sat, lum + 10)); grad.addColorStop(1, hsl(hue, sat - 6, lum - 14)); }
    c.shadowColor = steel ? '#9fb4c8' : hsl(hue, 100, 60);
    c.shadowBlur = (steel ? 8 : 12) * px; // shadowBlur nie podlega skali canvasa
    c.fillStyle = grad; roundRect(0, 0, w, h, 5, c); c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = steel ? 'rgba(255,255,255,0.55)' : hsl(hue, 100, 78, 0.9); c.lineWidth = 1.4;
    roundRect(0.7, 0.7, w - 1.4, h - 1.4, 4, c); c.stroke();
    if (steel) {
      c.fillStyle = 'rgba(20,28,40,0.65)';
      for (const rx of [6, w - 6]) for (const ry of [6, h - 6]) { c.beginPath(); c.arc(rx, ry, 1.8, 0, TAU); c.fill(); }
      return;
    }
    c.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(3, 2, w - 6, h * 0.34, 3, c); c.fill();

    // pancerz: im więcej trafień zostało, tym grubsza wewnętrzna rama
    if (armor > 0) {
      const t = 0.8 + armor * 0.8;
      c.strokeStyle = hsl(hue, 70, 20, 0.6); c.lineWidth = t;
      roundRect(3 + t / 2, 3 + t / 2, w - 6 - t, h - 6 - t, 3, c); c.stroke();
    }
    if (damage) paintCracks(c, w, h, damage, variant);

    const icon = { explosive: '💥', multiplier: '★', regen: '♻', moving: '↔' }[br.type];
    if (icon) {
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = br.type === 'multiplier' ? '#3a2a00' : 'rgba(255,255,255,0.9)';
      c.font = br.type === 'multiplier' ? 'bold 17px Orbitron, sans-serif' : '16px Rajdhani, sans-serif';
      c.fillText(icon, w / 2, h / 2 + 1);
    }
  }

  // Rysy wychodzą z jednego punktu; stały seed = kolejne trafienie dokłada nowe do starych
  function paintCracks(c, w, h, damage, variant) {
    const r = mulberry32(variant * 97 + 11);
    const ox = w * (0.3 + r() * 0.4), oy = h * (0.35 + r() * 0.3), turn = r() * TAU;
    c.save();
    roundRect(0, 0, w, h, 5, c); c.clip();
    c.lineJoin = 'round';
    const path = new Path2D();
    for (let i = 0; i < damage * 2 + 1; i++) {
      let a = turn + i * 2.4, x = ox, y = oy;
      path.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        a += (r() - 0.5) * 1.1;
        x += Math.cos(a) * w * 0.12; y += Math.sin(a) * h * 0.22;
        path.lineTo(x, y);
      }
    }
    c.translate(0.8, 0.8); c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1; c.stroke(path);
    c.translate(-0.8, -0.8); c.strokeStyle = 'rgba(8,2,22,0.85)'; c.lineWidth = 1.5; c.stroke(path);
    c.restore();
  }

  function drawBricks() {
    for (const br of bricks) {
      if (!br.alive) continue;
      const hit = br.hit; br.hit *= 0.85;
      const pulse = (br.type === 'multiplier' || br.type === 'explosive') ? 0.2 + Math.sin(br.pulse) * 0.2 : 0;
      const extra = Math.min(1, pulse + hit * 0.6 + br.heal * 0.8);
      if (extra > 0.02) {
        ctx.globalAlpha = extra;
        ctx.drawImage(glowSprite(brickLook(br).hue, false), br.x - 26, br.y - 26, br.w + 52, br.h + 52);
        ctx.globalAlpha = 1;
      }
      ctx.drawImage(brickSprite(br), br.x - SPRITE_PAD, br.y - SPRITE_PAD, br.w + SPRITE_PAD * 2, br.h + SPRITE_PAD * 2);
      if (hit > 0.03) {
        ctx.fillStyle = `rgba(255,255,255,${hit * 0.6})`;
        roundRect(br.x, br.y, br.w, br.h, 5); ctx.fill();
      }
    }
  }

  // Piłka oświetla cegły w pobliżu (światło przycięte do ich kształtu)
  const LIGHT_R = 105;
  const ballHue = () => { const bs = ballStyle(); return FX.fireball > 0 ? 25 : (bs ? bs.trail : T.ballTrail); };
  function drawBallLight() {
    const light = glowSprite(ballHue(), false);
    for (const b of balls.slice(0, 6)) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.16;
      ctx.drawImage(light, b.x - LIGHT_R, b.y - LIGHT_R, LIGHT_R * 2, LIGHT_R * 2);
      ctx.beginPath();
      let any = false;
      for (const br of bricks) {
        if (!br.alive) continue;
        const dx = b.x - clamp(b.x, br.x, br.x + br.w), dy = b.y - clamp(b.y, br.y, br.y + br.h);
        if (dx * dx + dy * dy < LIGHT_R * LIGHT_R) { ctx.rect(br.x, br.y, br.w, br.h); any = true; }
      }
      if (any) {
        ctx.clip(); ctx.globalAlpha = 0.7;
        ctx.drawImage(light, b.x - LIGHT_R, b.y - LIGHT_R, LIGHT_R * 2, LIGHT_R * 2);
      }
      ctx.restore();
    }
  }

  function drawShards() {
    for (const f of shards) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life * 1.6);
      ctx.translate(f.x, f.y); ctx.rotate(f.rot);
      ctx.fillStyle = f.color; ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.8;
      ctx.beginPath();
      f.pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1]));
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  function drawPaddle() {
    const x = paddle.x, y = paddle.y, w = paddle.w, h = paddle.h;
    ctx.save();
    if (paddle.squash > 0.01) { // squash & stretch przy odbiciu
      const sx = 1 + paddle.squash * 0.16, sy = 1 - paddle.squash * 0.32;
      ctx.translate(x + w / 2, y + h); ctx.scale(sx, sy); ctx.translate(-(x + w / 2), -(y + h));
    }
    const ps = padStyle();
    const pCols = ps ? ps.pad : T.paddle, pGlow = ps ? ps.glow : T.paddleGlow, pEnd = ps ? ps.end : T.paddleEnd;
    const danger = FX.shrink > 0 || FX.reverse > 0;
    ctx.shadowColor = danger ? '#ff3b6b' : pGlow;
    ctx.shadowBlur = 22 + paddle.glow * 24;
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    if (danger) { grad.addColorStop(0, '#ffb3c6'); grad.addColorStop(0.5, '#ff3b6b'); grad.addColorStop(1, '#aa1133'); }
    else { grad.addColorStop(0, pCols[0]); grad.addColorStop(0.5, pCols[1]); grad.addColorStop(1, pCols[2]); }
    ctx.fillStyle = grad; roundRect(x, y, w, h, h / 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(255,255,255,${0.5 + paddle.glow * 0.4})`;
    roundRect(x + 6, y + 3, w - 12, 3, 2); ctx.fill();
    // odbicie nadlatującej piłki
    const shine = glowSprite(ballHue(), true);
    for (const b of balls) {
      const near = 1 - (y - b.y) / 240;
      if (near <= 0 || near > 1 || b.x < x - 20 || b.x > x + w + 20) continue;
      ctx.save();
      roundRect(x, y, w, h, h / 2); ctx.clip();
      ctx.globalAlpha = near * near;
      ctx.drawImage(shine, b.x - 34, y - 6, 68, h + 12);
      ctx.restore();
    }
    // wyrzutnie rakiet
    if (FX.rockets > 0) {
      ctx.fillStyle = '#ffd86b'; ctx.shadowColor = '#ffd86b'; ctx.shadowBlur = 10;
      roundRect(x + 8, y - 5, 8, 6, 2); ctx.fill();
      roundRect(x + w - 16, y - 5, 8, 6, 2); ctx.fill();
    }
    ctx.fillStyle = pEnd; ctx.shadowColor = pEnd; ctx.shadowBlur = 14;
    roundRect(x, y, 6, h, 3); ctx.fill(); roundRect(x + w - 6, y, 6, h, 3); ctx.fill();
    ctx.restore();
  }

  // Wstęga zwężająca się ku ogonowi; from = od której części śladu zaczyna
  function ribbon(b, from, width, color) {
    const pts = b.trail.slice(Math.floor(b.trail.length * from));
    const n = pts.length - 1;
    if (n < 2) return;
    const left = [], right = [];
    let nx = 0, ny = 0;
    for (let i = 0; i <= n; i++) {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n, i + 1)];
      const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
      if (len > 0.01) { nx = -dy / len; ny = dx / len; }
      const r = b.r * width * (i / n);
      left.push([pts[i].x + nx * r, pts[i].y + ny * r]);
      right.push([pts[i].x - nx * r, pts[i].y - ny * r]);
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    left.concat(right.reverse()).forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1]));
    ctx.closePath(); ctx.fill();
  }

  function drawBalls() {
    const bs = ballStyle();
    const bCols = bs ? bs.ball : T.ball, bGlow = bs ? bs.glow : T.ballGlow, bTrail = bs ? bs.trail : T.ballTrail;
    for (const b of balls) {
      const fire = FX.fireball > 0;
      const hue = fire ? 22 : bTrail;
      ribbon(b, 0, 0.95, hsl(hue, 100, 58, 0.32));
      ribbon(b, 0.3, 0.7, hsl(hue + 12, 100, 66, 0.4));
      ribbon(b, 0.55, 0.4, 'rgba(255,255,255,0.45)');
      ctx.save();
      ctx.shadowColor = fire ? '#ffae42' : bGlow; ctx.shadowBlur = 24;
      const g = ctx.createRadialGradient(b.x - 2, b.y - 2, 1, b.x, b.y, b.r);
      if (fire) { g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#ffd86b'); g.addColorStop(1, '#ff5a1f'); }
      else { g.addColorStop(0, bCols[0]); g.addColorStop(0.5, bCols[1]); g.addColorStop(1, bCols[2]); }
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  function drawRockets() {
    for (const r of rockets) {
      ctx.save();
      ctx.shadowColor = '#ffd86b'; ctx.shadowBlur = 14;
      const g = ctx.createLinearGradient(0, r.y - 10, 0, r.y + 6);
      g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#ffd86b'); g.addColorStop(1, '#ff7a00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y - 11); ctx.lineTo(r.x + 3.5, r.y + 4); ctx.lineTo(r.x - 3.5, r.y + 4); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPowerups() {
    for (const p of powerups) {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.good) {
        ctx.rotate(Math.sin(p.spin) * 0.3);
        ctx.shadowColor = hsl(p.def.hue, 100, 60); ctx.shadowBlur = 18;
        const g = ctx.createLinearGradient(0, -p.r, 0, p.r);
        g.addColorStop(0, hsl(p.def.hue, 100, 72)); g.addColorStop(1, hsl(p.def.hue, 95, 45));
        ctx.fillStyle = g; roundRect(-p.r, -p.r * 0.7, p.r * 2, p.r * 1.4, 7); ctx.fill();
      } else {
        // NEGATYWNY — ostrzegawczy, kolczasty, pulsujący
        const pulse = 1 + Math.sin(p.pulse) * 0.12;
        ctx.scale(pulse, pulse);
        ctx.rotate(p.spin * 0.5);
        ctx.shadowColor = '#ff2b3c'; ctx.shadowBlur = 22;
        ctx.fillStyle = '#1a0306';
        ctx.strokeStyle = '#ff2b3c'; ctx.lineWidth = 2.5;
        // gwiazda-kolce
        ctx.beginPath();
        const spikes = 8, R = p.r + 3, r2 = p.r - 3;
        for (let i = 0; i < spikes * 2; i++) {
          const ang = (i / (spikes * 2)) * TAU;
          const rr = i % 2 === 0 ? R : r2;
          ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.rotate(-p.spin * 0.5);
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = p.good ? '#fff' : '#ff6b7d';
      ctx.font = 'bold 15px Rajdhani, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.def.label, 0, 1);
      ctx.restore();
    }
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      const d = p.r * p.life * 5;
      ctx.drawImage(glowSprite(p.hue, true), p.x - d / 2, p.y - d / 2, d, d);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawFloats() {
    ctx.save();
    ctx.font = 'bold 20px Orbitron, sans-serif'; ctx.textAlign = 'center';
    for (const f of floats) {
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.shadowColor = hsl(f.hue, 100, 60); ctx.shadowBlur = 12;
      ctx.fillStyle = '#fff'; ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // Pasek aktywnych efektów (lewy dolny róg)
  const FX_META = {
    wide: ['↔', 190], slow: ['⏳', 150], sticky: ['⊕', 95], rockets: ['🚀', 205],
    fireball: ['🔥', 25], big: ['⬤', 270], magnet: ['🧲', 330], shield: ['🛡', 180], double: ['2×', 55],
    shrink: ['><', 0], speedup: ['»', 0], reverse: ['⇄', 0]
  };
  function drawModeHUD() {
    if (mode === 'classic' && !endless) return;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (timeLeft > 0) {
      const sec = Math.ceil(timeLeft / 60);
      const warn = sec <= 10;
      ctx.font = 'bold 30px Orbitron, sans-serif';
      ctx.fillStyle = warn ? '#ff5d8f' : '#fff';
      ctx.shadowColor = warn ? '#ff00e6' : T.accentColor; ctx.shadowBlur = 16;
      ctx.fillText('⏱ ' + sec, W / 2, 52);
    }
    const labels = { endless: '∞ NIEKOŃCZĄCY', timeattack: '⏱ NA CZAS', onelife: '☠ JEDNO ŻYCIE', gravity: '⬇ GRAWITACJA', challenge: '🎯 WYZWANIE' };
    if (labels[mode]) {
      ctx.font = '12px Orbitron, sans-serif';
      ctx.fillStyle = 'rgba(185,199,255,0.7)'; ctx.shadowBlur = 0;
      ctx.fillText(labels[mode], W / 2, timeLeft > 0 ? 74 : 50);
    }
    ctx.restore();
  }
  function drawActiveFX() {
    let x = 14;
    const y = H - 26;
    for (const k in FX_META) {
      if (FX[k] <= 0) continue;
      const bad = (k === 'shrink' || k === 'speedup' || k === 'reverse');
      const [icon, hue] = FX_META[k];
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = bad ? 'rgba(40,4,8,0.7)' : 'rgba(8,10,30,0.6)';
      roundRect(x, y, 30, 18, 5); ctx.fill();
      ctx.strokeStyle = bad ? '#ff2b3c' : hsl(hue, 90, 60); ctx.lineWidth = 1;
      roundRect(x, y, 30, 18, 5); ctx.stroke();
      // pasek czasu
      const frac = clamp(FX[k] / 780, 0, 1);
      ctx.fillStyle = bad ? '#ff2b3c' : hsl(hue, 95, 60);
      ctx.fillRect(x + 2, y + 15, 26 * frac, 2);
      ctx.fillStyle = '#fff'; ctx.font = '11px Rajdhani, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(icon, x + 15, y + 8);
      ctx.restore();
      x += 36;
    }
  }

  function drawReadyHint(time) {
    const a = 0.5 + Math.sin(time * 0.005) * 0.4;
    ctx.save();
    ctx.globalAlpha = a; ctx.fillStyle = T.ball[1];
    ctx.font = 'bold 18px Orbitron, sans-serif'; ctx.textAlign = 'center';
    ctx.shadowColor = T.accentColor; ctx.shadowBlur = 14;
    ctx.fillText('SPACJA / KLIK — WYSTRZEL', W / 2, paddle.y - 60);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r, c = ctx) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // ============================================================
  //  Pętla główna
  // ============================================================
  let last = performance.now();
  function loop(now) {
    if (state === State.PLAYING) quality.sample(now - last);
    let dt = (now - last) / 16.667; last = now;
    dt = Math.min(dt, 2.5);
    zoom += (1 - zoom) * 0.18; // wygaszanie "punch zoom"
    if (hitStop > 0) { hitStop -= dt; render(now, dt); requestAnimationFrame(loop); return; }
    if (state === State.LEVELCLEAR) {
      levelClearTimer -= dt; updateParticles(dt);
      if (levelClearTimer <= 0) nextLevel();
    } else if (state !== State.PAUSED) {
      update(dt);
    }
    render(now, dt);
    requestAnimationFrame(loop);
  }

  // init
  onBossDefeated = () => { stats.bosses++; bumpStats(); };
  $musicBtn.classList.add('off');
  $musicBtn.textContent = '🎵 MUZYKA (off)';
  applyTheme(themeKey);
  checkAchievements();            // odblokuj zaległe na bazie zapisanych statystyk
  showPanels();                   // pokaż TOP10 / osiągnięcia na ekranie startowym
  updateHUD();
  requestAnimationFrame(loop);
})();
