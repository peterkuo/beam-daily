'use strict';

const el = id => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';
const storageKey = 'beam-daily.language';
const muteKey = 'beam-daily.muted';
const dailyDoneKey = 'beam-daily.dailyDone';

const language = el('language');
const dialog = document.querySelector('dialog');
const board = el('board');
const toastEl = el('toast');

let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(storageKey)); } catch {}

let muted = false;
try { muted = localStorage.getItem(muteKey) === '1'; } catch {}

// Shared guard consumed by site.js canApplyUpdate(): 0 means no placed pieces / active edits.
let count = 0;

// Game state
let mode = 'daily'; // 'daily' | 'practice' | 'build' | 'custom'
let practiceCounter = 1;
let puzzle = null;
let opticsGrid = null;
let fixedMap = null;
let historyStack = [];
let prevLitSet = new Set();
let hasPlayedSolved = false;
let hintUsed = false;
let buildTesting = false;
let buildSize = 6;
let buildTool = 'laser'; // 'laser' | 'gem' | 'wall' | 'erase'
let buildColor = BeamEngine.R;
let buildDraft = null;
let buildHistory = [];
let clearConfirmTimer = 0;
let toastTimer = 0;
let audioCtx = null;

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function tr(key) {
  const code = currentLang();
  return (messages[code] && messages[code][key]) || messages.en[key] || key;
}

function showToast(msg) {
  toastEl.textContent = msg;
  try {
    if (typeof toastEl.showPopover === 'function') {
      if (!toastEl.matches(':popover-open')) toastEl.showPopover();
    }
  } catch {}
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
    try {
      if (typeof toastEl.hidePopover === 'function' && toastEl.matches(':popover-open')) {
        toastEl.hidePopover();
      }
    } catch {}
  }, 2100);
}

function resetBuildClearConfirm() {
  clearTimeout(clearConfirmTimer);
  clearConfirmTimer = 0;
  const btn = el('buildClear');
  if (btn) {
    btn.classList.remove('confirming');
    btn.textContent = tr('clear');
  }
}

function pushBuildHistory() {
  if (!buildDraft) return;
  buildHistory.push(BeamEngine.clonePuzzle(buildDraft));
  if (buildHistory.length > 40) buildHistory.shift();
}

// ---------- WebAudio Synthesized Sound Effects ----------
function getAudio() {
  if (muted) return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playOpticClick(optic) {
  const ctx = getAudio();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // Crisp glassy transient click
    const bufLen = Math.floor(ctx.sampleRate * 0.022);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.16));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = optic === '+' ? 3200 : optic ? 2400 : 1200;
    filter.Q.value = 4.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);

    // Subtle glass resonance ping
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = optic === '+' ? 'triangle' : 'sine';
    const baseFreq = optic === '/' ? 1180 : optic === '\\' ? 1360 : optic === '+' ? 1580 : 560;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * (optic ? 1.04 : 0.72), now + 0.06);
    gain.gain.setValueAtTime(optic ? 0.055 : 0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);

    if (optic === '+') {
      // Prism shimmer second harmonic
      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(2370, now + 0.012);
      g2.gain.setValueAtTime(0.032, now + 0.012);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc2.connect(g2).connect(ctx.destination);
      osc2.start(now + 0.012);
      osc2.stop(now + 0.15);
    }
  } catch {}
}

function playGemLit(index, isMixed) {
  const ctx = getAudio();
  if (!ctx) return;
  try {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const freq = scale[index % scale.length];
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);

    if (isMixed) {
      const ov = ctx.createOscillator();
      const g2 = ctx.createGain();
      ov.type = 'sine';
      ov.frequency.setValueAtTime(freq * 1.5, now + 0.025);
      g2.gain.setValueAtTime(0.048, now + 0.025);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      ov.connect(g2).connect(ctx.destination);
      ov.start(now + 0.025);
      ov.stop(now + 0.44);
    }
  } catch {}
}

function playSolved(isPar) {
  const ctx = getAudio();
  if (!ctx) return;
  try {
    const notes = isPar
      ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((f, idx) => {
      const t = now + idx * 0.068;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx >= 4 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.74);
    });
  } catch {}
}

function playSoftBump() {
  const ctx = getAudio();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.09);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  } catch {}
}

// ---------- SVG Helper ----------
function svgEl(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
  }
  return node;
}

// ---------- Language ----------
el('version').textContent = RELEASE + ' · Beta';
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

function translate() {
  const code = currentLang();
  const t = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = t.title;
  language.options[0].textContent = t.auto;
  language.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', t[id]);
  el('soundToggle').setAttribute('aria-label', muted ? t.soundOff : t.soundOn);
  el('soundToggle').setAttribute('aria-pressed', muted ? 'true' : 'false');
  for (const node of document.querySelectorAll('[data-text]')) {
    if (t[node.dataset.text]) node.textContent = t[node.dataset.text];
  }
  if (puzzle) updateHudAndRender(false);
}

language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(storageKey, choice);
    else localStorage.removeItem(storageKey);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};

window.addEventListener('languagechange', () => {
  if (!choice) translate();
});

el('help').onclick = () => dialog.showModal();

