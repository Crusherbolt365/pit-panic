'use strict';
/*
 * Pit Panic — a 90-second booth mini-game.
 * Pure logic core (Node-requireable) + browser shell, guarded at the bottom.
 * All names, art and assets are original. No external requests.
 */

/* ---------------- deterministic RNG ---------------- */
function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- constants ---------------- */
const GAME_SECONDS = 90;
const PADS = [
  { id: 0, name: 'West Vault', short: 'West', x: 0.18, y: 0.34, color: '#2fbfa5' },
  { id: 1, name: 'Mid Relay', short: 'Mid', x: 0.50, y: 0.24, color: '#f2b33d' },
  { id: 2, name: 'East Vault', short: 'East', x: 0.82, y: 0.34, color: '#ef7d54' },
];
const HOME = { x: 0.50, y: 0.82 };
const UPGRADES = [
  { id: 'swift', name: 'Swift boots', text: 'Squad moves 35% faster and captures 15% quicker' },
  { id: 'cool', name: 'Cool heads', text: 'Ability cooldowns recharge 35% faster' },
  { id: 'loud', name: 'Loud crowd', text: 'Hype gains rise 60% and Fever lasts 11 seconds' },
];
const ABILITIES = {
  Q: { name: 'Rally', cooldown: 12, text: 'Speed and capture surge for 5s' },
  W: { name: 'Flash play', cooldown: 18, text: '+35 capture on the most urgent pad' },
  E: { name: 'Crowd surge', cooldown: 6, text: 'Spend 40 hype, clear contesters' },
};

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/* Escalation curves — pure functions of elapsed seconds, unit-tested. */
function spawnIntervalAt(t) { return clamp(7.5 - t * 0.045, 3.6, 7.5); }
function maxConcurrentAt(t) { return t < 28 ? 2 : 3; }
function enemyDelayAt(t) { return clamp(5.0 - t * 0.028, 2.4, 5.0); }
function enemyCapAt(t) { return t < 25 ? 1 : (t < 55 ? 2 : 3); }
function enemyDrainAt(t) { return clamp(6.0 + t * 0.05, 6.0, 10.5); }
function objectiveWindowAt(t) { return clamp(17 - t * 0.045, 12.5, 17); }

function gradeForScore(score, won) {
  if (!won) return 'D';
  if (score >= 3600) return 'S';
  if (score >= 2600) return 'A';
  if (score >= 1600) return 'B';
  return 'C';
}
function comboMultiplier(combo) { return combo <= 0 ? 1 : Math.min(1 + 0.2 * (combo - 1), 2.5); }

/* ---------------- state ---------------- */
function createGame(opts) {
  opts = opts || {};
  const rng = opts.rng || mulberry32(opts.seed == null ? (Math.random() * 1e9) | 0 : opts.seed);
  const squad = [];
  for (let i = 0; i < 5; i++) {
    squad.push({
      id: i,
      x: HOME.x + (i - 2) * 0.04, y: HOME.y + (i % 2) * 0.03,
      tx: HOME.x + (i - 2) * 0.04, ty: HOME.y + (i % 2) * 0.03,
      pad: -1, // -1 = home / holding
    });
  }
  return {
    rng: rng,
    phase: 'playing', // playing | upgrade | won | lost
    paused: false,
    elapsed: 0,
    timeLeft: GAME_SECONDS,
    score: 0,
    gold: 0,
    integrity: 100,
    hype: 0,
    fever: 0, // seconds remaining
    feverDuration: 8,
    combo: 0,
    bestCombo: 0,
    lastCaptureAt: -99,
    captures: 0,
    losses: 0,
    callsTotal: 0,
    callsUseful: 0,
    squad: squad,
    objectives: [], // {pad, progress, window, age, enemies, enemyTimer, value}
    spawnTimer: 0.4,
    cooldowns: { Q: 0, W: 0, E: 0 },
    rally: 0,
    lastCalledPad: -1,
    upgradesTaken: [],
    upgradeAt: [30, 60],
    mods: { speed: 1, capture: 1, cooldown: 1, hypeGain: 1 },
    events: [],
    hint: 'Tap a glowing pad, or press 1, 2, 3, to send your squad',
  };
}

function emit(state, type, data) {
  const e = { type: type, at: state.elapsed };
  if (data) for (const k in data) e[k] = data[k];
  state.events.push(e);
}

function objectiveOnPad(state, pad) {
  for (const o of state.objectives) if (o.pad === pad) return o;
  return null;
}
function squadOnPad(state, pad) {
  let n = 0;
  for (const s of state.squad) if (s.pad === pad && arrived(s)) n++;
  return n;
}
function arrived(s) { return Math.hypot(s.tx - s.x, s.ty - s.y) < 0.012; }

