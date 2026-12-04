// Hero.island.tsx's ASCII scene cycler. Fourteen ten-second scenes drawn into
// a <pre> as plain characters, no canvas or library. Six are engineering
// scenes (a rotating token torus, a coding tunnel, a git log --graph, a
// rebase, a compile loop, a call stack); eight are AI-engineering scenes (a
// token stream with next-token odds, vector search, provider failover behind
// a circuit breaker, an attention heatmap, a RAG pipeline, a neural-net
// forward pass, a tokenizer split and an agent loop with an approval gate). Every transition uses the same reading-order "print" mask as the
// rest of the terminal chrome, so a scene change reads as one continuous
// typing pass. Ported from the Claude Design source (Portfolio v2.dc.html).
// A still of the first scene, as the HTML for the <pre>. Rendered into the
// server HTML so the hero's largest element paints without waiting for any
// JavaScript (that was the page's LCP). Deterministic: fixed clock, no random.
export function heroArtStill(): string {
  const box = { innerHTML: '' };
  startHeroArt(box as HTMLPreElement, true);
  return box.innerHTML;
}

export function startHeroArt(el: HTMLPreElement, still = false): () => void {
  const COLS = 48;
  const ROWS = 23;
  const CELLS = COLS * ROWS;
  const CX = (COLS - 1) / 2;
  const CY = (ROWS - 1) / 2;
  const ASPECT = 1.6; // a cell is ~1.6x taller than wide
  // DIM is a full-strength colour, not a dimmed one: it carries captions,
  // deleted diff lines and status text, all of which must stay readable.
  const ACCENT = 2;
  const MID = 3;
  const DIM = 1;
  const ch = new Array<string>(CELLS);
  const tone = new Uint8Array(CELLS);
  const zb = new Float32Array(CELLS);
  let SC = 21; // unit -> cell scale, set per scene

  const ux = (x: number) => CX + x * SC;
  const uy = (y: number) => CY - y * (SC / ASPECT);
  const put = (c: number, r: number, g: string, tn: number) => {
    c = Math.round(c);
    r = Math.round(r);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    const k = r * COLS + c;
    ch[k] = g;
    tone[k] = tn;
  };
  const text = (c: number, r: number, s: string, tn: number) => {
    for (let i = 0; i < s.length; i++) put(c + i, r, s[i], tn);
  };

  // Tokens must run along whichever axis has screen width — a word cannot
  // read across a shape only four columns wide. Every tape below is indexed
  // circumferentially for that reason.
  const tape = (words: string[]) => words.join('');
  const glyph = (s: string, i: number) => {
    const g = s[((i % s.length) + s.length) % s.length];
    return g === ' ' ? '·' : g;
  };

  // Helpers for the AI scenes. `hash` is a stable 0..1 value per (a, b) so a
  // scene's "random" data never changes between frames; `line` walks the cells
  // between two points; `typedLen` is how many characters of a string a
  // typewriter has printed `ms` per character after `start`.
  const hash = (a: number, b: number) => {
    let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const line = (c0: number, r0: number, c1: number, r1: number, cb: (c: number, r: number, f: number) => void) => {
    const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0), 1);
    for (let i = 0; i <= n; i++) cb(Math.round(c0 + ((c1 - c0) * i) / n), Math.round(r0 + ((r1 - r0) * i) / n), i / n);
  };
  const typedLen = (local: number, start: number, ms: number, len: number) =>
    Math.max(0, Math.min(len, Math.floor((local - start) / ms)));
  const caret = (c: number, r: number, t: number) => put(c, r, Math.floor(t / 460) % 2 ? '█' : ' ', ACCENT);

  /* 1 · token torus — keywords wrapped onto a rotating solid */
  const torus = (() => {
    const TAPE = ['const ', 'let ', '=> ', 'async ', 'await ', 'return ', 'if ', 'for ', 'type ', 'import '].join('');
    const RING = 0.62, TUBE = 0.3, TILT = 1.05;
    const ct = Math.cos(TILT), stl = Math.sin(TILT);
    const pts: [number, number, number, number, number, number, string][] = [];
    const US = 260, VS = 22;
    for (let iu = 0; iu < US; iu++) {
      const u = (iu / US) * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
      const g = TAPE[Math.floor((iu / US) * TAPE.length) % TAPE.length];
      for (let iv = 0; iv < VS; iv++) {
        const v = (iv / VS) * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
        const rr = RING + TUBE * cv;
        pts.push([rr * cu, TUBE * sv, rr * su, cv * cu, sv, cv * su, g === ' ' ? '·' : g]);
      }
    }
    return (t: number) => {
      zb.fill(-9);
      const a = t * 0.00036, ca = Math.cos(a), sa = Math.sin(a);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        let x = p[0] * ca + p[2] * sa, z = p[2] * ca - p[0] * sa, y = p[1];
        const y2 = y * ct - z * stl; z = y * stl + z * ct; y = y2;
        let nx = p[3] * ca + p[5] * sa, nz = p[5] * ca - p[3] * sa, ny = p[4];
        const n2 = ny * ct - nz * stl; nz = ny * stl + nz * ct; ny = n2;
        const c = Math.round(ux(x)), r = Math.round(uy(y));
        if (c < 0 || c >= COLS || r < 0 || r >= ROWS) continue;
        const k = r * COLS + c;
        if (z <= zb[k]) continue;
        zb[k] = z;
        ch[k] = p[6];
        const lum = nx * -0.4 + ny * 0.5 + nz * 0.77;
        tone[k] = nz < 0 ? DIM : lum > 0.35 ? ACCENT : MID;
      }
    };
  })();

  /* 2 · coding tunnel — keyword rings running past the viewer */
  const tunnel = (() => {
    const T = tape(['while ', 'for ', 'if ', 'else ', 'break ', 'continue ']);
    const RINGS = 16, US = 110, NEAR = 0.30, FAR = 3.9, RAD = 9;
    return (t: number) => {
      zb.fill(-9);
      // Rings advance toward the viewer; the phase keeps the march seamless
      // as each ring recycles to the back.
      const phase = ((t * 0.00048) % 1 + 1) % 1;
      for (let ri = RINGS - 1; ri >= 0; ri--) {
        const dz = NEAR + ((ri + phase) / RINGS) * (FAR - NEAR);
        const rad = RAD / dz;
        const spin = t * 0.00016 + ri * 0.11;
        for (let iu = 0; iu < US; iu++) {
          const u = (iu / US) * Math.PI * 2 + spin;
          const c = Math.round(CX + Math.cos(u) * rad);
          const r = Math.round(CY - (Math.sin(u) * rad) / ASPECT);
          if (c < 0 || c >= COLS || r < 0 || r >= ROWS) continue;
          const k = r * COLS + c;
          if (-dz <= zb[k]) continue;
          zb[k] = -dz;
          ch[k] = glyph(T, Math.floor((iu / US) * T.length * 2) + ri);
          tone[k] = dz < 0.85 ? ACCENT : dz < 1.9 ? MID : DIM;
        }
      }
    };
  })();

  /* 3 · commit graph */
  const gitlog = (t: number) => {
    // Lanes sit close to the spine so a branch reads as a lane peeling off,
    // not as a wide empty rectangle.
    const L0 = 4, L1 = 8, L2 = 12, TX = 16;
    const branch = (lane: number, top: number, bottom: number) => {
      put(L0, top, '├', MID);
      for (let c = L0 + 1; c < lane; c++) put(c, top, '─', MID);
      put(lane, top, '┐', MID);
      for (let r = top + 1; r < bottom; r++) put(lane, r, '│', MID);
      put(lane, bottom, '┘', MID);
      for (let c = L0 + 1; c < lane; c++) put(c, bottom, '─', MID);
      // Right-facing tee: the run leaves the spine rightward on both rows.
      put(L0, bottom, '├', MID);
    };
    const LOG: [number, number, string, string, number][] = [
      [2, L0, '7f3a1c', 'feat: assistant panel', 1],
      [4, L1, '4ee7d2', 'wip: pgvector recall', 0],
      [6, L0, 'c21b90', 'fix: tenant cache key', 0],
      [8, L2, '18cc5e', 'chore: bump axum', 0],
      [10, L0, '9b0a44', 'merge: retrieval', 0],
      [12, L1, '5d9e7b', 'test: e2e inbox', 0],
      [14, L0, 'a3f612', 'feat: admin dash', 0],
      [16, L0, '0001aa', 'init: workspace', 0],
    ];
    text(2, 0, '$ git log --graph', MID);
    for (let r = 2; r <= 16; r++) put(L0, r, '│', MID);
    branch(L1, 3, 5);
    branch(L2, 7, 9);
    branch(L1, 11, 13);
    for (const [r, lane, hash, msg, head] of LOG) {
      put(lane, r, '●', head ? ACCENT : MID);
      text(TX, r, hash, DIM);
      text(TX + 7, r, msg, head ? ACCENT : MID);
      if (head) put(TX + 8 + msg.length, r, Math.floor(t / 520) % 2 ? '█' : ' ', ACCENT);
    }
  };

  /* 4 · rebase — a patch applying itself hunk by hunk */
  const rebase = (_t: number, st: number) => {
    const LINES: [string, string][] = [
      [' ', 'export function resolveTenant(req) {'],
      ['-', "  const id = req.headers['x-tenant'];"],
      ['-', '  return db.tenant(id);'],
      ['+', '  const id = parseTenant(req);'],
      ['+', '  if (!id) throw new TenantError();'],
      ['+', '  return db.tenant.scoped(id);'],
      [' ', '}'],
    ];
    text(2, 1, 'diff --git a/tenant.ts', MID);
    text(2, 2, '@@ -14,6 +14,8 @@', DIM);
    const applied = Math.max(0, Math.floor((st - 1400) / 1500));
    let r = 4, add = 0;
    for (const [sign, code] of LINES) {
      if (sign === '+') {
        if (add++ >= applied) { r++; continue; }
        put(2, r, '+', ACCENT);
        text(4, r, code, ACCENT);
      } else if (sign === '-') {
        put(2, r, '-', DIM);
        text(4, r, code, DIM);
      } else {
        text(4, r, code, MID);
      }
      r++;
    }
    if (applied >= 3) {
      text(4, 13, '3 insertions(+), 2 deletions(-)', MID);
      text(4, 15, 'ok  rebased onto main', DIM);
    } else {
      text(4, 13, 'applying hunk ' + Math.min(applied + 1, 3) + ' of 3', DIM);
    }
  };

  /* 5 · compile loop — a snippet types itself, then reports */
  const compile = (t: number, st: number) => {
    // The command travels with its snippet — tsc cannot compile Rust, and
    // this runs in front of the audience that would notice.
    const SNIPS = [
      { cmd: '$ tsc --watch', ok: 'ok  compiled in 0.34s',
        lines: ['const useTenant = () => {', '  const id = inject(TenantId);', '  return computed(() =>', '    store.byId(id));', '};'] },
      { cmd: '$ cargo watch -x check', ok: 'ok  checked in 1.12s',
        lines: ['async fn embed(doc: &Doc)', '  -> Result<Vec<f32>> {', '  let chunks = split(doc);', '  model.encode(chunks).await', '}'] },
    ];
    const snip = SNIPS[Math.floor(st / 5000) % SNIPS.length];
    const local = st % 5000;
    const joined = snip.lines.join('\n');
    const n = Math.min(joined.length, Math.floor(local / 20));
    text(2, 1, snip.cmd, MID);
    let r = 3, c = 4;
    for (let i = 0; i < n; i++) {
      const g = joined[i];
      if (g === '\n') { r++; c = 4; continue; }
      put(c++, r, g, ACCENT);
    }
    if (n < joined.length) {
      put(c, r, Math.floor(t / 420) % 2 ? '█' : ' ', ACCENT);
    } else {
      const done = local - joined.length * 20;
      if (done > 260) text(4, r + 2, snip.ok, MID);
      if (done > 820) text(4, r + 3, 'watching for changes', DIM);
    }
  };

  /* 6 · call stack — frames pushing and popping in a wave */
  const callstack = (() => {
    const FRAMES = ['main()', 'bootstrap()', 'resolveTenant()', 'loadInbox()', 'query(sql)', 'embed(chunk)', 'rank(hits)'];
    const N = FRAMES.length;
    return (_t: number, st: number) => {
      // Depth climbs to N, then unwinds — a ripple through the stack.
      const cyc = (st % 4200) / 4200;
      const depth = Math.max(1, cyc < 0.55 ? Math.ceil((cyc / 0.55) * N) : Math.ceil((1 - (cyc - 0.55) / 0.45) * N));
      text(2, 0, '$ node --inspect', MID);
      for (let i = 0; i < depth; i++) {
        const r = 2 + i, ind = 2 + i * 2, live = i === depth - 1;
        for (let g = 0; g < i; g++) put(2 + g * 2, r, '│', DIM);
        put(ind, r, live ? '▸' : '┌', live ? ACCENT : MID);
        text(ind + 2, r, FRAMES[i] + ' {', live ? ACCENT : MID);
      }
      // Closers unwind below the deepest frame, mirroring the push.
      for (let i = depth - 1; i >= 0; i--) {
        const r = 2 + depth + (depth - 1 - i), ind = 2 + i * 2;
        for (let g = 0; g < i; g++) put(2 + g * 2, r, '│', DIM);
        put(ind, r, '└', MID);
        text(ind + 2, r, '}', MID);
      }
      if (depth === N) text(4, 2 + depth * 2, 'depth ' + N + '  ok', DIM);
    };
  })();

  /* 7 · token stream — a reply typing itself, with the odds for each next token */
  const tokenStream = (() => {
    const TOK: [string, number][][] = [
      [['Your', .71], ['The', .14], ['Order', .08]],
      [[' order', .83], [' package', .09], [' item', .05]],
      [[' shipped', .62], [' is', .21], [' was', .09]],
      [[' on', .55], [' yesterday', .22], [' today', .12]],
      [[' Tuesday', .48], [' Monday', .27], [' Friday', .11]],
      [[' and', .60], [',', .25], ['.', .10]],
      [[' arrives', .52], [' will', .30], [' is', .10]],
      [[' tomorrow', .64], [' Thursday', .20], [' soon', .09]],
      [['.', .91], ['!', .05], [' by', .02]],
    ];
    const START = 700, STEP = 700;
    return (t: number, st: number) => {
      text(2, 0, '$ stream --model sonnet', MID);
      text(2, 2, '> where is my order?', DIM);
      const n = Math.max(0, Math.min(TOK.length, Math.floor((st - START) / STEP)));
      let c = 2, r = 4;
      for (let i = 0; i < n; i++) {
        let s = TOK[i][0][0];
        if (c + s.length > 45) { r++; c = 2; s = s.trimStart(); }
        text(c, r, s, i === n - 1 ? ACCENT : MID);
        c += s.length;
      }
      if (n < TOK.length) caret(c, r, t);

      for (let k = 2; k < 44; k++) put(k, 9, '─', DIM);
      text(2, 10, 'next token', DIM);
      if (n < TOK.length) {
        const frac = st < START ? 0 : ((st - START) % STEP) / STEP;
        const grow = Math.min(1, 0.25 + frac * 1.2);
        TOK[n].forEach(([tok, p], i) => {
          const rr = 12 + i, tn = i === 0 ? ACCENT : MID;
          text(2, rr, p.toFixed(2), tn);
          text(8, rr, '█'.repeat(Math.max(1, Math.round(p * 18 * grow))), tn);
          text(28, rr, '"' + tok.trim() + '"', i === 0 ? ACCENT : DIM);
        });
      } else {
        text(2, 12, 'ok  9 tokens · 0.41s', MID);
        text(2, 13, 'stop_reason: end_turn', DIM);
      }
    };
  })();

  /* 8 · vector search — a query drops into embedding space and finds its neighbours */
  const vectors = (() => {
    const rnd = (() => { let s = 7; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; })();
    const CENTERS: [number, number][] = [[10, 6], [34, 6], [25, 14]];
    const pts: [number, number][] = [];
    const seen = new Set<number>();
    while (pts.length < 52) {
      const [cc, cr] = CENTERS[pts.length % 3];
      const c = Math.round(cc + (rnd() + rnd() + rnd() - 1.5) * 12);
      const r = Math.round(cr + (rnd() + rnd() + rnd() - 1.5) * 4.5);
      if (c < 2 || c > 45 || r < 2 || r > 17 || seen.has(r * COLS + c)) continue;
      seen.add(r * COLS + c);
      pts.push([c, r]);
    }
    const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * ASPECT);
    const QUERIES = ([[13, 7], [33, 7], [25, 13]] as [number, number][]).map((q) => {
      const order = pts.map((p, i) => [dist(p, q), i] as [number, number]).sort((a, b) => a[0] - b[0]);
      return { q, near: order.slice(0, 4), d4: order[3][0] };
    });
    return (_t: number, st: number) => {
      const seg = HOLD / 3;
      const qi = Math.min(2, Math.floor(st / seg));
      const cyc = (st - qi * seg) / seg;
      const { q, near, d4 } = QUERIES[qi];
      text(2, 0, '$ select * order by emb <=> $q limit 4', MID);
      const R = cyc < 0.2 ? 0 : cyc < 0.65 ? d4 * 1.1 * ((cyc - 0.2) / 0.45) : d4 * 1.1;
      if (R > 0 && cyc < 0.65) {
        for (let a = 0; a < 96; a++) {
          const an = (a / 96) * Math.PI * 2;
          put(q[0] + Math.cos(an) * R, q[1] + (Math.sin(an) * R) / ASPECT, '·', MID);
        }
      }
      const hit = new Set(near.map((n) => n[1]));
      pts.forEach((p, i) => {
        if (cyc >= 0.65 && hit.has(i)) put(p[0], p[1], '●', ACCENT);
        else if (R > 0 && dist(p, q) < R) put(p[0], p[1], '•', MID);
        else put(p[0], p[1], '•', DIM);
      });
      const qr = cyc < 0.2 ? 2 + (q[1] - 2) * (1 - Math.pow(1 - cyc / 0.2, 2)) : q[1];
      put(q[0], qr, '◆', ACCENT);
      if (cyc >= 0.65) {
        text(2, 19, 'top-4 cosine', DIM);
        near.forEach(([d], i) => text(15 + i * 6, 19, (0.99 - d * 0.03).toFixed(2), i === 0 ? ACCENT : MID));
      }
      if (cyc >= 0.8) text(2, 21, 'ok  4 rows · hnsw ef_search=40', MID);
    };
  })();

  /* 9 · provider failover — a circuit opens, traffic reroutes, then it recovers */
  const failover = (t: number, st: number) => {
    text(2, 0, '$ route --chain openai,anthropic,gemini', MID);
    const waiting = st >= 2500 && st < 3700;
    const open = st >= 3700 && st < 7500;
    const half = st >= 7500 && st < 9000;
    const fallback = open || half;
    const timeouts = st < 2900 ? 1 : st < 3300 ? 2 : 3;
    const note0 = waiting ? 'timeout ' + timeouts + '/3' : open ? 'skipped' : half ? 'probe 1 req' : 'serving';
    const rows: [string, string, string][] = [
      ['openai', open ? 'open' : half ? 'half-open' : 'closed', note0],
      ['anthropic', 'closed', fallback ? 'serving' : 'standby'],
      ['gemini', 'closed', 'standby'],
    ];
    rows.forEach(([name, state, note], i) => {
      const r = 3 + i * 3;
      const serving = i === 0 ? !fallback : i === 1 && fallback;
      const tn = serving ? ACCENT : state === 'open' ? DIM : MID;
      const sym = state === 'open' ? '○' : state === 'half-open' ? (Math.floor(t / 300) % 2 ? '●' : '○') : '●';
      put(2, r, sym, tn);
      text(4, r, name.padEnd(10), tn);
      text(15, r, state.padEnd(10), tn);
      text(26, r, note, serving ? ACCENT : DIM);
    });
    const flight = 2 + Math.floor(1.5 + 1.5 * Math.sin(t / 400));
    text(2, 12, 'bulkhead  [' + '█'.repeat(flight) + '·'.repeat(10 - flight) + ']', MID);
    text(2, 14, 'req #1204', DIM);
    if (waiting) text(12, 14, 'waiting on openai' + '.'.repeat(1 + (Math.floor(t / 300) % 3)), DIM);
    else text(12, 14, 'routed to ' + (fallback ? 'anthropic' : 'openai') + '  ok', ACCENT);
    text(2, 17, '└─ every circuit open? escalate:', DIM);
    text(2, 18, '   a human agent takes the thread', DIM);
  };

  /* 10 · attention heatmap — a causal matrix filling in row by row */
  const attention = (() => {
    const TOKS = ['your', 'order', 'has', 'not', 'arrived', 'yet', '.'];
    const base = (i: number, j: number) => {
      let v = Math.pow(0.2 + hash(i + 1, j + 7) * 0.8, 2);
      if (j === i) v *= 2.2;
      if (j === i - 1) v *= 1.5;
      if (j === 0) v *= 1.4;
      if (i === 4 && j === 3) v *= 3;
      if (i === 5 && j === 4) v *= 2.5;
      return v;
    };
    const SHADE = ['░░░', '▒▒▒', '▓▓▓', '███'];
    return (t: number, st: number) => {
      text(2, 0, '$ attention --head 3', MID);
      TOKS.forEach((tk, j) => text(12 + j * 4, 2, tk.slice(0, 3).padEnd(3), DIM));
      let current = -1;
      TOKS.forEach((_tk, i) => {
        const rowStart = 500 + i * 850;
        if (st < rowStart) return;
        current = i;
        const r = 4 + i * 2;
        const w: number[] = [];
        let sum = 0;
        for (let j = 0; j <= i; j++) {
          const v = base(i, j) * (1 + 0.3 * Math.sin(t / 650 + i * 1.7 + j * 2.3));
          w.push(v);
          sum += v;
        }
        for (let j = 0; j < TOKS.length; j++) {
          const c = 12 + j * 4;
          if (j > i) { put(c + 1, r, '·', DIM); continue; }
          if (st < rowStart + j * 90) continue;
          const p = w[j] / sum;
          const k = p < 0.08 ? 0 : p < 0.18 ? 1 : p < 0.32 ? 2 : 3;
          const tn = k === 3 ? ACCENT : k >= 1 ? MID : DIM;
          text(c, r, SHADE[k], tn);
          text(c, r + 1, SHADE[k], tn);
        }
      });
      TOKS.forEach((tk, i) => {
        if (i > current) return;
        text(2, 4 + i * 2, tk, i === current ? ACCENT : MID);
      });
      if (current >= 0) put(1, 4 + current * 2, '▸', ACCENT);
      text(2, 19, 'softmax(QK^T / sqrt(d))', MID);
      text(2, 20, 'head 3 of 8 · causal mask', DIM);
    };
  })();

  /* 11 · rag pipeline — a request moving through retrieval and generation */
  const rag = (() => {
    const STAGES: [string, string][] = [
      ['query', '"where is my order?"'],
      ['embed', 'vec[1536]  0.12 -0.80 0.33 ...'],
      ['retrieve', 'tenant=acme  top 3  cos>0.82'],
      ['llm', 'sonnet · grounded in 3 chunks'],
      ['answer', 'shipped tue, arrives tomorrow'],
    ];
    const START = 300, W = 1600;
    return (_t: number, st: number) => {
      text(2, 0, '$ rag --tenant acme', MID);
      const k = Math.floor((st - START) / W);
      STAGES.forEach(([label, detail], i) => {
        const r = 2 + i * 3;
        const done = i < k, active = i === k;
        const tn = active ? ACCENT : done ? MID : DIM;
        put(2, r, active ? '▸' : done ? '●' : '○', tn);
        text(4, r, label, tn);
        if (done) text(14, r, detail, MID);
        else if (active) text(14, r, detail.slice(0, typedLen(st - START - i * W, 0, 28, detail.length)), ACCENT);
        if (i < STAGES.length - 1) {
          put(3, r + 1, '│', done ? MID : DIM);
          put(3, r + 2, '│', done ? MID : DIM);
          const local = (st - START - i * W) / W;
          if (active && local > 0.55) put(3, local > 0.78 ? r + 2 : r + 1, '▪', ACCENT);
        }
      });
      if (k >= 4) text(2, 17, '└─ low confidence? → human agent', DIM);
      if (k >= 5) text(2, 19, 'ok  grounded · 3 sources cited', MID);
    };
  })();

  /* 12 · neural net — an activation pulse running forward through the layers */
  const net = (() => {
    const LAYERS = [4, 6, 6, 3];
    const XS = [4, 15, 26, 37];
    const NAMES = ['in', 'h1', 'h2', 'out'];
    const LABELS = ['ask', 'buy', 'bug'];
    const nodeRow = (n: number, i: number) => Math.round(3 + (i + 0.5) * (16 / n));
    const edges: [number, number, number, number, number][] = [];
    for (let l = 0; l < LAYERS.length - 1; l++) {
      for (let a = 0; a < LAYERS[l]; a++) {
        for (let b = 0; b < LAYERS[l + 1]; b++) {
          if (hash(l * 10 + a, b + 3) > 0.42) edges.push([l, XS[l] + 1, nodeRow(LAYERS[l], a), XS[l + 1] - 1, nodeRow(LAYERS[l + 1], b)]);
        }
      }
    }
    const PASS = 4400;
    return (_t: number, st: number) => {
      text(2, 0, '$ forward --layers 4,6,6,3', MID);
      const passIdx = Math.floor(st / PASS);
      const pos = (st % PASS) / 1000;
      const chosen = passIdx % 3;
      for (const [, c0, r0, c1, r1] of edges) line(c0, r0, c1, r1, (c, r) => put(c, r, '·', DIM));
      for (const [l, c0, r0, c1, r1] of edges) {
        const f = pos - l;
        if (f <= 0 || f >= 1.3) continue;
        line(c0, r0, c1, r1, (c, r, fr) => {
          if (fr <= f && fr > f - 0.3) put(c, r, '•', ACCENT);
        });
      }
      LAYERS.forEach((n, l) => {
        text(XS[l] - 1, 2, NAMES[l], DIM);
        for (let i = 0; i < n; i++) {
          const r = nodeRow(n, i);
          let on = pos >= l && hash(l * 7 + i, passIdx + 11) > 0.35;
          if (l === LAYERS.length - 1) on = pos >= 3 && i === chosen;
          put(XS[l], r, on ? '●' : '○', on ? ACCENT : l === LAYERS.length - 1 ? DIM : MID);
          if (l === LAYERS.length - 1 && pos >= 3.2) {
            text(41, r, LABELS[i], i === chosen ? ACCENT : DIM);
            text(45, r, i === chosen ? '.91' : '.04', i === chosen ? ACCENT : DIM);
          }
        }
      });
      if (pos >= 3.2) text(2, 20, 'intent = ' + LABELS[chosen], ACCENT);
    };
  })();

  /* 13 · tokenizer — a sentence splitting into the ids the model actually sees */
  const tokenizer = (() => {
    const TOKS = ['Your', ' order', ' has', ' shipped', ' and', ' arrives', ' tomorrow'];
    const IDS = [7371, 2015, 468, 14101, 290, 20700, 9439];
    const RAW = TOKS.join('');
    const OFF: number[] = [];
    let o = 0;
    for (const s of TOKS) { OFF.push(o); o += s.length; }
    const T0 = 1900, STEP = 650;
    return (t: number, st: number) => {
      text(2, 0, '$ tokenize --model sonnet', MID);
      const n = typedLen(st, 200, 24, RAW.length);
      text(2, 2, RAW.slice(0, n), MID);
      if (n < RAW.length) caret(2 + n, 2, t);
      const k = st < T0 ? 0 : Math.min(TOKS.length, Math.floor((st - T0) / STEP) + 1);
      let c = 2, r = 5;
      for (let i = 0; i < k; i++) {
        const tn = i % 2 ? MID : ACCENT;
        for (let x = 0; x < TOKS[i].length; x++) put(2 + OFF[i] + x, 3, '─', tn);
        const w = TOKS[i].length + 2;
        if (c + w > 46) { c = 2; r += 3; }
        put(c, r, '[', tn);
        text(c + 1, r, TOKS[i], tn);
        put(c + w - 1, r, ']', tn);
        text(c + 1, r + 1, String(IDS[i]), DIM);
        c += w;
      }
      if (k >= TOKS.length) {
        text(2, 12, '7 tokens · 43 chars · 6.1 chars/token', MID);
        text(2, 13, 'the ids are what the model sees', DIM);
      }
    };
  })();

  /* 14 · agent loop — think, call a tool, wait for approval, answer */
  const agent = (() => {
    const STEPS: [string, string, number, number][] = [
      ['think', 'needs the order status first', DIM, MID],
      ['tool', 'get_order(1204)', ACCENT, ACCENT],
      ['obs', 'shipped · delivered 9d ago', MID, MID],
      ['think', 'refund over $50 needs approval', DIM, MID],
      ['tool', 'issue_refund(1204, $64)', ACCENT, ACCENT],
      ['gate', 'awaiting approval', ACCENT, ACCENT],
      ['obs', 'refund queued', MID, MID],
      ['answer', '"Refund of $64 is on its way."', ACCENT, ACCENT],
    ];
    const START = 400, GAP = 1100;
    return (t: number, st: number) => {
      text(2, 0, '$ agent run "refund order 1204"', MID);
      STEPS.forEach(([label, body, lt, bt], i) => {
        const local = st - START - i * GAP;
        if (local < 0) return;
        const r = 2 + i * 2;
        text(2, r, label, lt);
        const approved = label === 'gate' && local >= 1000;
        const s = approved ? 'approved by agent_12' : body;
        const n = approved ? s.length : typedLen(local, 0, 22, s.length);
        text(9, r, s.slice(0, n), bt);
        if (n < s.length || (label === 'gate' && !approved)) caret(9 + n, r, t);
      });
    };
  })();

  // The AI scenes are interleaved with the original engineering ones. The
  // torus stays first: the reduced-motion still frame is always scene 0.
  const SCENES: { scale: number; draw: (t: number, st: number) => void }[] = [
    { scale: 18, draw: (t) => torus(t) },
    { scale: 18, draw: tokenStream },
    { scale: 18, draw: (t) => tunnel(t) },
    { scale: 18, draw: vectors },
    { scale: 18, draw: (t) => gitlog(t) },
    { scale: 18, draw: failover },
    { scale: 18, draw: rebase },
    { scale: 18, draw: attention },
    { scale: 18, draw: compile },
    { scale: 18, draw: rag },
    { scale: 18, draw: callstack },
    { scale: 18, draw: net },
    { scale: 18, draw: tokenizer },
    { scale: 18, draw: agent },
  ];
  const HOLD = 10000, IN = 900, OUT = 700;

  // `still` pins the clock so the server and client strings match. When the
  // <pre> already holds the server's still frame, the live animation starts
  // past scene 0's print-in, so hydration doesn't blank the art and retype it.
  let artT0 = still ? 0 : performance.now() - (el.firstChild ? IN : 0);
  let artFull = false;
  let raf = 0;

  const draw = (t: number) => {
    const age = Math.max(0, t - artT0);
    const idx = Math.floor(age / HOLD) % SCENES.length;
    const st = age % HOLD;
    const sc = SCENES[idx];

    SC = sc.scale;
    ch.fill(' ');
    tone.fill(0);
    sc.draw(t, st);

    // The typing mask: cells appear in reading order on the way in and
    // disappear the same way on the way out, so every scene change reads as
    // one continuous printer pass.
    let typed = CELLS, head = -1;
    if (!artFull) {
      if (st < IN) typed = Math.floor((st / IN) * CELLS);
      else if (st > HOLD - OUT) typed = Math.floor(CELLS * (1 - (st - (HOLD - OUT)) / OUT));
      if (typed < CELLS) head = typed;
    }

    let out = '', run = '', cur = 0;
    const flush = () => {
      if (!run) return;
      // The glyph set contains & < >, so runs are escaped before innerHTML.
      run = run.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      out += cur === ACCENT ? '<span style="color:var(--ac)">' + run + '</span>'
        : cur === MID ? '<span style="color:var(--fg2)">' + run + '</span>'
        : cur === DIM ? '<span style="color:var(--fg3)">' + run + '</span>' : run;
      run = '';
    };
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const k = r * COLS + c;
        let g = ch[k] ?? ' ', tn = g === ' ' ? 0 : tone[k];
        if (k >= typed) { g = ' '; tn = 0; }
        if (k === head) { g = '█'; tn = ACCENT; }
        if (tn !== cur) { flush(); cur = tn; }
        run += g;
      }
      flush(); cur = 0;
      if (r < ROWS - 1) out += '\n';
    }
    el.innerHTML = out;
  };

  if (still) {
    artFull = true;
    draw(IN);
    return () => {};
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // One still frame of the first scene — no cycling, no typing.
    artFull = true;
    draw(artT0 + HOLD / 2);
    return () => {};
  }

  let last = 0;
  const loop = (t: number) => {
    raf = requestAnimationFrame(loop);
    if (document.hidden || t - last < 42) return;
    last = t;
    draw(t);
  };
  raf = requestAnimationFrame(loop);

  return () => cancelAnimationFrame(raf);
}