el('soundToggle').onclick = () => {
  muted = !muted;
  try { localStorage.setItem(muteKey, muted ? '1' : '0'); } catch {}
  el('soundToggle').setAttribute('aria-pressed', muted ? 'true' : 'false');
  el('soundToggle').setAttribute('aria-label', tr(muted ? 'soundOff' : 'soundOn'));
  if (!muted) playOpticClick('/');
};

// ---------- Puzzle Lifecycle ----------
function newEmptyDraft(size) {
  return {
    size,
    par: 0,
    mode: 'build',
    id: 'build',
    emitters: [
      { r: 0, c: 1, d: 2, cMask: BeamEngine.R },
      { r: 2, c: 0, d: 1, cMask: BeamEngine.G }
    ],
    gems: [
      { r: 2, c: 3, cMask: BeamEngine.Y }
    ],
    walls: [],
    solution: null
  };
}

function loadPuzzle(p, nextMode) {
  mode = nextMode;
  puzzle = BeamEngine.clonePuzzle(p);
  fixedMap = BeamEngine.buildFixedMap(puzzle);
  opticsGrid = BeamEngine.createEmptyGrid(puzzle.size);
  historyStack = [];
  prevLitSet = new Set();
  hasPlayedSolved = false;
  hintUsed = false;
  buildTesting = nextMode === 'build-test';
  count = 0;

  updateModeUI();
  updateHudAndRender(false);
}

function loadDaily() {
  const daily = BeamEngine.getDailyPuzzle();
  loadPuzzle(daily, 'daily');
}

function loadPractice() {
  const seed = 'practice:' + Date.now().toString(36) + ':' + (practiceCounter++);
  const size = Math.random() < 0.5 ? 6 : 7;
  const p = BeamEngine.generatePuzzle(seed, size);
  p.mode = 'practice';
  p.id = 'P' + String(practiceCounter - 1).padStart(2, '0');
  loadPuzzle(p, 'practice');
}

function enterBuild(keepDraft) {
  if (!keepDraft || !buildDraft) {
    if (puzzle && puzzle.mode === 'custom') buildDraft = BeamEngine.clonePuzzle(puzzle);
    else if (!buildDraft) buildDraft = newEmptyDraft(buildSize);
    buildHistory = [];
  }
  resetBuildClearConfirm();
  buildSize = buildDraft.size;
  buildTesting = false;
  mode = 'build';
  puzzle = BeamEngine.clonePuzzle(buildDraft);
  fixedMap = BeamEngine.buildFixedMap(puzzle);
  opticsGrid = BeamEngine.createEmptyGrid(puzzle.size);
  historyStack = [];
  prevLitSet = new Set();
  hasPlayedSolved = false;
  hintUsed = false;
  count = 0;

  updateModeUI();
  renderSwatches();
  updateHudAndRender(false);
}

function updateModeUI() {
  const isBuildEdit = mode === 'build' && !buildTesting;
  const isCustomPlay = mode === 'build-test' || mode === 'custom';
  el('modeDaily').classList.toggle('active', mode === 'daily');
  el('modePractice').classList.toggle('active', mode === 'practice');
  el('modeBuild').classList.toggle('active', mode === 'build' || isCustomPlay);

  el('buildPanel').hidden = !isBuildEdit;
  el('actionBar').hidden = isBuildEdit;
  el('sizeToggle').textContent = `${buildSize}×${buildSize}`;
  el('toolLaser').classList.toggle('active', buildTool === 'laser');
  el('toolGem').classList.toggle('active', buildTool === 'gem');
  el('toolWall').classList.toggle('active', buildTool === 'wall');
  el('toolErase').classList.toggle('active', buildTool === 'erase');

  el('buildTest').textContent = tr('playCustom');
  el('buildUndo').disabled = buildHistory.length === 0;
  const hasDraftItems = buildDraft && (buildDraft.emitters.length + buildDraft.gems.length + buildDraft.walls.length) > 0;
  el('buildClear').disabled = !hasDraftItems;

  el('hint').disabled = isBuildEdit || !puzzle?.solution || puzzle.solution.length === 0;
  el('undo').disabled = isBuildEdit || historyStack.length === 0;
  el('reset').disabled = isBuildEdit || count === 0;

  // Next / Edit button adapts cleanly to current mode (never duplicates or jumps unexpectedly)
  const nextBtn = el('nextPuzzle');
  const nextLabel = el('nextPuzzleLabel');
  if (isCustomPlay) {
    nextBtn.hidden = false;
    nextBtn.disabled = false;
    nextLabel.textContent = tr('editBoard');
  } else if (mode === 'daily') {
    nextBtn.hidden = !hasPlayedSolved;
    nextBtn.disabled = false;
    nextLabel.textContent = tr('modePractice');
  } else {
    nextBtn.hidden = false;
    nextBtn.disabled = isBuildEdit;
    nextLabel.textContent = tr('nextPuzzle');
  }
}