function slotFor(pad, index) {
  const p = PADS[pad];
  const a = (index / 5) * Math.PI * 2 - Math.PI / 2;
  return { x: p.x + Math.cos(a) * 0.055, y: p.y + Math.sin(a) * 0.075 };
}
function homeSlot(index) {
  return { x: HOME.x + (index - 2) * 0.04, y: HOME.y + (index % 2) * 0.03 };
}

function spawnObjective(state) {
  const free = PADS.filter(p => !objectiveOnPad(state, p.id));
  if (!free.length) return null;
  const pad = free[Math.floor(state.rng() * free.length)].id;
  const window = objectiveWindowAt(state.elapsed);
  const o = {
    pad: pad,
    progress: 25,
    window: window,
    age: 0,
    enemies: 0,
    enemyTimer: enemyDelayAt(state.elapsed),
    value: 80 + Math.round(state.elapsed * 0.5),
  };
  state.objectives.push(o);
  emit(state, 'spawn', { pad: pad, x: PADS[pad].x, y: PADS[pad].y });
  return o;
}

/* Send up to two squad members to a pad. Returns how many were sent. */
function callObjective(state, pad) {
  if (state.phase !== 'playing' || state.paused) return 0;
  if (pad < 0 || pad > 2) return 0;
  state.callsTotal++;
  state.lastCalledPad = pad;
  if (objectiveOnPad(state, pad)) state.callsUseful++;
  const candidates = state.squad
    .filter(s => s.pad !== pad)
    .sort((a, b) => {
      // Prefer idle/home members, then nearest.
      const ah = a.pad === -1 ? 0 : 1, bh = b.pad === -1 ? 0 : 1;
      if (ah !== bh) return ah - bh;
      const da = Math.hypot(a.x - PADS[pad].x, a.y - PADS[pad].y);
      const db = Math.hypot(b.x - PADS[pad].x, b.y - PADS[pad].y);
      return da - db;
    });
  const already = state.squad.filter(s => s.pad === pad).length;
  const want = Math.min(2, 5 - already, candidates.length);
  let sent = 0;
  for (let i = 0; i < want; i++) {
    const s = candidates[i];
    s.pad = pad;
    const slot = slotFor(pad, already + i);
    s.tx = slot.x; s.ty = slot.y;
    sent++;
  }
  if (sent > 0) emit(state, 'call', { pad: pad, sent: sent, x: PADS[pad].x, y: PADS[pad].y });
  return sent;
}

function sendHome(state, pad) {
  for (const s of state.squad) {
    if (s.pad === pad) {
      s.pad = -1;
      const h = homeSlot(s.id);
      s.tx = h.x; s.ty = h.y;
    }
  }
}

function addHype(state, amount) {
  if (state.fever > 0) return;
  state.hype = clamp(state.hype + amount * state.mods.hypeGain, 0, 100);
  if (state.hype >= 100) {
    state.hype = 100;
    state.fever = state.feverDuration;
    emit(state, 'fever', {});
  }
}

function resolveCapture(state, o) {
  state.captures++;
  if (state.elapsed - state.lastCaptureAt <= 12) state.combo++;
  else state.combo = 1;
  state.lastCaptureAt = state.elapsed;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  const timeBonus = Math.round(Math.max(0, o.window - o.age) * 2);
  const feverMult = state.fever > 0 ? 2 : 1;
  const gained = Math.round((o.value + timeBonus) * comboMultiplier(state.combo) * feverMult);
  state.score += gained;
  state.gold += gained;
  state.integrity = clamp(state.integrity + 3, 0, 100);
  emit(state, 'capture', { pad: o.pad, gained: gained, combo: state.combo, x: PADS[o.pad].x, y: PADS[o.pad].y });
  addHype(state, 14);
  sendHome(state, o.pad);
}

function resolveLoss(state, o, reason) {
  state.losses++;
  state.combo = 0;
  const damage = reason === 'drained' ? 12 : 10;
  state.integrity = clamp(state.integrity - damage, 0, 100);
  state.hype = clamp(state.hype - 15, 0, 100);
  emit(state, 'lost-objective', { pad: o.pad, damage: damage, reason: reason, x: PADS[o.pad].x, y: PADS[o.pad].y });
  sendHome(state, o.pad);
  if (state.integrity <= 0) endGame(state, false);
}

function endGame(state, won) {
  if (state.phase === 'won' || state.phase === 'lost') return;
  state.phase = won ? 'won' : 'lost';
  emit(state, 'end', { won: won, score: state.score, grade: gradeForScore(state.score, won) });
}

