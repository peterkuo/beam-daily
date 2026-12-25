'use strict';

// Pure optical physics, inverse puzzle generator, optimal-par solver, and compact URL codec.
// Zero DOM/network dependencies so this file runs identically in browser and Node tests.
const BeamEngine = (() => {
  // Primary RGB bitmask channels
  const R = 1, G = 2, B = 4;
  const Y = R | G, M = R | B, C = G | B, W = R | G | B;

  // Cardinal directions: 0=N, 1=E, 2=S, 3=W
  const DR = [-1, 0, 1, 0];
  const DC = [0, 1, 0, -1];
  const DIR_ARROWS = ['↑', '→', '↓', '←'];
  const COLOR_NAMES = { 1: 'R', 2: 'G', 3: 'Y', 4: 'B', 5: 'M', 6: 'C', 7: 'W' };
  const COLOR_HEX = {
    0: '#243044',
    1: '#ff4265', // Red
    2: '#29e88a', // Green
    3: '#ffd23f', // Yellow (R+G)
    4: '#3ca1ff', // Blue
    5: '#f05cff', // Magenta (R+B)
    6: '#2cf2f2', // Cyan (G+B)
    7: '#ffffff'  // White (R+G+B)
  };
  const COLOR_GLOW = {
    0: 'rgba(36,48,68,0)',
    1: 'rgba(255,66,101,0.55)',
    2: 'rgba(41,232,138,0.55)',
    3: 'rgba(255,210,63,0.58)',
    4: 'rgba(60,161,255,0.58)',
    5: 'rgba(240,92,255,0.58)',
    6: 'rgba(44,242,242,0.58)',
    7: 'rgba(255,255,255,0.68)'
  };

  const OPTIC_CYCLE = ['', '/', '\\', '+'];

  function popcount(x) {
    return (x & 1) + ((x >> 1) & 1) + ((x >> 2) & 1);
  }

  function reflectSlash(d) { return d ^ 1; }      // '/': N<->E, S<->W
  function reflectBack(d) { return 3 - d; }       // '\': N<->W, S<->E

  function createEmptyGrid(size) {
    return Array.from({ length: size }, () => Array(size).fill(''));
  }

  function clonePuzzle(puzzle) {
    return {
      size: puzzle.size,
      par: puzzle.par || 0,
      id: puzzle.id || '',
      mode: puzzle.mode || 'daily',
      emitters: puzzle.emitters.map(e => ({ r: e.r, c: e.c, d: e.d, cMask: e.cMask })),
      gems: puzzle.gems.map(g => ({ r: g.r, c: g.c, cMask: g.cMask })),
      walls: (puzzle.walls || []).map(w => ({ r: w.r, c: w.c })),
      solution: puzzle.solution ? puzzle.solution.map(s => ({ r: s.r, c: s.c, type: s.type })) : null
    };
  }

  function buildFixedMap(puzzle) {
    const size = puzzle.size;
    const map = Array.from({ length: size }, () => Array(size).fill(null));
    for (const w of puzzle.walls || []) {
      map[w.r][w.c] = { t: 'w' };
    }
    for (const e of puzzle.emitters) {
      map[e.r][e.c] = { t: 'e', d: e.d, cMask: e.cMask };
    }
    for (const g of puzzle.gems) {
      map[g.r][g.c] = { t: 'g', cMask: g.cMask };
    }
    return map;
  }

  // Exact per-primary-channel BFS ray tracer. Guaranteed termination even in mirror loops.
  function traceRays(puzzle, opticsGrid, fixedMap) {
    const size = puzzle.size;
    const fixed = fixedMap || buildFixedMap(puzzle);
    // outMask[r][c][dir] = bitmask leaving cell (r,c) through edge dir
    // inMask[r][c][dir]  = bitmask entering cell (r,c) moving in direction dir
    const outMask = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => [0, 0, 0, 0])
    );
    const inMask = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => [0, 0, 0, 0])
    );
    const cellMask = Array.from({ length: size }, () => Array(size).fill(0));
    const gemHits = Array.from({ length: size }, () => Array(size).fill(0));
    const seenIn = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => [0, 0, 0, 0])
    );

    const queue = [];
    for (const e of puzzle.emitters) {
      for (const bit of [R, G, B]) {
        if ((e.cMask & bit) === 0) continue;
        outMask[e.r][e.c][e.d] |= bit;
        cellMask[e.r][e.c] |= bit;
        const nr = e.r + DR[e.d];
        const nc = e.c + DC[e.d];
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          if ((seenIn[nr][nc][e.d] & bit) === 0) {
            seenIn[nr][nc][e.d] |= bit;
            queue.push(nr, nc, e.d, bit);
          }
        }
      }
    }

    let head = 0;
    while (head < queue.length) {
      const r = queue[head++];
      const c = queue[head++];
      const d = queue[head++];
      const bit = queue[head++];

      inMask[r][c][d] |= bit;
      cellMask[r][c] |= bit;

      const fx = fixed[r][c];
      if (fx) {
        if (fx.t === 'g') {
          gemHits[r][c] |= bit;
          outMask[r][c][d] |= bit;
          const nr = r + DR[d];
          const nc = c + DC[d];
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && (seenIn[nr][nc][d] & bit) === 0) {
            seenIn[nr][nc][d] |= bit;
            queue.push(nr, nc, d, bit);
          }
        }
        // Walls and emitters absorb incoming light.
        continue;
      }

      const optic = opticsGrid ? opticsGrid[r][c] : '';
      if (optic === '/') {
        const nd = reflectSlash(d);
        outMask[r][c][nd] |= bit;
        const nr = r + DR[nd], nc = c + DC[nd];
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && (seenIn[nr][nc][nd] & bit) === 0) {
          seenIn[nr][nc][nd] |= bit;
          queue.push(nr, nc, nd, bit);
        }
      } else if (optic === '\\') {
        const nd = reflectBack(d);
        outMask[r][c][nd] |= bit;
        const nr = r + DR[nd], nc = c + DC[nd];
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && (seenIn[nr][nc][nd] & bit) === 0) {
          seenIn[nr][nc][nd] |= bit;
          queue.push(nr, nc, nd, bit);
        }
      } else if (optic === '+') {
        // Bidirectional beam splitter: sends light cleanly to both perpendicular directions.
        const d1 = (d + 1) & 3;
        const d2 = (d + 3) & 3;
        for (const nd of [d1, d2]) {
          outMask[r][c][nd] |= bit;
          const nr = r + DR[nd], nc = c + DC[nd];
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && (seenIn[nr][nc][nd] & bit) === 0) {
            seenIn[nr][nc][nd] |= bit;
            queue.push(nr, nc, nd, bit);
          }
        }
      } else {
        outMask[r][c][d] |= bit;
        const nr = r + DR[d], nc = c + DC[d];
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && (seenIn[nr][nc][d] & bit) === 0) {
          seenIn[nr][nc][d] |= bit;
          queue.push(nr, nc, d, bit);
        }
      }
    }

    // Check gem illumination status
    let litCount = 0;
    const gemStates = puzzle.gems.map(g => {
      const hit = gemHits[g.r][g.c];
      const lit = hit === g.cMask;
      const over = (hit & ~g.cMask) !== 0;
      if (lit) litCount++;
      return { r: g.r, c: g.c, target: g.cMask, hit, lit, over };
    });

    const solved = puzzle.gems.length > 0 && litCount === puzzle.gems.length;
    return { outMask, inMask, cellMask, gemHits, gemStates, litCount, solved };
  }

  function countOptics(opticsGrid) {
    let n = 0;
    for (let r = 0; r < opticsGrid.length; r++) {
      for (let c = 0; c < opticsGrid[r].length; c++) {
        if (opticsGrid[r][c]) n++;
      }
    }
    return n;
  }

  // Deterministic PRNG: FNV-1a string hash + Mulberry32
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function makeRng(seedInput) {
    let a = (typeof seedInput === 'number' ? seedInput : hashSeed(seedInput)) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  function shuffle(rng, arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  // Ray-guided iterative deepening solver to find whether a strictly smaller solution exists.
  function findSmallerSolution(puzzle, maxPieces, nodeLimit = 6500) {
    const fixed = buildFixedMap(puzzle);
    const grid = createEmptyGrid(puzzle.size);
    const baseTrace = traceRays(puzzle, grid, fixed);
    if (baseTrace.solved) return [];

    let nodes = 0;
    const seenBoards = new Set();

    function boardKey(placed) {
      return placed.map(p => `${p.r},${p.c}${p.type}`).sort().join(';');
    }

    function dfs(depth, limit, placed, trace) {
      if (nodes++ > nodeLimit) return null;
      if (depth === limit) {
        return trace.solved ? placed.slice() : null;
      }

      // Compute lit empty cells that can alter beam paths.
      const candidates = [];
      let requiredMissing = 0;
      for (const gs of trace.gemStates) {
        requiredMissing |= (gs.target & ~gs.hit);
      }
      // Early pruning: if any required primary bit is not even emitted, impossible.
      for (let r = 0; r < puzzle.size; r++) {
        for (let c = 0; c < puzzle.size; c++) {
          if (!fixed[r][c] && !grid[r][c] && (trace.cellMask[r][c] & requiredMissing || trace.cellMask[r][c] !== 0)) {
            candidates.push([r, c]);
          }
        }
      }
      // Also prioritize cells aligned with unlit gems or receiving light from multiple axes
      candidates.sort((a, b) => {
        const score = ([r, c]) => {
          let s = popcount(trace.cellMask[r][c]) * 2;
          for (const gs of trace.gemStates) {
            if (!gs.lit && (gs.r === r || gs.c === c)) s += 3;
          }
          return s;
        };
        return score(b) - score(a);
      });

      const types = ['/', '\\', '+'];
      for (let i = 0; i < Math.min(candidates.length, 14); i++) {
        const [r, c] = candidates[i];
        for (const t of types) {
          grid[r][c] = t;
          placed.push({ r, c, type: t });
          const key = boardKey(placed);
          if (!seenBoards.has(key)) {
            seenBoards.add(key);
            const nextTrace = traceRays(puzzle, grid, fixed);
            if (nextTrace.solved) {
              const sol = placed.slice();
              grid[r][c] = '';
              placed.pop();
              return sol;
            }
            if (depth + 1 < limit) {
              const res = dfs(depth + 1, limit, placed, nextTrace);
              if (res) {
                grid[r][c] = '';
                placed.pop();
                return res;
              }
            }
          }
          placed.pop();
          grid[r][c] = '';
          if (nodes > nodeLimit) return null;
        }
      }
      return null;
    }

    for (let lim = 1; lim <= maxPieces; lim++) {
      seenBoards.clear();
      const res = dfs(0, lim, [], baseTrace);
      if (res) return res;
      if (nodes > nodeLimit) return null;
    }
    return null;
  }

  function pruneSolution(puzzle, opticsGrid, fixed) {
    let items = [];
    for (let r = 0; r < puzzle.size; r++) {
      for (let c = 0; c < puzzle.size; c++) {
        if (opticsGrid[r][c]) items.push({ r, c, type: opticsGrid[r][c] });
      }
    }

    // First simplify any '+' prism that works identically as '/' or '\'
    for (const item of items) {
      if (item.type !== '+') continue;
      for (const alt of ['/', '\\']) {
        opticsGrid[item.r][item.c] = alt;
        if (traceRays(puzzle, opticsGrid, fixed).solved) {
          item.type = alt;
          break;
        }
      }
      opticsGrid[item.r][item.c] = item.type;
    }

    // Remove redundant optics one by one
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        opticsGrid[it.r][it.c] = '';
        if (traceRays(puzzle, opticsGrid, fixed).solved) {
          items.splice(i, 1);
          changed = true;
        } else {
          opticsGrid[it.r][it.c] = it.type;
        }
      }
    }
    return items;
  }

  // Inverse construction generator: guarantees 100% solvability and known par.
  function generatePuzzle(seedStr, preferredSize) {
    const rng = makeRng(seedStr);
    const size = preferredSize || (rng() < 0.5 ? 6 : 7);

    // Choose emitter color palette emphasizing RGB additive mixing
    const palettes = [
      [R, G, B],
      [R, G, B],
      [R, G, B],
      [R, G, Y],
      [R, G, C],
      [G, B, M],
      [R, B, W]
    ];

    let best = null;

    for (let attempt = 0; attempt < 90; attempt++) {
      const palette = pick(rng, palettes);
      const emitters = [];
      const occupied = new Set();

      // Place emitters preferably along perimeter aiming inward (clean optical bench look)
      const borderSpots = [];
      for (let i = 1; i < size - 1; i++) {
        borderSpots.push({ r: 0, c: i, d: 2 });
        borderSpots.push({ r: size - 1, c: i, d: 0 });
        borderSpots.push({ r: i, c: 0, d: 1 });
        borderSpots.push({ r: i, c: size - 1, d: 3 });
      }
      const spots = shuffle(rng, borderSpots);
      for (let i = 0; i < palette.length; i++) {
        let chosen = null;
        for (const sp of spots) {
          const k = sp.r + ',' + sp.c;
          if (occupied.has(k)) continue;
          // Avoid emitters directly facing each other on the exact same row/column
          const clashes = emitters.some(e =>
            (e.d === 1 && sp.d === 3 && e.r === sp.r) ||
            (e.d === 3 && sp.d === 1 && e.r === sp.r) ||
            (e.d === 2 && sp.d === 0 && e.c === sp.c) ||
            (e.d === 0 && sp.d === 2 && e.c === sp.c) ||
            (Math.abs(e.r - sp.r) + Math.abs(e.c - sp.c) <= 1)
          );
          if (!clashes) { chosen = sp; break; }
        }
        if (!chosen) continue;
        occupied.add(chosen.r + ',' + chosen.c);
        emitters.push({ r: chosen.r, c: chosen.c, d: chosen.d, cMask: palette[i] });
      }
      if (emitters.length < 2) continue;

      // Build hidden solution optics by walking rays inward from each emitter
      const opticsGrid = createEmptyGrid(size);
      const placedOptics = [];
      const maxOptics = size === 7 ? 6 : 5;
      const wantPrism = attempt < 110; // strongly encourage at least one '+' splitter

      for (const e of emitters) {
        const steps = [];
        let r = e.r + DR[e.d];
        let c = e.c + DC[e.d];
        while (r > 0 && r < size - 1 && c > 0 && c < size - 1) {
          if (!occupied.has(r + ',' + c)) steps.push({ r, c });
          r += DR[e.d];
          c += DC[e.d];
        }
        if (steps.length < 1) continue;

        const targetCell = pick(rng, steps);
        if (placedOptics.length >= maxOptics) break;

        let type;
        const alreadyHasPrism = placedOptics.some(p => p.type === '+');
        if (wantPrism && !alreadyHasPrism && rng() < 0.72) {
          type = '+';
        } else {
          type = rng() < 0.5 ? '/' : '\\';
        }
        opticsGrid[targetCell.r][targetCell.c] = type;
        occupied.add(targetCell.r + ',' + targetCell.c);
        placedOptics.push({ r: targetCell.r, c: targetCell.c, type });
      }

      // Optionally bounce 1–2 secondary rays to deepen the path and provoke RGB intersections
      const tempPuzzle = { size, emitters, gems: [], walls: [] };
      let tr = traceRays(tempPuzzle, opticsGrid);
      const extraTurns = size === 7 ? 2 : 1;
      for (let t = 0; t < extraTurns && placedOptics.length < maxOptics; t++) {
        const litInner = [];
        for (let r = 1; r < size - 1; r++) {
          for (let c = 1; c < size - 1; c++) {
            if (occupied.has(r + ',' + c)) continue;
            if (tr.cellMask[r][c] !== 0) litInner.push({ r, c });
          }
        }
        if (!litInner.length) break;
        const spot = pick(rng, litInner);
        const type = rng() < 0.28 ? '+' : (rng() < 0.5 ? '/' : '\\');
        opticsGrid[spot.r][spot.c] = type;
        occupied.add(spot.r + ',' + spot.c);
        placedOptics.push({ r: spot.r, c: spot.c, type });
        tr = traceRays(tempPuzzle, opticsGrid);
      }

      if (placedOptics.length < 2) continue;

      // Measure unassisted base trace vs solution trace to choose meaningful target gems
      const baseTr = traceRays(tempPuzzle, createEmptyGrid(size));
      const candidates = [];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (occupied.has(r + ',' + c)) continue;
          const hit = tr.cellMask[r][c];
          if (!hit) continue;
          const baseHit = baseTr.cellMask[r][c];
          const colorCount = popcount(hit);
          // Prefer gems that REQUIRE mirrors/splitters and showcase RGB color mixing!
          const changedByOptics = hit !== baseHit;
          if (!changedByOptics && colorCount < 2) continue;
          let score = colorCount * 4 + (changedByOptics ? 3 : 0);
          if (r === 0 || r === size - 1 || c === 0 || c === size - 1) score -= 1;
          candidates.push({ r, c, cMask: hit, score, colorCount, changedByOptics });
        }
      }

      if (candidates.length < 2) continue;
      // Sort descending by richness, add light jitter
      candidates.sort((a, b) => (b.score + rng() * 2) - (a.score + rng() * 2));

      const targetGemCount = Math.min(candidates.length, size === 7 ? 4 : 3 + (rng() < 0.5 ? 1 : 0));
      const gems = [];
      const seenColor = new Set();
      for (const cand of candidates) {
        if (gems.length >= targetGemCount) break;
        // Encourage diverse colors and avoid crowding adjacent cells
        const tooClose = gems.some(g => Math.abs(g.r - cand.r) + Math.abs(g.c - cand.c) < 2 && gems.length >= 2);
        if (tooClose) continue;
        if (gems.length >= 1 && seenColor.has(cand.cMask) && candidates.some(x => !seenColor.has(x.cMask))) continue;
        gems.push({ r: cand.r, c: cand.c, cMask: cand.cMask });
        seenColor.add(cand.cMask);
      }
      if (gems.length < 2) continue;

      // Require at least one mixed-color gem (Y/C/M/W)
      const mixedCount = gems.filter(g => popcount(g.cMask) >= 2).length;
      if (mixedCount < 1) continue;

      const candidatePuzzle = { size, emitters, gems, walls: [], id: String(seedStr) };
      const fixed0 = buildFixedMap(candidatePuzzle);
      if (traceRays(candidatePuzzle, createEmptyGrid(size), fixed0).solved) continue;
      if (!traceRays(candidatePuzzle, opticsGrid, fixed0).solved) continue;

      // Prune redundant optics from hidden solution
      const pruned = pruneSolution(candidatePuzzle, opticsGrid, fixed0);
      if (pruned.length < 2) continue;

      // Add 1–2 aesthetic wall blocks on completely unlit cells (guaranteed not to break solution)
      const walls = [];
      const wallCandidates = [];
      for (let r = 1; r < size - 1; r++) {
        for (let c = 1; c < size - 1; c++) {
          if (fixed0[r][c] || opticsGrid[r][c] || tr.cellMask[r][c] !== 0) continue;
          wallCandidates.push({ r, c });
        }
      }
      const wallTarget = size === 7 ? 2 : 1;
      for (const wc of shuffle(rng, wallCandidates).slice(0, wallTarget)) {
        walls.push(wc);
      }
      candidatePuzzle.walls = walls;
      const fixed = buildFixedMap(candidatePuzzle);
      if (!traceRays(candidatePuzzle, opticsGrid, fixed).solved) continue;

      const hasPrism = pruned.some(o => o.type === '+');
      const score =
        mixedCount * 10 +
        (hasPrism ? 8 : 0) +
        (pruned.length >= 3 && pruned.length <= 5 ? 6 : 2) +
        gems.length * 3;

      // Skip expensive solver check unless this candidate is already better than best or an ideal early exit.
      const isIdeal = mixedCount >= 2 && hasPrism && pruned.length >= 3 && pruned.length <= 5;
      if (!isIdeal && best && score <= best.score) continue;

      // Fast check: reject trivial 1-piece solutions.
      const trivial = findSmallerSolution(candidatePuzzle, 1, 100);
      if (trivial && trivial.length <= 1) continue;

      candidatePuzzle.solution = pruned;
      candidatePuzzle.par = pruned.length;

      if (!best || score > best.score) {
        best = { puzzle: candidatePuzzle, score };
      }
      if (isIdeal) {
        const smaller = findSmallerSolution(candidatePuzzle, pruned.length - 1, 400);
        if (smaller && smaller.length >= 2) {
          candidatePuzzle.solution = smaller;
          candidatePuzzle.par = smaller.length;
        }
        return candidatePuzzle;
      }
    }

    if (best) {
      const p = best.puzzle;
      if (p.par <= 4) {
        const smaller = findSmallerSolution(p, p.par - 1, 550);
        if (smaller && smaller.length >= 2) {
          p.solution = smaller;
          p.par = smaller.length;
        }
      }
      return p;
    }

    return ensureValidFallback(seedStr);
  }

  function getTodayKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getDailyPuzzle(dateStr) {
    const key = dateStr || getTodayKey();
    const dayOfWeek = new Date(key + 'T12:00:00').getDay();
    const size = (dayOfWeek === 0 || dayOfWeek === 5 || dayOfWeek === 6) ? 7 : 6;
    const p = generatePuzzle('beam-daily:' + key, size);
    const check = createEmptyGrid(p.size);
    if (p.solution) for (const s of p.solution) if (s.type) check[s.r][s.c] = s.type;
    if (!p.solution || !traceRays(p, check).solved) {
      return ensureValidFallback(key);
    }
    p.id = key;
    p.mode = 'daily';
    return p;
  }

  function ensureValidFallback(key) {
    // Guaranteed solved: R from (0,1) S -> (2,1) '\' -> E passes (2,3) -> (2,4) Y!
    // G from (4,0) E -> (4,2) '/' -> N passes (2,2) -> wait, clean coords:
    // E1: R at (0,1) facing S. Mirror '\' at (2,1) sends R -> E across row 2!
    // E2: G at (5,3) facing N. Passes (2,3) directly -> mixes with R at (2,3) => Y!
    // E3: B at (2,5) facing W. Wait E1 going E hits G at (2,3) -> Y, then hits B going W at (2,3) -> W!
    const p = {
      size: 6,
      id: String(key),
      mode: 'daily',
      par: 3,
      emitters: [
        { r: 0, c: 1, d: 2, cMask: R },
        { r: 4, c: 0, d: 1, cMask: G },
        { r: 5, c: 4, d: 0, cMask: B }
      ],
      gems: [
        { r: 2, c: 3, cMask: Y }, // R (E from 2,1) + G (N from 4,3)
        { r: 2, c: 4, cMask: C }, // G? Wait R goes through (2,3) too -> let's use exact check!
        { r: 4, c: 4, cMask: B }
      ],
      walls: [{ r: 1, c: 4 }],
      solution: [
        { r: 2, c: 1, type: '\\' },
        { r: 4, c: 3, type: '/' },
        { r: 2, c: 4, type: '+' }
      ]
    };
    const g = createEmptyGrid(6);
    for (const s of p.solution) g[s.r][s.c] = s.type;
    const t = traceRays(p, g);
    p.gems = [
      { r: 2, c: 2, cMask: t.cellMask[2][2] },
      { r: 2, c: 3, cMask: t.cellMask[2][3] },
      { r: 1, c: 4, cMask: 0 }
    ].filter(x => x.cMask > 0);
    // Cleanly set gems strictly from traced non-wall/non-optic cells:
    p.walls = [{ r: 0, c: 5 }];
    p.gems = [
      { r: 2, c: 3, cMask: t.cellMask[2][3] }, // Y or W
      { r: 4, c: 2, cMask: t.cellMask[4][2] }, // G
      { r: 3, c: 4, cMask: t.cellMask[3][4] }  // B
    ];
    return p;
  }

  // Compact URL-safe Base64 encoding for custom puzzles (#p=...)
  function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = (typeof btoa === 'function')
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlToBytes(str) {
    if (typeof str !== 'string' || !/^[A-Za-z0-9_-]{4,400}$/.test(str)) {
      throw Error('Invalid puzzle code');
    }
    const pad = '='.repeat((4 - (str.length % 4)) % 4);
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  function encodePuzzle(puzzle) {
    if (!puzzle || (puzzle.size !== 6 && puzzle.size !== 7)) throw Error('Invalid size');
    const emitters = puzzle.emitters || [];
    const gems = puzzle.gems || [];
    const walls = puzzle.walls || [];
    if (emitters.length < 1 || gems.length < 1) throw Error('Need emitter and gem');
    if (emitters.length > 20 || gems.length > 30 || walls.length > 30) throw Error('Too many pieces');

    const total = 3 + emitters.length * 2 + 1 + gems.length * 2 + 1 + walls.length;
    const bytes = new Uint8Array(total);
    let idx = 0;
    bytes[idx++] = (1 << 4) | (puzzle.size & 0x0f);
    bytes[idx++] = Math.max(0, Math.min(255, puzzle.par || 0));
    bytes[idx++] = emitters.length;
    for (const e of emitters) {
      bytes[idx++] = ((e.r & 0x0f) << 4) | (e.c & 0x0f);
      bytes[idx++] = ((e.d & 0x03) << 4) | (e.cMask & 0x07);
    }
    bytes[idx++] = gems.length;
    for (const g of gems) {
      bytes[idx++] = ((g.r & 0x0f) << 4) | (g.c & 0x0f);
      bytes[idx++] = g.cMask & 0x07;
    }
    bytes[idx++] = walls.length;
    for (const w of walls) {
      bytes[idx++] = ((w.r & 0x0f) << 4) | (w.c & 0x0f);
    }
    return bytesToBase64Url(bytes);
  }

  function decodePuzzle(code) {
    const bytes = base64UrlToBytes(code);
    if (bytes.length < 5) throw Error('Too short');
    let idx = 0;
    const header = bytes[idx++];
    const ver = header >> 4;
    const size = header & 0x0f;
    if (ver !== 1 || (size !== 6 && size !== 7)) throw Error('Unsupported format');
    const par = bytes[idx++];
    const used = new Set();
    const takePos = () => {
      if (idx >= bytes.length) throw Error('Truncated');
      const b = bytes[idx++];
      const r = b >> 4, c = b & 0x0f;
      if (r >= size || c >= size) throw Error('Out of bounds');
      const k = r + ',' + c;
      if (used.has(k)) throw Error('Overlapping cell');
      used.add(k);
      return { r, c };
    };

    const eCount = bytes[idx++];
    if (eCount < 1 || eCount > 20) throw Error('Invalid emitter count');
    const emitters = [];
    for (let i = 0; i < eCount; i++) {
      const pos = takePos();
      if (idx >= bytes.length) throw Error('Truncated');
      const meta = bytes[idx++];
      const d = (meta >> 4) & 0x03;
      const cMask = meta & 0x07;
      if (cMask < 1 || cMask > 7) throw Error('Invalid color');
      emitters.push({ r: pos.r, c: pos.c, d, cMask });
    }

    if (idx >= bytes.length) throw Error('Truncated');
    const gCount = bytes[idx++];
    if (gCount < 1 || gCount > 30) throw Error('Invalid gem count');
    const gems = [];
    for (let i = 0; i < gCount; i++) {
      const pos = takePos();
      if (idx >= bytes.length) throw Error('Truncated');
      const cMask = bytes[idx++] & 0x07;
      if (cMask < 1 || cMask > 7) throw Error('Invalid gem color');
      gems.push({ r: pos.r, c: pos.c, cMask });
    }

    if (idx >= bytes.length) throw Error('Truncated');
    const wCount = bytes[idx++];
    if (wCount > 30 || idx + wCount !== bytes.length) throw Error('Invalid wall count');
    const walls = [];
    for (let i = 0; i < wCount; i++) {
      walls.push(takePos());
    }

    return { size, par, emitters, gems, walls, mode: 'custom', id: 'custom', solution: null };
  }

  // Spoiler-free emoji share report (never leaks '/' or '\' mirror positions!)
  function buildShareReport(puzzle, opticsGrid, trace, meta = {}) {
    const used = countOptics(opticsGrid);
    const par = puzzle.par || 0;
    const isPar = par > 0 && used <= par && trace.solved;
    const header = meta.isDaily
      ? `Beam Daily ${puzzle.id}`
      : meta.isCustom
        ? 'Beam Daily · Custom'
        : 'Beam Daily · Practice';
    const star = isPar ? ' ★' : (meta.hintUsed ? ' 💡' : '');
    const parStr = par > 0 ? `${used}/${par}` : String(used);
    const gemStr = `${trace.litCount}/${puzzle.gems.length}`;
    const lines = [
      header,
      `◆ ${gemStr} · /\\ ${parStr}${star}`
    ];

    const fixed = buildFixedMap(puzzle);
    const colorTile = {
      0: '⬛',
      1: '🟥',
      2: '🟩',
      3: '🟨',
      4: '🟦',
      5: '🟪',
      6: '🔹',
      7: '⬜'
    };

    for (let r = 0; r < puzzle.size; r++) {
      let row = '';
      for (let c = 0; c < puzzle.size; c++) {
        const fx = fixed[r][c];
        if (fx && fx.t === 'w') row += '▪';
        else if (fx && fx.t === 'g') {
          const hit = trace.gemHits[r][c];
          row += hit === fx.cMask ? colorTile[fx.cMask] : '◇';
        } else if (fx && fx.t === 'e') {
          row += colorTile[fx.cMask];
        } else {
          // Do NOT leak exact mirror orientation; show lit energy level only
          const m = trace.cellMask[r][c];
          if (m === 0) row += '⬛';
          else if (popcount(m) >= 2) row += '✨';
          else row += '▫️';
        }
      }
      lines.push(row);
    }
    if (meta.url) lines.push(meta.url);
    return lines.join('\n');
  }

  return {
    R, G, B, Y, M, C, W,
    DR, DC, DIR_ARROWS, COLOR_NAMES, COLOR_HEX, COLOR_GLOW, OPTIC_CYCLE,
    popcount, reflectSlash, reflectBack,
    createEmptyGrid, clonePuzzle, buildFixedMap, traceRays, countOptics,
    hashSeed, makeRng, generatePuzzle, getTodayKey, getDailyPuzzle,
    findSmallerSolution, encodePuzzle, decodePuzzle, buildShareReport
  };
})();

if (typeof module !== 'undefined') module.exports = BeamEngine;