function renderSwatches() {
  const box = el('colorSwatches');
  box.replaceChildren();
  const colors = buildTool === 'laser'
    ? [BeamEngine.R, BeamEngine.G, BeamEngine.B, BeamEngine.W]
    : [BeamEngine.R, BeamEngine.G, BeamEngine.B, BeamEngine.Y, BeamEngine.C, BeamEngine.M, BeamEngine.W];

  if (!colors.includes(buildColor)) buildColor = colors[0];
  box.hidden = (buildTool === 'wall' || buildTool === 'erase');
  if (box.hidden) return;

  for (const c of colors) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch-btn' + (c === buildColor ? ' active' : '');
    btn.style.background = BeamEngine.COLOR_HEX[c];
    btn.textContent = BeamEngine.COLOR_NAMES[c];
    btn.setAttribute('aria-label', BeamEngine.COLOR_NAMES[c]);
    btn.onclick = () => {
      buildColor = c;
      renderSwatches();
      playOpticClick('/');
    };
    box.append(btn);
  }
}

// ---------- Daily Record Helper ----------
function saveDailySolved(dateId, used, par) {
  try {
    const raw = JSON.parse(localStorage.getItem(dailyDoneKey) || '{}');
    const prev = raw[dateId];
    if (!prev || used < prev.used) {
      raw[dateId] = { used, par, t: Date.now() };
      localStorage.setItem(dailyDoneKey, JSON.stringify(raw));
    }
  } catch {}
}

function getDailySolved(dateId) {
  try {
    const raw = JSON.parse(localStorage.getItem(dailyDoneKey) || '{}');
    return raw[dateId] || null;
  } catch {
    return null;
  }
}

// ---------- Rendering ----------
function updateHudAndRender(playSounds) {
  const trace = BeamEngine.traceRays(puzzle, opticsGrid, fixedMap);
  const used = BeamEngine.countOptics(opticsGrid);
  count = used;

  // Check newly lit gems for chime sound & pulse animation
  const nowLitSet = new Set();
  const newlyLit = [];
  trace.gemStates.forEach((gs, i) => {
    if (gs.lit) {
      const k = gs.r + ',' + gs.c;
      nowLitSet.add(k);
      if (!prevLitSet.has(k)) newlyLit.push({ idx: i, gs, k });
    }
  });

  if (playSounds && newlyLit.length > 0 && !trace.solved) {
    newlyLit.slice(0, 3).forEach((item, n) => {
      setTimeout(() => playGemLit(item.idx + n, BeamEngine.popcount(item.gs.target) >= 2), n * 65);
    });
  }

  const isBuildEdit = mode === 'build' && !buildTesting;
  const isSolved = trace.solved && !isBuildEdit;
  const isPar = isSolved && puzzle.par > 0 && used <= puzzle.par;

  if (isSolved) {
    if (!hasPlayedSolved && playSounds) {
      playSolved(isPar);
      if (mode === 'daily') saveDailySolved(puzzle.id, used, puzzle.par);
      if (mode === 'build-test') {
        buildDraft.par = used;
        puzzle.par = used;
      }
      const msg = isPar
        ? `${tr('solvedTitle')} · ★ ${tr('solvedPar')}`
        : `${tr('solvedTitle')} · ${used}${puzzle.par ? ' (Par ' + puzzle.par + ')' : ''}`;
      showToast(msg);
    }
    hasPlayedSolved = true;
  } else {
    hasPlayedSolved = false;
  }

  prevLitSet = nowLitSet;

  // HUD text (zero layout shift: solved badge integrates directly into HUD & highlights Share)
  el('hud').classList.toggle('solved', isSolved);
  el('share').classList.toggle('is-primary', isSolved);

  let tag = '';
  if (isSolved) {
    tag = isPar
      ? `★ ${tr('solvedTitle')} · ${tr('solvedPar')}`
      : `✓ ${tr('solvedTitle')}`;
  } else if (mode === 'daily') {
    const rec = getDailySolved(puzzle.id);
    if (rec) {
      const recStar = rec.par > 0 && rec.used <= rec.par ? ' ★' : '';
      tag = `${puzzle.id} ✓ ${rec.used}${rec.par ? '/' + rec.par : ''}${recStar}`;
    } else {
      tag = puzzle.id;
    }
  } else if (mode === 'practice') {
    tag = `${tr('modePractice')} ${puzzle.id}`;
  } else if (mode === 'custom' || mode === 'build-test') {
    tag = `${tr('customLabel')} ${puzzle.size}×${puzzle.size}`;
  } else {
    tag = `${tr('modeBuild')} ${puzzle.size}×${puzzle.size}`;
  }
  el('puzzleTag').textContent = tag;

  el('gemCount').textContent = `${trace.litCount}/${puzzle.gems.length}`;
  el('gemCount').parentElement.classList.toggle('ok', isSolved);

  el('mirrorLabel').textContent = tr(isBuildEdit ? 'toolLaser' : 'mirrors');
  const parStr = puzzle.par > 0 ? `${used} (Par ${puzzle.par})` : String(used);
  el('mirrorCount').textContent = isBuildEdit ? String(puzzle.emitters.length) : parStr;
  el('mirrorCount').parentElement.classList.toggle('ok', isPar);

  updateModeUI();
  renderBoard(trace, newlyLit.map(x => x.k));
}