function useAbility(state, key) {
  if (state.phase !== 'playing' || state.paused) return false;
  key = String(key).toUpperCase();
  if (!ABILITIES[key] || state.cooldowns[key] > 0) return false;
  if (key === 'Q') {
    state.rally = 5;
  } else if (key === 'W') {
    if (!state.objectives.length) return false;
    // Most urgent = least time left, tie-break lowest progress.
    const o = state.objectives.slice().sort((a, b) =>
      ((a.window - a.age) - (b.window - b.age)) || (a.progress - b.progress))[0];
    o.progress = clamp(o.progress + 35, 0, 100);
    emit(state, 'flash', { pad: o.pad, x: PADS[o.pad].x, y: PADS[o.pad].y });
    if (o.progress >= 100) {
      state.objectives = state.objectives.filter(x => x !== o);
      resolveCapture(state, o);
    }
  } else if (key === 'E') {
    if (state.fever > 0 || state.hype < 40) return false;
    state.hype -= 40;
    let cleared = 0;
    for (const o of state.objectives) { cleared += o.enemies; o.enemies = 0; o.enemyTimer = Math.max(o.enemyTimer, 3); }
    emit(state, 'surge', { cleared: cleared });
  }
  state.cooldowns[key] = ABILITIES[key].cooldown * state.mods.cooldown;
  emit(state, 'ability', { key: key });
  return true;
}

function chooseUpgrade(state, index) {
  if (state.phase !== 'upgrade') return false;
  const up = UPGRADES[index];
  if (!up) return false;
  if (up.id === 'swift') { state.mods.speed *= 1.35; state.mods.capture *= 1.15; }
  if (up.id === 'cool') { state.mods.cooldown *= 0.65; }
  if (up.id === 'loud') { state.mods.hypeGain *= 1.6; state.feverDuration = 11; }
  state.upgradesTaken.push(up.id);
  state.phase = 'playing';
  emit(state, 'upgrade', { id: up.id, name: up.name });
  return true;
}

/* One fixed logic step. dt in seconds (browser feeds 1/60). */
function step(state, dt) {
  if (state.paused) return state;
  if (state.phase === 'upgrade') {
    // Booth safety: an unattended upgrade screen auto-picks after 12s.
    state.upgradeWait = (state.upgradeWait || 0) + dt;
    if (state.upgradeWait >= 12) { state.upgradeWait = 0; chooseUpgrade(state, 0); }
    return state;
  }
  if (state.phase !== 'playing') return state;
  state.elapsed += dt;
  state.timeLeft = Math.max(0, GAME_SECONDS - state.elapsed);

  for (const k in state.cooldowns) state.cooldowns[k] = Math.max(0, state.cooldowns[k] - dt);
  if (state.rally > 0) state.rally = Math.max(0, state.rally - dt);
  if (state.fever > 0) {
    state.fever = Math.max(0, state.fever - dt);
    state.hype = clamp((state.fever / state.feverDuration) * 100, 0, 100);
    if (state.fever === 0) { state.hype = 35; emit(state, 'fever-end', {}); }
  } else if (state.elapsed - state.lastCaptureAt > 3) {
    state.hype = clamp(state.hype - 3.0 * dt, 0, 100);
  }

  // Upgrades pause the clock briefly at 30s and 60s.
  if (state.upgradeAt.length && state.elapsed >= state.upgradeAt[0]) {
    state.upgradeAt.shift();
    state.phase = 'upgrade';
    emit(state, 'upgrade-offer', {});
    return state;
  }

  // Spawning
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    if (state.objectives.length < maxConcurrentAt(state.elapsed)) spawnObjective(state);
    state.spawnTimer = spawnIntervalAt(state.elapsed) * (0.85 + state.rng() * 0.3);
  }

  // Squad movement
  const speed = 0.30 * state.mods.speed * (state.rally > 0 ? 1.8 : 1);
  for (const s of state.squad) {
    const dx = s.tx - s.x, dy = s.ty - s.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.001) {
      const move = Math.min(d, speed * dt);
      s.x += (dx / d) * move; s.y += (dy / d) * move;
    }
  }

  // Objectives
  const captureRate = 7.5 * state.mods.capture * (state.rally > 0 ? 1.5 : 1);
  const finished = [];
  for (const o of state.objectives) {
    o.age += dt;
    o.enemyTimer -= dt;
    if (o.enemyTimer <= 0 && o.enemies < enemyCapAt(state.elapsed)) {
      o.enemies++;
      o.enemyTimer = enemyDelayAt(state.elapsed) * 0.9;
      emit(state, 'enemy', { pad: o.pad, enemies: o.enemies, x: PADS[o.pad].x, y: PADS[o.pad].y });
    }
    const friends = squadOnPad(state, o.pad);
    o.progress += (friends * captureRate - o.enemies * enemyDrainAt(state.elapsed)) * dt;
    if (o.progress >= 100) finished.push({ o: o, kind: 'capture' });
    else if (o.progress <= 0 && o.age > 2) finished.push({ o: o, kind: 'drained' });
    else if (o.age >= o.window) finished.push({ o: o, kind: 'expired' });
    o.progress = clamp(o.progress, 0, 100);
  }
  for (const f of finished) {
    state.objectives = state.objectives.filter(x => x !== f.o);
    if (f.kind === 'capture') resolveCapture(state, f.o);
    else resolveLoss(state, f.o, f.kind);
    if (state.phase !== 'playing') return state;
  }

  if (state.elapsed >= GAME_SECONDS) endGame(state, state.integrity > 0);
  return state;
}