function renderBoard(trace, pulseKeys) {
  const size = puzzle.size;
  const W = 600;
  const pad = 22;
  const cellSize = (W - pad * 2) / size;
  const pulseSet = new Set(pulseKeys || []);

  board.setAttribute('viewBox', `0 0 ${W} ${W}`);
  board.replaceChildren();

  // Glow filter definitions
  const defs = svgEl('defs');
  const filter = svgEl('filter', { id: 'beamBlur', x: '-40%', y: '-40%', width: '180%', height: '180%' });
  filter.append(svgEl('feGaussianBlur', { stdDeviation: '5.5', result: 'blur' }));
  defs.append(filter);

  const gemFilter = svgEl('filter', { id: 'gemGlow', x: '-60%', y: '-60%', width: '220%', height: '220%' });
  gemFilter.append(svgEl('feGaussianBlur', { stdDeviation: '6', result: 'b' }));
  const merge = svgEl('feMerge');
  merge.append(svgEl('feMergeNode', { in: 'b' }));
  merge.append(svgEl('feMergeNode', { in: 'SourceGraphic' }));
  gemFilter.append(merge);
  defs.append(gemFilter);
  board.append(defs);

  // Layer 1: Grid base cells
  const gridLayer = svgEl('g');
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const x = pad + c * cellSize;
      const y = pad + r * cellSize;
      const fx = fixedMap[r][c];
      const cellFill = (fx && fx.t === 'w') ? '#1c2434' : ((r + c) % 2 === 0 ? '#111723' : '#131a27');
      gridLayer.append(svgEl('rect', {
        x: x + 2, y: y + 2,
        width: cellSize - 4, height: cellSize - 4,
        rx: 9,
        fill: cellFill,
        stroke: '#202b40',
        'stroke-width': 1
      }));

      // Subtle center pinhole dot on empty cells
      if (!fx) {
        gridLayer.append(svgEl('circle', {
          cx: x + cellSize / 2, cy: y + cellSize / 2,
          r: 1.7,
          fill: '#2b3954'
        }));
      }
    }
  }
  board.append(gridLayer);

  // Layer 2: Beams (additive screen blend)
  const glowLayer = svgEl('g', { class: 'beam-glow', filter: 'url(#beamBlur)' });
  const coreLayer = svgEl('g', { class: 'beam-core' });
  const edgePts = [
    [0, -0.5], // N
    [0.5, 0],  // E
    [0, 0.5],  // S
    [-0.5, 0]  // W
  ];

  const drawSeg = (x1, y1, x2, y2, mask) => {
    if (!mask) return;
    const hex = BeamEngine.COLOR_HEX[mask];
    glowLayer.append(svgEl('line', {
      x1, y1, x2, y2,
      stroke: hex,
      'stroke-width': 11,
      'stroke-linecap': 'round',
      opacity: mask === 7 ? 0.92 : 0.86
    }));
    coreLayer.append(svgEl('line', {
      x1, y1, x2, y2,
      stroke: hex,
      'stroke-width': 3.8,
      'stroke-linecap': 'round'
    }));
    // Inner white-hot filament
    coreLayer.append(svgEl('line', {
      x1, y1, x2, y2,
      stroke: '#ffffff',
      'stroke-width': 1.3,
      'stroke-linecap': 'round',
      opacity: 0.72
    }));
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cx = pad + (c + 0.5) * cellSize;
      const cy = pad + (r + 0.5) * cellSize;
      let activeSides = 0;
      for (let dir = 0; dir < 4; dir++) {
        // Half-segment from cell center to edge 'dir'
        const opp = (dir + 2) & 3;
        const mask = trace.outMask[r][c][dir] | trace.inMask[r][c][opp];
        if (!mask) continue;
        activeSides++;
        const ex = cx + edgePts[dir][0] * cellSize;
        const ey = cy + edgePts[dir][1] * cellSize;
        drawSeg(cx, cy, ex, ey, mask);
      }
      // Luminous mixing hotspot when light bends, splits, or mixes inside cell
      const cm = trace.cellMask[r][c];
      if (cm && (BeamEngine.popcount(cm) >= 2 || activeSides >= 2) && !(fixedMap[r][c] && fixedMap[r][c].t === 'e')) {
        glowLayer.append(svgEl('circle', {
          cx, cy, r: BeamEngine.popcount(cm) >= 2 ? 9 : 5,
          fill: BeamEngine.COLOR_HEX[cm],
          opacity: BeamEngine.popcount(cm) >= 2 ? 0.9 : 0.6
        }));
      }
    }
  }
  board.append(glowLayer, coreLayer);

  // Layer 3: Fixed pieces (walls, emitters, gems) & Player optics
  const objLayer = svgEl('g');

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cx = pad + (c + 0.5) * cellSize;
      const cy = pad + (r + 0.5) * cellSize;
      const fx = fixedMap[r][c];

      if (fx && fx.t === 'w') {
        const hw = cellSize * 0.34;
        objLayer.append(svgEl('rect', {
          x: cx - hw, y: cy - hw, width: hw * 2, height: hw * 2, rx: 6,
          fill: '#232e44', stroke: '#3a4c6e', 'stroke-width': 2
        }));
        objLayer.append(svgEl('line', {
          x1: cx - hw * 0.55, y1: cy - hw * 0.55, x2: cx + hw * 0.55, y2: cy + hw * 0.55,
          stroke: '#33435e', 'stroke-width': 2, 'stroke-linecap': 'round'
        }));
        objLayer.append(svgEl('line', {
          x1: cx + hw * 0.55, y1: cy - hw * 0.55, x2: cx - hw * 0.55, y2: cy + hw * 0.55,
          stroke: '#33435e', 'stroke-width': 2, 'stroke-linecap': 'round'
        }));
      } else if (fx && fx.t === 'e') {
        drawEmitter(objLayer, cx, cy, cellSize, fx.d, fx.cMask);
      } else if (fx && fx.t === 'g') {
        const hit = trace.gemHits[r][c];
        drawGem(objLayer, cx, cy, cellSize, fx.cMask, hit, pulseSet.has(r + ',' + c));
      } else if (opticsGrid[r][c]) {
        drawOptic(objLayer, cx, cy, cellSize, opticsGrid[r][c], trace.cellMask[r][c]);
      }
    }
  }
  board.append(objLayer);

  // Layer 4: Interactive transparent hit targets
  const hitLayer = svgEl('g');
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const x = pad + c * cellSize;
      const y = pad + r * cellSize;
      const rect = svgEl('rect', {
        x, y, width: cellSize, height: cellSize, rx: 8,
        class: 'cell-hit',
        tabindex: (r === 0 && c === 0) ? 0 : -1,
        role: 'button',
        'data-r': r,
        'data-c': c,
        'aria-label': cellAriaLabel(r, c)
      });
      rect.addEventListener('click', () => handleCellClick(r, c));
      rect.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        handleCellRightClick(r, c);
      });
      rect.addEventListener('keydown', ev => handleCellKey(ev, r, c));
      hitLayer.append(rect);
    }
  }
  board.append(hitLayer);
}