function accuracy(state) {
  return state.callsTotal === 0 ? 100 : Math.round((state.callsUseful / state.callsTotal) * 100);
}

const Core = {
  GAME_SECONDS, PADS, HOME, UPGRADES, ABILITIES,
  mulberry32, createGame, step, callObjective, useAbility, chooseUpgrade,
  spawnObjective, objectiveOnPad, squadOnPad, addHype, gradeForScore,
  comboMultiplier, accuracy, spawnIntervalAt, maxConcurrentAt,
  enemyDelayAt, enemyCapAt, enemyDrainAt, objectiveWindowAt, clamp,
};
if (typeof module !== 'undefined' && module.exports) module.exports = Core;

/* ===================================================================== */
/* Browser shell — everything below is guarded and never runs in Node.   */
/* ===================================================================== */
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const canvas = $('arena'), ctx = canvas.getContext('2d');
  let state = null;
  let screen = 'menu'; // menu | playing | results
  let muted = false;
  let audioCtx = null;
  let particles = [], floaters = [];
  let crowdPhase = 0;
  let lastTs = 0, acc = 0;
  const STEP = 1 / 60;
  let savedThisRun = false;

  /* ---------- audio: tiny oscillator bleeps, created on first input ---------- */
  function beep(freq, dur, type, gain) {
    if (muted) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.05, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (dur || 0.12));
      o.connect(g).connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + (dur || 0.12));
    } catch (e) { /* audio is optional */ }
  }
  const sounds = {
    call: () => beep(520, 0.07, 'triangle', 0.04),
    spawn: () => beep(740, 0.09, 'sine', 0.035),
    capture: c => { beep(660, 0.1, 'triangle', 0.06); setTimeout(() => beep(880 + c * 40, 0.14, 'triangle', 0.06), 70); },
    lost: () => beep(180, 0.25, 'sawtooth', 0.045),
    fever: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.16, 'triangle', 0.06), i * 80)),
    ability: () => beep(440, 0.1, 'square', 0.03),
    end: won => (won ? [523, 659, 784] : [392, 330, 262]).forEach((f, i) => setTimeout(() => beep(f, 0.22, 'triangle', 0.06), i * 140)),
  };

  /* ---------- leaderboard (localStorage, offline, booth-ready) ---------- */
  const LB_KEY = 'pitpanic.leaderboard.v1';
  function loadBoard() {
    try { return JSON.parse(localStorage.getItem(LB_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveScore(name, score, grade) {
    const board = loadBoard();
    board.push({ name: (name || 'Player').slice(0, 14), score: score, grade: grade, date: new Date().toISOString().slice(0, 10) });
    board.sort((a, b) => b.score - a.score);
    const top = board.slice(0, 5);
    try { localStorage.setItem(LB_KEY, JSON.stringify(top)); } catch (e) { /* private mode */ }
    return top;
  }
  function renderBoard(el) {
    const board = loadBoard();
    if (!board.length) { el.innerHTML = '<li class="lb-empty">No scores yet. First run sets the bar</li>'; return; }
    el.innerHTML = board.map((r, i) =>
      '<li><span class="lb-rank">' + (i + 1) + '</span><span class="lb-name">' +
      escapeHtml(r.name) + '</span><span class="lb-grade">' + r.grade + '</span>' +
      '<span class="lb-score">' + r.score.toLocaleString('en-US') + '</span></li>').join('');
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- screens ---------- */
  function show(id) {
    ['menuScreen', 'pauseScreen', 'upgradeScreen', 'resultsScreen'].forEach(s => {
      $(s).classList.toggle('visible', s === id);
    });
  }
  function startGame() {
    state = createGame({});
    particles = []; floaters = []; savedThisRun = false;
    screen = 'playing';
    show(null);
    $('hint').textContent = state.hint;
    $('hint').classList.add('visible');
    setTimeout(() => $('hint').classList.remove('visible'), 5200);
    beep(587, 0.1, 'triangle', 0.05);
    updateHud();
  }
  function finishGame() {
    screen = 'results';
    const won = state.phase === 'won';
    const grade = gradeForScore(state.score, won);
    $('resultTitle').textContent = won ? 'Arena held' : 'Arena lost';
    $('resultSub').textContent = won
      ? 'You called the full 90 seconds and kept the building standing'
      : 'Integrity hit zero with ' + Math.ceil(state.timeLeft) + 's still on the clock';
    $('resultGrade').textContent = grade;
    $('resultScore').textContent = state.score.toLocaleString('en-US');
    $('statCaptures').textContent = state.captures;
    $('statCombo').textContent = 'x' + comboMultiplier(state.bestCombo).toFixed(2).replace(/0$/, '') + ' · ' + state.bestCombo;
    $('statAccuracy').textContent = accuracy(state) + '%';
    $('statIntegrity').textContent = Math.round(state.integrity);
    $('nameRow').style.display = '';
    renderBoard($('resultBoard'));
    show('resultsScreen');
    sounds.end(won);
  }

  /* ---------- events -> juice ---------- */
  function drainEvents() {
    if (!state) return;
    for (const e of state.events) {
      if (e.type === 'capture') {
        sounds.capture(e.combo);
        burst(e.x, e.y, PADS[e.pad].color, 22);
        floaters.push({ x: e.x, y: e.y + 0.21, text: '+' + e.gained, color: '#f5f2ea', life: 1.1, big: true });
        if (e.combo >= 2) { floaters = floaters.filter(f => !f.combo); floaters.push({ combo: true, x: 0.5, y: 0.58, text: 'Combo x' + comboMultiplier(e.combo).toFixed(2).replace(/0$/, ''), color: '#f2b33d', life: 1.0, big: false }); }
      } else if (e.type === 'lost-objective') {
        sounds.lost();
        burst(e.x, e.y, '#c94f42', 16);
        floaters.push({ x: e.x, y: e.y + 0.21, text: '-' + e.damage + ' integrity', color: '#e88a7d', life: 1.2, big: false });
      } else if (e.type === 'spawn') {
        sounds.spawn();
      } else if (e.type === 'call') { sounds.call(); $('hint').classList.remove('visible'); }
      else if (e.type === 'fever') {
        sounds.fever();
        floaters.push({ x: 0.5, y: 0.46, text: 'Fever — double score', color: '#f2b33d', life: 1.6, big: true });
      } else if (e.type === 'ability' || e.type === 'flash' || e.type === 'surge') sounds.ability();
      else if (e.type === 'upgrade-offer') showUpgrade();
      else if (e.type === 'end') finishGame();
    }
    state.events.length = 0;
  }
  function burst(x, y, color, n) {
    if (particles.length > 140) particles.splice(0, particles.length - 140);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 0.08 + Math.random() * 0.22;
      particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.05, life: 0.5 + Math.random() * 0.5, color: color });
    }
  }

  function showUpgrade() {
    $('upgradeCards').innerHTML = UPGRADES.map((u, i) =>
      '<button class="upgrade-card" data-up="' + i + '"><span class="keycap">' + (i + 1) + '</span>' +
      '<span class="upgrade-name">' + u.name + '</span><span class="upgrade-text">' + u.text + '</span></button>').join('');
    document.querySelectorAll('.upgrade-card').forEach(b => {
      b.addEventListener('click', () => pickUpgrade(+b.dataset.up));
    });
    show('upgradeScreen');
  }
  function pickUpgrade(i) {
    if (state && chooseUpgrade(state, i)) { show(null); beep(784, 0.12, 'triangle', 0.05); }
  }

  /* ---------- HUD ---------- */
  function fmtClock(s) {
    s = Math.max(0, Math.ceil(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function updateHud() {
    if (!state) return;
    $('hudClock').textContent = fmtClock(state.timeLeft);
    $('hudClock').classList.toggle('urgent', state.timeLeft <= 10 && screen === 'playing');
    $('hudScore').textContent = state.score.toLocaleString('en-US');
    $('hudCombo').textContent = state.combo > 1 ? 'x' + comboMultiplier(state.combo).toFixed(2).replace(/0$/, '') : '—';
    $('integrityFill').style.width = state.integrity + '%';
    $('integrityFill').classList.toggle('low', state.integrity <= 30);
    $('hudIntegrity').textContent = Math.round(state.integrity);
    $('hypeFill').style.width = state.hype + '%';
    $('hypeWrap').classList.toggle('fever', state.fever > 0);
    $('hudHypeLabel').textContent = state.fever > 0 ? 'Fever ' + state.fever.toFixed(1) + 's' : 'Hype';
    for (const k of ['Q', 'W', 'E']) {
      const el = $('ability' + k);
      const cd = state.cooldowns[k];
      el.classList.toggle('cooling', cd > 0);
      el.querySelector('.cd-fill').style.width = (cd > 0 ? (1 - cd / (ABILITIES[k].cooldown * state.mods.cooldown)) * 100 : 100) + '%';
      el.querySelector('.cd-text').textContent = cd > 0 ? cd.toFixed(0) : '';
      if (k === 'E') el.classList.toggle('unaffordable', state.hype < 40 || state.fever > 0);
    }
    document.body.classList.toggle('fever-mode', state.fever > 0 && screen === 'playing');
  }

  /* ---------- rendering ---------- */
  function resize() {
    const wrap = $('stage');
    const r = wrap.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    canvas.style.width = r.width + 'px';
    canvas.style.height = r.height + 'px';
  }
  window.addEventListener('resize', resize);

  function draw(now) {
    const W = canvas.width, H = canvas.height;
    if (!W || !H) return;
    const X = v => v * W, Y = v => v * H;
    const fever = state && state.fever > 0 && screen === 'playing';

    // Arena floor: deep slate-green, quiet lane geometry. This is the one rich moment.
    ctx.fillStyle = '#17231f';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(245,242,234,0.07)';
    ctx.lineWidth = Math.max(1, W * 0.0015);
    for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(X(i / 6), 0); ctx.lineTo(X(i / 6), H); ctx.stroke(); }
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, Y(i / 4)); ctx.lineTo(W, Y(i / 4)); ctx.stroke(); }
    // Lanes from home to each pad
    ctx.strokeStyle = 'rgba(245,242,234,0.13)';
    ctx.lineWidth = Math.max(2, W * 0.004);
    for (const p of PADS) {
      ctx.beginPath();
      ctx.moveTo(X(HOME.x), Y(HOME.y));
      ctx.quadraticCurveTo(X((HOME.x + p.x) / 2), Y(0.62), X(p.x), Y(p.y));
      ctx.stroke();
    }
    // Crowd rim: dots along the top edge, bounce harder in Fever.
    crowdPhase += fever ? 0.25 : 0.05;
    const crowdN = Math.floor(W / 26);
    for (let i = 0; i < crowdN; i++) {
      const cx = (i + 0.5) / crowdN;
      const bounce = Math.abs(Math.sin(crowdPhase + i * 1.7)) * (fever ? 0.016 : 0.005);
      ctx.fillStyle = i % 5 === 0 ? 'rgba(242,179,61,0.85)' : 'rgba(245,242,234,0.35)';
      ctx.beginPath(); ctx.arc(X(cx), Y(0.035 - bounce), Math.max(2, W * 0.0035), 0, Math.PI * 2); ctx.fill();
    }

    // Centre marking
    ctx.strokeStyle = 'rgba(245,242,234,0.10)';
    ctx.lineWidth = Math.max(1.5, W * 0.002);
    ctx.beginPath(); ctx.arc(X(0.5), Y(0.58), Math.min(W, H) * 0.09, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(X(0.5), Y(0.58), Math.min(W, H) * 0.012, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(245,242,234,0.16)'; ctx.fill();

    // Home base
    ctx.strokeStyle = 'rgba(245,242,234,0.35)';
    ctx.lineWidth = Math.max(1.5, W * 0.002);
    ctx.beginPath(); ctx.ellipse(X(HOME.x), Y(HOME.y), X(0.115), Y(0.07), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(245,242,234,0.55)';
    ctx.font = '500 ' + Math.max(11, W * 0.013) + 'px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('squad', X(HOME.x), Y(HOME.y + 0.105));

    // Pads
    for (const p of PADS) {
      const o = state ? objectiveOnPad(state, p.id) : null;
      const R = Math.min(W, H) * 0.115;
      ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), R, 0, Math.PI * 2);
      ctx.fillStyle = o ? 'rgba(245,242,234,0.06)' : 'rgba(245,242,234,0.025)';
      ctx.fill();
      ctx.strokeStyle = o ? p.color : 'rgba(245,242,234,0.22)';
      ctx.lineWidth = Math.max(2, W * 0.003);
      ctx.stroke();
      if (o) {
        // Capture ring
        ctx.beginPath();
        ctx.arc(X(p.x), Y(p.y), R, -Math.PI / 2, -Math.PI / 2 + (o.progress / 100) * Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(5, W * 0.008);
        ctx.stroke();
        // Countdown bar under the pad
        const frac = clamp(1 - o.age / o.window, 0, 1);
        ctx.fillStyle = 'rgba(245,242,234,0.18)';
        ctx.fillRect(X(p.x) - R, Y(p.y) + R + H * 0.018, R * 2, Math.max(3, H * 0.008));
        ctx.fillStyle = frac < 0.3 ? '#c94f42' : p.color;
        ctx.fillRect(X(p.x) - R, Y(p.y) + R + H * 0.018, R * 2 * frac, Math.max(3, H * 0.008));
        // Enemies: dark red triangles on the far side
        for (let i = 0; i < o.enemies; i++) {
          const a = -Math.PI / 2 + (i - (o.enemies - 1) / 2) * 0.55;
          const ex = X(p.x) + Math.cos(a) * R * 0.72, ey = Y(p.y) + Math.sin(a) * R * 0.72;
          const s = Math.max(7, W * 0.011);
          ctx.fillStyle = '#c94f42';
          ctx.beginPath();
          ctx.moveTo(ex, ey + s); ctx.lineTo(ex - s * 0.85, ey - s * 0.7); ctx.lineTo(ex + s * 0.85, ey - s * 0.7);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = '#f5f2ea';
        ctx.font = '600 ' + Math.max(13, W * 0.02) + 'px ui-monospace, Menlo, monospace';
        ctx.fillText(Math.round(o.progress) + '%', X(p.x), Y(p.y) + Math.max(4, W * 0.007));
      }
      // Pad label + key
      ctx.fillStyle = o ? '#f5f2ea' : 'rgba(245,242,234,0.5)';
      ctx.font = '500 ' + Math.max(12, W * 0.015) + 'px system-ui, sans-serif';
      ctx.fillText(p.name, X(p.x), Y(p.y) - R - H * 0.028);
      const kw = Math.max(18, W * 0.024);
      ctx.fillStyle = o ? p.color : 'rgba(245,242,234,0.16)';
      roundRect(X(p.x) - kw / 2, Y(p.y) - R - H * 0.028 - kw - 24, kw, kw, 5);
      ctx.fill();
      ctx.fillStyle = o ? '#17231f' : 'rgba(245,242,234,0.7)';
      ctx.font = '600 ' + Math.max(11, W * 0.014) + 'px ui-monospace, Menlo, monospace';
      ctx.fillText(String(p.id + 1), X(p.x), Y(p.y) - R - H * 0.028 - kw / 2 - 18 + Math.max(4, W * 0.005));
    }

    // Squad tokens
    if (state) {
      for (const s of state.squad) {
        const r = Math.max(9, Math.min(W, H) * 0.026);
        ctx.beginPath(); ctx.arc(X(s.x), Y(s.y), r, 0, Math.PI * 2);
        ctx.fillStyle = '#f5f2ea'; ctx.fill();
        ctx.strokeStyle = state.rally > 0 ? '#f2b33d' : '#2fbfa5';
        ctx.lineWidth = Math.max(2.5, W * 0.004); ctx.stroke();
        ctx.fillStyle = '#17231f';
        ctx.font = '600 ' + Math.max(10, r * 0.95) + 'px ui-monospace, Menlo, monospace';
        ctx.fillText(String(s.id + 1), X(s.x), Y(s.y) + r * 0.36);
      }
    }

    // Particles + floaters
    particles = particles.filter(pt => pt.life > 0);
    for (const pt of particles) {
      pt.life -= 1 / 60; pt.x += pt.vx / 60; pt.y += pt.vy / 60; pt.vy += 0.25 / 60;
      ctx.globalAlpha = clamp(pt.life * 1.6, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(X(pt.x), Y(pt.y), Math.max(2, W * 0.004), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    floaters = floaters.filter(f => f.life > 0);
    for (const f of floaters) {
      f.life -= 1 / 60; f.y -= 0.028 / 60;
      ctx.globalAlpha = clamp(f.life * 1.4, 0, 1);
      ctx.fillStyle = f.color;
      ctx.font = '600 ' + (f.big ? Math.max(20, W * 0.03) : Math.max(13, W * 0.017)) + 'px ui-monospace, Menlo, monospace';
      ctx.fillText(f.text, X(f.x), Y(f.y));
    }
    ctx.globalAlpha = 1;

    if (fever) {
      ctx.strokeStyle = '#f2b33d';
      ctx.lineWidth = Math.max(4, W * 0.006);
      ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth);
    }
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------- main loop: fixed timestep logic, rAF render ---------- */
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!lastTs) lastTs = ts;
    let frame = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    if (screen === 'playing' && state && !state.paused) {
      acc += frame;
      while (acc >= STEP) { step(state, STEP); acc -= STEP; }
      drainEvents();
      updateHud();
    }
    draw(ts);
  }

  /* ---------- input ---------- */
  function padAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const nx = (clientX - r.left) / r.width, ny = (clientY - r.top) / r.height;
    let best = -1, bestD = 0.19;
    for (const p of PADS) {
      const d = Math.hypot(nx - p.x, (ny - p.y) * (r.height / r.width));
      if (d < bestD) { bestD = d; best = p.id; }
    }
    return best;
  }
  canvas.addEventListener('pointerdown', e => {
    if (screen !== 'playing' || !state) return;
    const pad = padAt(e.clientX, e.clientY);
    if (pad >= 0) { callObjective(state, pad); drainEvents(); }
  });
  document.querySelectorAll('[data-pad]').forEach(b => {
    b.addEventListener('click', () => {
      if (screen === 'playing' && state) { callObjective(state, +b.dataset.pad); drainEvents(); }
    });
  });
  for (const k of ['Q', 'W', 'E']) {
    $('ability' + k).addEventListener('click', () => {
      if (screen === 'playing' && state) { useAbility(state, k); drainEvents(); updateHud(); }
    });
  }
  function togglePause() {
    if (screen !== 'playing' || !state || state.phase !== 'playing') return;
    state.paused = !state.paused;
    show(state.paused ? 'pauseScreen' : null);
  }
  function toggleMute() {
    muted = !muted;
    $('muteBtn').textContent = muted ? 'Sound off' : 'Sound on';
    $('muteBtn').setAttribute('aria-pressed', String(muted));
  }
  document.addEventListener('keydown', e => {
    const key = e.key.toLowerCase();
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      if (key === 'enter' && screen === 'results') $('saveScoreBtn').click();
      return;
    }
    if (key === 'm') { toggleMute(); return; }
    if (screen === 'menu' && (key === 'enter' || key === ' ')) { e.preventDefault(); startGame(); return; }
    if (screen === 'results' && key === 'enter') { startGame(); return; }
    if (screen !== 'playing' || !state) return;
    if (state.phase === 'upgrade' && ['1', '2', '3'].includes(key)) { pickUpgrade(+key - 1); return; }
    if (key === 'p' || key === 'escape') { togglePause(); return; }
    if (state.paused) return;
    if (['1', '2', '3'].includes(key)) { callObjective(state, +key - 1); drainEvents(); }
    else if (['q', 'w', 'e'].includes(key)) { useAbility(state, key.toUpperCase()); drainEvents(); updateHud(); }
  });
  $('startBtn').addEventListener('click', startGame);
  $('againBtn').addEventListener('click', startGame);
  $('resumeBtn').addEventListener('click', togglePause);
  $('restartBtn').addEventListener('click', startGame);
  $('pauseBtn').addEventListener('click', togglePause);
  $('muteBtn').addEventListener('click', toggleMute);
  $('menuBtn').addEventListener('click', () => {
    screen = 'menu'; state = null;
    renderBoard($('menuBoard'));
    show('menuScreen');
  });
  $('saveScoreBtn').addEventListener('click', () => {
    if (!state || savedThisRun) return;
    savedThisRun = true;
    const won = state.phase === 'won';
    saveScore($('nameInput').value.trim() || 'Player', state.score, gradeForScore(state.score, won));
    $('nameRow').style.display = 'none';
    renderBoard($('resultBoard'));
    beep(880, 0.12, 'triangle', 0.05);
  });

  /* ---------- shareable score card (canvas -> PNG download) ---------- */
  $('cardBtn').addEventListener('click', () => {
    if (!state) return;
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 630;
    const g = c.getContext('2d');
    const won = state.phase === 'won';
    g.fillStyle = '#17231f'; g.fillRect(0, 0, 1200, 630);
    g.fillStyle = '#f2b33d'; g.fillRect(0, 0, 1200, 10);
    for (const p of PADS) {
      g.beginPath(); g.arc(120 + p.x * 960, 150 + p.y * 320, 74, 0, Math.PI * 2);
      g.strokeStyle = p.color; g.lineWidth = 6; g.stroke();
      g.fillStyle = 'rgba(245,242,234,0.75)';
      g.font = '500 26px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText(p.name, 120 + p.x * 960, 150 + p.y * 320 - 96);
    }
    g.fillStyle = '#f5f2ea'; g.textAlign = 'left';
    g.font = '600 64px system-ui, sans-serif';
    g.fillText('Pit Panic', 64, 110);
    g.font = '400 30px system-ui, sans-serif';
    g.fillStyle = 'rgba(245,242,234,0.75)';
    g.fillText(won ? 'Arena held for the full 90 seconds' : 'The arena fell, the crowd remembers', 64, 158);
    g.fillStyle = '#f2b33d';
    g.font = '600 150px ui-monospace, Menlo, monospace';
    g.fillText(gradeForScore(state.score, won), 64, 560);
    g.fillStyle = '#f5f2ea';
    g.font = '600 84px ui-monospace, Menlo, monospace';
    g.fillText(state.score.toLocaleString('en-US'), 220, 548);
    g.font = '400 28px ui-monospace, Menlo, monospace';
    g.fillStyle = 'rgba(245,242,234,0.75)';
    g.fillText(state.captures + ' captures · best combo ' + state.bestCombo + ' · ' + accuracy(state) + '% of calls landed', 224, 592);
    const a = document.createElement('a');
    a.download = 'pit-panic-score.png';
    a.href = c.toDataURL('image/png');
    a.click();
  });

  /* ---------- boot ---------- */
  state = createGame({ seed: 7 }); // idle arena behind the menu
  renderBoard($('menuBoard'));
  resize();
  setTimeout(resize, 50);
  updateHud();
  requestAnimationFrame(loop);

  // Test/screenshot hook. Drives the real game through its public actions;
  // it cannot set score or integrity directly, so normal play is unaffected.
  window.__pitpanic = {
    core: Core,
    getState: () => state,
    getScreen: () => screen,
    start: startGame,
    call: pad => { callObjective(state, pad); drainEvents(); },
    ability: k => { useAbility(state, k); drainEvents(); updateHud(); },
    advance: seconds => {
      const n = Math.round(seconds / STEP);
      for (let i = 0; i < n; i++) { step(state, STEP); drainEvents(); if (screen !== 'playing') break; }
      updateHud();
    },
    pickUpgrade: pickUpgrade,
    forceFever: () => { if (state) { addHype(state, 1000); drainEvents(); updateHud(); } },
  };
}