function drawEmitter(layer, cx, cy, cellSize, dir, cMask) {
  const col = BeamEngine.COLOR_HEX[cMask];
  const r = cellSize * 0.31;
  const g = svgEl('g', { transform: `translate(${cx},${cy}) rotate(${dir * 90})` });
  // Emitter chassis pointing N (dir=0) before rotation
  g.append(svgEl('rect', {
    x: -r, y: -r * 0.4, width: r * 2, height: r * 1.4, rx: 7,
    fill: '#1b2436', stroke: '#4c5f82', 'stroke-width': 2
  }));
  // Directional aperture nozzle pointing up
  g.append(svgEl('polygon', {
    points: `${-r * 0.56},${-r * 0.38} ${r * 0.56},${-r * 0.38} ${r * 0.32},${-r * 1.05} ${-r * 0.32},${-r * 1.05}`,
    fill: '#283652', stroke: col, 'stroke-width': 1.8
  }));
  // Glowing emitter lens core
  g.append(svgEl('circle', {
    cx: 0, cy: r * 0.25, r: r * 0.46,
    fill: col, filter: 'url(#gemGlow)'
  }));
  g.append(svgEl('circle', {
    cx: 0, cy: r * 0.25, r: r * 0.21,
    fill: '#ffffff', opacity: 0.85
  }));
  layer.append(g);

  // Colorblind-friendly R/G/B component dots matching drawGem
  const reqBits = [BeamEngine.R, BeamEngine.G, BeamEngine.B].filter(b => cMask & b);
  const dotY = cy + r * 1.05 + 3.5;
  const spread = 8;
  reqBits.forEach((bit, idx) => {
    const dx = (idx - (reqBits.length - 1) / 2) * spread;
    layer.append(svgEl('circle', {
      cx: cx + dx, cy: dotY, r: 2.7,
      fill: BeamEngine.COLOR_HEX[bit],
      stroke: '#0b0e14',
      'stroke-width': 0.9
    }));
  });
}

function drawGem(layer, cx, cy, cellSize, targetMask, hitMask, pulse) {
  const lit = hitMask === targetMask;
  const over = (hitMask & ~targetMask) !== 0;
  const col = BeamEngine.COLOR_HEX[targetMask];
  const rad = cellSize * 0.32;
  const g = svgEl('g', {
    transform: `translate(${cx},${cy})`,
    class: pulse ? 'gem-pulse' : ''
  });

  // Outer feedback halo when lit or over-mixed
  if (lit) {
    g.append(svgEl('circle', {
      cx: 0, cy: 0, r: rad * 1.28,
      fill: col, opacity: 0.28, filter: 'url(#gemGlow)'
    }));
  } else if (over) {
    g.append(svgEl('circle', {
      cx: 0, cy: 0, r: rad * 1.2,
      fill: 'none', stroke: '#ff647c', 'stroke-width': 2.2,
      'stroke-dasharray': '5 4', opacity: 0.9
    }));
  }

  // Faceted diamond crystal
  const pts = `0,${-rad} ${rad},0 0,${rad} ${-rad},0`;
  g.append(svgEl('polygon', {
    points: pts,
    fill: lit ? col : '#121a28',
    stroke: col,
    'stroke-width': lit ? 2.6 : 2.8,
    filter: lit ? 'url(#gemGlow)' : ''
  }));

  // Inner facet lines
  const inR = rad * 0.52;
  g.append(svgEl('polygon', {
    points: `0,${-inR} ${inR},0 0,${inR} ${-inR},0`,
    fill: lit ? '#ffffff' : (hitMask ? BeamEngine.COLOR_HEX[hitMask] : 'none'),
    opacity: lit ? 0.58 : (hitMask ? 0.65 : 0),
    stroke: lit ? '#ffffff' : col,
    'stroke-width': 1
  }));

  // Subtle R/G/B component indicator dots for colorblind clarity & puzzle readability
  const reqBits = [BeamEngine.R, BeamEngine.G, BeamEngine.B].filter(b => targetMask & b);
  const dotY = rad * 0.92 + 5;
  const spread = 8.5;
  reqBits.forEach((bit, idx) => {
    const dx = (idx - (reqBits.length - 1) / 2) * spread;
    const active = (hitMask & bit) !== 0;
    g.append(svgEl('circle', {
      cx: dx, cy: dotY, r: 3.1,
      fill: active ? BeamEngine.COLOR_HEX[bit] : '#161e2e',
      stroke: BeamEngine.COLOR_HEX[bit],
      'stroke-width': 1.2
    }));
  });

  layer.append(g);
}

function drawOptic(layer, cx, cy, cellSize, type, lightMask) {
  const half = cellSize * 0.31;
  const activeCol = lightMask ? BeamEngine.COLOR_HEX[lightMask] : '#cfe0fb';
  const g = svgEl('g', { transform: `translate(${cx},${cy})` });

  // Faint glass seat ring
  g.append(svgEl('circle', {
    cx: 0, cy: 0, r: cellSize * 0.36,
    fill: 'rgba(130,170,235,0.06)',
    stroke: lightMask ? activeCol : '#2e3f5c',
    'stroke-width': 1.2,
    opacity: lightMask ? 0.55 : 0.7
  }));

  if (type === '/' || type === '\\') {
    const s = type === '/' ? -1 : 1;
    // Mirror bevel shadow
    g.append(svgEl('line', {
      x1: -half, y1: -half * s, x2: half, y2: half * s,
      stroke: '#0a0f18', 'stroke-width': 9, 'stroke-linecap': 'round'
    }));
    // Reflective glass bar
    g.append(svgEl('line', {
      x1: -half, y1: -half * s, x2: half, y2: half * s,
      stroke: '#b9d4f7', 'stroke-width': 5.6, 'stroke-linecap': 'round'
    }));
    // Bright specular edge
    g.append(svgEl('line', {
      x1: -half * 0.88, y1: -half * s * 0.88, x2: half * 0.88, y2: half * s * 0.88,
      stroke: lightMask ? activeCol : '#ffffff', 'stroke-width': 2.2, 'stroke-linecap': 'round'
    }));
  } else if (type === '+') {
    // 2-way splitter prism crystal diamond cross
    const pr = half * 0.82;
    g.append(svgEl('polygon', {
      points: `0,${-pr} ${pr},0 0,${pr} ${-pr},0`,
      fill: lightMask ? activeCol : 'rgba(140,190,255,0.18)',
      'fill-opacity': lightMask ? 0.24 : 0.18,
      stroke: lightMask ? activeCol : '#9fc4f5',
      'stroke-width': 2.2
    }));
    // Crisp internal cross beams hinting perpendicular split
    const cr = pr * 0.82;
    g.append(svgEl('line', {
      x1: -cr, y1: 0, x2: cr, y2: 0,
      stroke: '#eef5ff', 'stroke-width': 2.6, 'stroke-linecap': 'round'
    }));
    g.append(svgEl('line', {
      x1: 0, y1: -cr, x2: 0, y2: cr,
      stroke: '#eef5ff', 'stroke-width': 2.6, 'stroke-linecap': 'round'
    }));
  }

  layer.append(g);
}

function cellAriaLabel(r, c) {
  const fx = fixedMap[r][c];
  const coord = `${r + 1},${c + 1}`;
  if (fx && fx.t === 'e') return `${coord} ${tr('toolLaser')} ${BeamEngine.COLOR_NAMES[fx.cMask]} ${BeamEngine.DIR_ARROWS[fx.d]}`;
  if (fx && fx.t === 'g') return `${coord} ${tr('toolGem')} ${BeamEngine.COLOR_NAMES[fx.cMask]}`;
  if (fx && fx.t === 'w') return `${coord} ${tr('toolWall')}`;
  const opt = opticsGrid[r][c];
  return opt ? `${coord} ${opt}` : coord;
}

// ---------- User Interactions ----------
function snapshotGrid() {
  return opticsGrid.map(row => row.slice());
}

function handleCellClick(r, c) {
  if (mode === 'build' && !buildTesting) {
    handleBuildEdit(r, c);
    return;
  }
  const fx = fixedMap[r][c];
  if (fx) {
    playSoftBump();
    return;
  }
  historyStack.push(snapshotGrid());
  if (historyStack.length > 60) historyStack.shift();

  const cur = opticsGrid[r][c];
  const idx = BeamEngine.OPTIC_CYCLE.indexOf(cur);
  const next = BeamEngine.OPTIC_CYCLE[(idx + 1) % BeamEngine.OPTIC_CYCLE.length];
  opticsGrid[r][c] = next;
  playOpticClick(next);
  updateHudAndRender(true);
}

function handleCellRightClick(r, c) {
  if (mode === 'build' && !buildTesting) {
    if (!fixedMap[r][c]) return;
    resetBuildClearConfirm();
    pushBuildHistory();
    removeDraftCell(r, c);
    buildDraft.par = 0;
    puzzle = BeamEngine.clonePuzzle(buildDraft);
    fixedMap = BeamEngine.buildFixedMap(puzzle);
    playOpticClick('');
    updateHudAndRender(false);
    return;
  }
  if (fixedMap[r][c] || !opticsGrid[r][c]) return;
  historyStack.push(snapshotGrid());
  opticsGrid[r][c] = '';
  playOpticClick('');
  updateHudAndRender(true);
}

function handleCellKey(ev, r, c) {
  const size = puzzle.size;
  let nr = r, nc = c;
  if (ev.key === 'ArrowUp') nr = (r + size - 1) % size;
  else if (ev.key === 'ArrowDown') nr = (r + 1) % size;
  else if (ev.key === 'ArrowLeft') nc = (c + size - 1) % size;
  else if (ev.key === 'ArrowRight') nc = (c + 1) % size;
  else if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault();
    handleCellClick(r, c);
    return;
  } else if (ev.key === 'Backspace' || ev.key === 'Delete') {
    ev.preventDefault();
    handleCellRightClick(r, c);
    return;
  } else return;
  ev.preventDefault();
  const target = board.querySelector(`[data-r="${nr}"][data-c="${nc}"]`);
  if (target) target.focus();
}

function removeDraftCell(r, c) {
  buildDraft.emitters = buildDraft.emitters.filter(x => !(x.r === r && x.c === c));
  buildDraft.gems = buildDraft.gems.filter(x => !(x.r === r && x.c === c));
  buildDraft.walls = buildDraft.walls.filter(x => !(x.r === r && x.c === c));
}

function handleBuildEdit(r, c) {
  resetBuildClearConfirm();
  pushBuildHistory();
  if (buildTool === 'erase') {
    removeDraftCell(r, c);
    playOpticClick('');
  } else if (buildTool === 'wall') {
    const exists = buildDraft.walls.some(x => x.r === r && x.c === c);
    removeDraftCell(r, c);
    if (!exists) buildDraft.walls.push({ r, c });
    playOpticClick(exists ? '' : '\\');
  } else if (buildTool === 'laser') {
    const existing = buildDraft.emitters.find(x => x.r === r && x.c === c);
    if (existing && existing.cMask === buildColor) {
      // Full 4-way rotation cycle (delete via Erase tool or right-click)
      existing.d = (existing.d + 1) % 4;
      playOpticClick('/');
    } else if (existing) {
      existing.cMask = buildColor;
      playOpticClick('/');
    } else {
      removeDraftCell(r, c);
      const d = r === 0 ? 2 : r === buildSize - 1 ? 0 : c === 0 ? 1 : c === buildSize - 1 ? 3 : 1;
      buildDraft.emitters.push({ r, c, d, cMask: buildColor });
      playOpticClick('/');
    }
  } else if (buildTool === 'gem') {
    const existing = buildDraft.gems.find(x => x.r === r && x.c === c);
    if (existing && existing.cMask === buildColor) {
      removeDraftCell(r, c);
      playOpticClick('');
    } else if (existing) {
      existing.cMask = buildColor;
      playOpticClick('+');
    } else {
      removeDraftCell(r, c);
      buildDraft.gems.push({ r, c, cMask: buildColor });
      playOpticClick('+');
    }
  }
  buildDraft.par = 0;
  puzzle = BeamEngine.clonePuzzle(buildDraft);
  fixedMap = BeamEngine.buildFixedMap(puzzle);
  opticsGrid = BeamEngine.createEmptyGrid(puzzle.size);
  updateHudAndRender(false);
}

// ---------- Controls ----------
el('modeDaily').onclick = () => {
  if (location.protocol !== 'file:' && location.hash.startsWith('#p=')) {
    history.replaceState(null, '', location.pathname + location.search);
  }
  loadDaily();
};
el('modePractice').onclick = () => loadPractice();
el('modeBuild').onclick = () => enterBuild(true);

el('undo').onclick = () => {
  if (!historyStack.length) return;
  opticsGrid = historyStack.pop();
  playOpticClick('');
  updateHudAndRender(false);
};

el('reset').onclick = () => {
  if (count === 0) return;
  historyStack.push(snapshotGrid());
  opticsGrid = BeamEngine.createEmptyGrid(puzzle.size);
  playOpticClick('');
  updateHudAndRender(false);
};

el('hint').onclick = () => {
  if (!puzzle.solution || !puzzle.solution.length) return;
  const wrong = puzzle.solution.find(s => opticsGrid[s.r][s.c] !== s.type);
  if (!wrong) {
    playSoftBump();
    return;
  }
  historyStack.push(snapshotGrid());
  opticsGrid[wrong.r][wrong.c] = wrong.type;
  hintUsed = true;
  playOpticClick(wrong.type);
  updateHudAndRender(true);
};

el('nextPuzzle').onclick = () => {
  if (mode === 'build-test' || mode === 'custom') {
    buildTesting = false;
    enterBuild(true);
    return;
  }
  loadPractice();
};

// Builder controls
el('buildUndo').onclick = () => {
  if (!buildHistory.length) return;
  resetBuildClearConfirm();
  buildDraft = buildHistory.pop();
  buildSize = buildDraft.size;
  puzzle = BeamEngine.clonePuzzle(buildDraft);
  fixedMap = BeamEngine.buildFixedMap(puzzle);
  opticsGrid = BeamEngine.createEmptyGrid(buildSize);
  playOpticClick('');
  updateHudAndRender(false);
};

el('buildClear').onclick = () => {
  const btn = el('buildClear');
  if (!btn.classList.contains('confirming')) {
    btn.classList.add('confirming');
    btn.textContent = tr('confirmClear');
    clearTimeout(clearConfirmTimer);
    clearConfirmTimer = setTimeout(resetBuildClearConfirm, 2600);
    playSoftBump();
    return;
  }
  resetBuildClearConfirm();
  pushBuildHistory();
  buildDraft = { size: buildSize, par: 0, mode: 'build', id: 'build', emitters: [], gems: [], walls: [], solution: null };
  puzzle = BeamEngine.clonePuzzle(buildDraft);
  fixedMap = BeamEngine.buildFixedMap(puzzle);
  opticsGrid = BeamEngine.createEmptyGrid(buildSize);
  playOpticClick('');
  updateHudAndRender(false);
};

el('sizeToggle').onclick = () => {
  resetBuildClearConfirm();
  pushBuildHistory();
  buildSize = buildSize === 6 ? 7 : 6;
  buildDraft.size = buildSize;
  buildDraft.par = 0;
  buildDraft.emitters = buildDraft.emitters.filter(x => x.r < buildSize && x.c < buildSize);
  buildDraft.gems = buildDraft.gems.filter(x => x.r < buildSize && x.c < buildSize);
  buildDraft.walls = buildDraft.walls.filter(x => x.r < buildSize && x.c < buildSize);
  puzzle = BeamEngine.clonePuzzle(buildDraft);
  fixedMap = BeamEngine.buildFixedMap(puzzle);
  opticsGrid = BeamEngine.createEmptyGrid(buildSize);
  updateModeUI();
  updateHudAndRender(false);
};

for (const [id, tool] of [['toolLaser', 'laser'], ['toolGem', 'gem'], ['toolWall', 'wall'], ['toolErase', 'erase']]) {
  el(id).onclick = () => {
    buildTool = tool;
    updateModeUI();
    renderSwatches();
    playOpticClick('/');
  };
}

el('buildTest').onclick = () => {
  if (!buildDraft.emitters.length || !buildDraft.gems.length) {
    showToast(tr('buildNeedBoth'));
    playSoftBump();
    return;
  }
  loadPuzzle(buildDraft, 'build-test');
};

function makeCustomShareUrl(targetPuzzle) {
  const code = BeamEngine.encodePuzzle(targetPuzzle);
  const base = location.protocol === 'file:'
    ? 'https://peterkuo.github.io/beam-daily/'
    : (location.origin + location.pathname);
  return base + '#p=' + code;
}

async function copyText(text, successKey) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      showToast(tr(successKey));
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    showToast(tr(ok ? successKey : 'copyFailed'));
    return ok;
  } catch {
    showToast(tr('copyFailed'));
    return false;
  }
}

el('buildCopy').onclick = async () => {
  if (!buildDraft.emitters.length || !buildDraft.gems.length) {
    showToast(tr('buildNeedBoth'));
    playSoftBump();
    return;
  }
  if (!buildDraft.par) {
    const quickSol = BeamEngine.findSmallerSolution(buildDraft, 4, 350);
    if (quickSol && quickSol.length > 0) buildDraft.par = quickSol.length;
  }
  const url = makeCustomShareUrl(buildDraft);
  if (location.protocol !== 'file:') {
    const code = BeamEngine.encodePuzzle(buildDraft);
    history.replaceState(null, '', '#p=' + code);
  }
  await copyText(url, 'linkCopied');
};

async function shareCurrent() {
  if (mode === 'build' && !buildTesting) {
    await el('buildCopy').onclick();
    return;
  }
  const trace = BeamEngine.traceRays(puzzle, opticsGrid, fixedMap);
  const url = (mode === 'custom' || mode === 'build-test')
    ? makeCustomShareUrl(puzzle)
    : 'https://peterkuo.github.io/beam-daily/';
  const text = BeamEngine.buildShareReport(puzzle, opticsGrid, trace, {
    isDaily: mode === 'daily',
    isCustom: mode === 'custom' || mode === 'build-test',
    hintUsed,
    url
  });
  await copyText(text, 'copied');
}

el('share').onclick = shareCurrent;

// ---------- Boot ----------
function initFromLocation() {
  if (location.hash && location.hash.startsWith('#p=')) {
    const raw = location.hash.slice(3);
    try {
      const custom = BeamEngine.decodePuzzle(raw);
      buildDraft = BeamEngine.clonePuzzle(custom);
      buildSize = custom.size;
      loadPuzzle(custom, 'custom');
      return;
    } catch {
      showToast(tr('invalidLink'));
    }
  }
  loadDaily();
}

translate();
initFromLocation();
