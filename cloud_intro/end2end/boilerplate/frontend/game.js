(() => {
  const canvas = document.getElementById('worldCanvas');
  const ctx = canvas.getContext('2d');

  let snapshot = null;
  let smoothNpcs = {};
  let lookById = {};
  let ripples = [];
  let particles = [];
  let stars = [];
  let scorchMarks = [];
  let lightModes = ['auto', 'day', 'sunset', 'night'];
  let lightIdx = 0;
  let lastW = 0, lastH = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    lastW = window.innerWidth;
    lastH = window.innerHeight;
    canvas.width = Math.floor(lastW * dpr);
    canvas.height = Math.floor(lastH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!stars.length) {
      for (let i = 0; i < 130; i++) {
        stars.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.5 + Math.random() * 1.9,
          a: 0.25 + Math.random() * 0.75,
          s: 0.4 + Math.random() * 1.5,
          col: ['#e0f2fe', '#fef9c3', '#bae6fd', '#f5d0fe'][i % 4],
        });
      }
      for (let i = 0; i < 10; i++) {
        scorchMarks.push({ x: 1.5 + Math.random() * 9, y: 1.5 + Math.random() * 7, r: 0.4 + Math.random() * 0.7 });
      }
    }
  }
  window.addEventListener('resize', resize);
  resize();

  function getLightingMode() {
    const m = lightModes[lightIdx];
    if (m !== 'auto') return m;
    const h = new Date().getHours();
    if (h >= 8 && h < 18) return 'day';
    if (h >= 18 && h < 21) return 'sunset';
    return 'night';
  }

  function isoMetrics() {
    const world = snapshot.world;
    const gw = world.grid.width;
    const gh = world.grid.height;
    const sidePad = lastW > 900 ? 286 : 16;
    const availW = lastW - sidePad - 32;
    const availH = lastH - 132;
    const tileW = Math.min(availW / ((gw + gh) * 0.53), availH / ((gw + gh) * 0.295), 82);
    const tileH = tileW * 0.5;
    const originX = (availW * 0.5) + 18 + ((gh - gw) * tileW * 0.25);
    const originY = (lastH * 0.5) - ((gw + gh) * tileH * 0.22) + 48;
    return { tileW, tileH, originX, originY, gw, gh };
  }

  function toIso(gx, gy, m) {
    return {
      x: m.originX + (gx - gy) * (m.tileW / 2),
      y: m.originY + (gx + gy) * (m.tileH / 2),
    };
  }

  // Draw an isometric box with top, left, right faces
  function isoBox(gx, gy, gw, gh, h, m, topCol, leftCol, rightCol, strokeCol) {
    const p00 = toIso(gx, gy, m);
    const p10 = toIso(gx + gw, gy, m);
    const p11 = toIso(gx + gw, gy + gh, m);
    const p01 = toIso(gx, gy + gh, m);

    // Left face
    ctx.fillStyle = leftCol;
    ctx.beginPath();
    ctx.moveTo(p01.x, p01.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p11.x, p11.y - h);
    ctx.lineTo(p01.x, p01.y - h);
    ctx.closePath();
    ctx.fill();
    if (strokeCol) { ctx.strokeStyle = strokeCol; ctx.lineWidth = 0.8; ctx.stroke(); }

    // Right face
    ctx.fillStyle = rightCol;
    ctx.beginPath();
    ctx.moveTo(p11.x, p11.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p10.x, p10.y - h);
    ctx.lineTo(p11.x, p11.y - h);
    ctx.closePath();
    ctx.fill();
    if (strokeCol) { ctx.strokeStyle = strokeCol; ctx.lineWidth = 0.8; ctx.stroke(); }

    // Top face
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y - h);
    ctx.lineTo(p10.x, p10.y - h);
    ctx.lineTo(p11.x, p11.y - h);
    ctx.lineTo(p01.x, p01.y - h);
    ctx.closePath();
    ctx.fill();
    if (strokeCol) { ctx.strokeStyle = strokeCol; ctx.lineWidth = 0.8; ctx.stroke(); }
  }

  function isoPoly(pts, fill, stroke, lw = 1) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  }

  // ==================== SKY / SPACE BACKDROP ====================
  function drawBackground(t, world, state) {
    const mode = getLightingMode();
    const isSpace = world.theme === 'spaceship';

    const grad = ctx.createRadialGradient(
      lastW * 0.34, lastH * 0.25, 30,
      lastW * 0.42, lastH * 0.5, Math.max(lastW, lastH) * 0.9
    );
    if (state.phase === 'conflict') {
      grad.addColorStop(0, '#3a1019');
      grad.addColorStop(0.55, '#190812');
      grad.addColorStop(1, '#050307');
    } else if (state.phase === 'ruins') {
      grad.addColorStop(0, '#231e1d');
      grad.addColorStop(1, '#070607');
    } else if (isSpace) {
      grad.addColorStop(0, mode === 'sunset' ? '#24143a' : '#0b1e38');
      grad.addColorStop(0.55, '#060d1f');
      grad.addColorStop(1, '#02040a');
    } else {
      grad.addColorStop(0, mode === 'day' ? '#1e4249' : (mode === 'sunset' ? '#4a2335' : '#0a1426'));
      grad.addColorStop(1, '#05080f');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, lastW, lastH);

    // Nebula glow clouds (spaceship)
    if (isSpace) {
      const n1 = ctx.createRadialGradient(lastW * 0.14, lastH * 0.22, 10, lastW * 0.14, lastH * 0.22, 260);
      n1.addColorStop(0, state.phase === 'conflict' ? 'rgba(239,68,68,0.16)' : 'rgba(56,189,248,0.16)');
      n1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = n1;
      ctx.fillRect(0, 0, lastW, lastH);

      const n2 = ctx.createRadialGradient(lastW * 0.62, lastH * 0.78, 10, lastW * 0.62, lastH * 0.78, 280);
      n2.addColorStop(0, 'rgba(168,85,247,0.14)');
      n2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = n2;
      ctx.fillRect(0, 0, lastW, lastH);

      // Distant ringed planet in top-left sky
      const px = lastW * 0.11, py = lastH * 0.21;
      ctx.save();
      ctx.strokeStyle = 'rgba(186,230,253,0.32)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(px, py, 64, 15, -0.32, 0, Math.PI * 2);
      ctx.stroke();

      const pg = ctx.createRadialGradient(px - 12, py - 12, 4, px, py, 36);
      pg.addColorStop(0, state.phase === 'conflict' ? '#fda4af' : '#7dd3fc');
      pg.addColorStop(0.6, state.phase === 'conflict' ? '#9f1239' : '#1e40af');
      pg.addColorStop(1, '#081226');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Stars / fireflies
    stars.forEach((st, i) => {
      const tw = 0.4 + 0.6 * Math.sin(t * st.s + i * 1.9);
      const sx = st.x * lastW + (isSpace ? 0 : Math.sin(t * 0.3 + i) * 18);
      const sy = st.y * lastH + (isSpace ? 0 : Math.cos(t * 0.22 + i) * 12);
      ctx.globalAlpha = st.a * tw * (mode === 'day' && !isSpace ? 0.3 : 0.92);
      ctx.fillStyle = isSpace ? st.col : (state.phase === 'conflict' ? '#fca5a5' : '#fde68a');
      ctx.beginPath();
      ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  // ==================== HULL / DIORAMA SLAB & CUTAWAY WALLS ====================
  function drawDioramaHull(m, world, state, t) {
    const { gw, gh } = m;
    const isSpace = world.theme === 'spaceship';
    const pN = toIso(0, 0, m);
    const pE = toIso(gw, 0, m);
    const pS = toIso(gw, gh, m);
    const pW = toIso(0, gh, m);
    const depth = m.tileH * 1.15;

    // Floating drop shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.moveTo(pN.x, pN.y + depth + 26);
    ctx.lineTo(pE.x + 18, pE.y + depth + 26);
    ctx.lineTo(pS.x, pS.y + depth + 42);
    ctx.lineTo(pW.x - 18, pW.y + depth + 26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Spaceship rear thruster glow
    if (isSpace) {
      const pulse = 0.7 + 0.3 * Math.sin(t * 6);
      const tx1 = pW.x + (pS.x - pW.x) * 0.25;
      const ty1 = pW.y + (pS.y - pW.y) * 0.25 + depth * 0.55;
      const tx2 = pW.x + (pS.x - pW.x) * 0.75;
      const ty2 = pW.y + (pS.y - pW.y) * 0.75 + depth * 0.55;
      [[tx1, ty1], [tx2, ty2]].forEach(([tx, ty]) => {
        const tg = ctx.createRadialGradient(tx, ty, 3, tx - 14, ty + 16, 44 * pulse);
        tg.addColorStop(0, state.phase === 'conflict' ? 'rgba(249,115,22,0.85)' : 'rgba(56,189,248,0.8)');
        tg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(tx - 10, ty + 12, 44 * pulse, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Thick hull slab
    isoPoly(
      [pW, pS, { x: pS.x, y: pS.y + depth }, { x: pW.x, y: pW.y + depth }],
      state.phase === 'ruins' ? '#1c1917' : (isSpace ? '#0f1b2e' : '#312e2b'),
      'rgba(255,255,255,0.12)'
    );
    isoPoly(
      [pS, pE, { x: pE.x, y: pE.y + depth }, { x: pS.x, y: pS.y + depth }],
      state.phase === 'ruins' ? '#292524' : (isSpace ? '#16263f' : '#3f3934'),
      'rgba(255,255,255,0.12)'
    );

    // Metallic hull accent stripe
    if (isSpace) {
      const sOff = depth * 0.42;
      ctx.strokeStyle = state.phase === 'conflict' ? '#ef4444' : '#38bdf8';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(pW.x, pW.y + sOff);
      ctx.lineTo(pS.x, pS.y + sOff);
      ctx.lineTo(pE.x, pE.y + sOff);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Main floor deck
    for (let x = 0; x < gw; x++) {
      for (let y = 0; y < gh; y++) {
        const a = toIso(x, y, m);
        const b = toIso(x + 1, y, m);
        const c = toIso(x + 1, y + 1, m);
        const d = toIso(x, y + 1, m);
        const alt = (x + y) % 2 === 0;
        let fill = alt ? world.palette.floor_a : world.palette.floor_b;
        if (state.phase === 'ruins' && (x * 7 + y * 13) % 5 === 0) fill = '#2b2623';
        isoPoly([a, b, c, d], fill, world.palette.grid_line || 'rgba(255,255,255,0.06)', 0.9);
      }
    }

    // Glowing corridor strips (spaceship)
    if (isSpace) {
      ctx.save();
      ctx.strokeStyle = state.phase === 'conflict' ? 'rgba(239,68,68,0.45)' : 'rgba(56,189,248,0.32)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      const c1 = toIso(4.0, 5.0, m), c2 = toIso(0.5, 5.0, m);
      const c3 = toIso(8.0, 5.0, m), c4 = toIso(11.5, 5.0, m);
      const c5 = toIso(6.0, 0.5, m), c6 = toIso(6.0, 9.5, m);
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y); ctx.lineTo(c2.x, c2.y);
      ctx.moveTo(c3.x, c3.y); ctx.lineTo(c4.x, c4.y);
      ctx.moveTo(c5.x, c5.y); ctx.lineTo(c6.x, c6.y);
      ctx.stroke();
      ctx.restore();
    }

    // Back cutaway hull walls (NW & NE edges) with windows
    const wallH = m.tileH * 2.1;
    isoPoly(
      [pN, pW, { x: pW.x, y: pW.y - wallH }, { x: pN.x, y: pN.y - wallH }],
      isSpace ? '#152236' : '#3a4a4c',
      'rgba(255,255,255,0.16)', 1.2
    );
    isoPoly(
      [pN, pE, { x: pE.x, y: pE.y - wallH }, { x: pN.x, y: pN.y - wallH }],
      isSpace ? '#1d2f4a' : '#46585a',
      'rgba(255,255,255,0.16)', 1.2
    );

    // Wall rim trim
    ctx.strokeStyle = state.phase === 'conflict' ? '#ef4444' : (isSpace ? '#38bdf8' : '#94a3b8');
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pW.x, pW.y - wallH);
    ctx.lineTo(pN.x, pN.y - wallH);
    ctx.lineTo(pE.x, pE.y - wallH);
    ctx.stroke();

    // Panoramic viewport windows on back walls
    const drawWin = (gx1, gy1, gx2, gy2) => {
      const a = toIso(gx1, gy1, m);
      const b = toIso(gx2, gy2, m);
      const y1 = wallH * 0.3, y2 = wallH * 0.78;
      isoPoly(
        [{ x: a.x, y: a.y - y1 }, { x: b.x, y: b.y - y1 }, { x: b.x, y: b.y - y2 }, { x: a.x, y: a.y - y2 }],
        isSpace ? 'rgba(56,189,248,0.22)' : 'rgba(253,224,71,0.18)',
        isSpace ? 'rgba(125,211,252,0.55)' : 'rgba(255,255,255,0.35)', 1.2
      );
    };
    drawWin(0, 1.5, 0, 3.5);
    drawWin(0, 5.5, 0, 7.5);
    drawWin(1.5, 0, 3.5, 0);
    drawWin(4.8, 0, 7.2, 0);
    drawWin(8.5, 0, 10.5, 0);

    // Alert beacon on back corner when tense/conflict
    if (state.phase === 'tense' || state.phase === 'conflict') {
      const blink = 0.5 + 0.5 * Math.sin(t * (state.phase === 'conflict' ? 12 : 4));
      const bg = ctx.createRadialGradient(pN.x, pN.y - wallH, 2, pN.x, pN.y - wallH, m.tileW * 1.4);
      bg.addColorStop(0, state.phase === 'conflict' ? `rgba(239,68,68,${0.65 * blink})` : `rgba(245,158,11,${0.45 * blink})`);
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(pN.x, pN.y - wallH, m.tileW * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ==================== ROOM FLOORS & FURNITURE PROPS ====================
  function drawRoom(z, m, t, world, state) {
    const isSpace = world.theme === 'spaceship';
    const a = toIso(z.x, z.y, m);
    const b = toIso(z.x + z.w, z.y, m);
    const c = toIso(z.x + z.w, z.y + z.h, m);
    const d = toIso(z.x, z.y + z.h, m);

    // Room floor tint + crisp border
    isoPoly([a, b, c, d], z.color, 'rgba(255,255,255,0.28)', 1.6);

    // Inner glowing rim
    const pad = 0.14;
    const ia = toIso(z.x + pad, z.y + pad, m);
    const ib = toIso(z.x + z.w - pad, z.y + pad, m);
    const ic = toIso(z.x + z.w - pad, z.y + z.h - pad, m);
    const id = toIso(z.x + pad, z.y + z.h - pad, m);
    ctx.strokeStyle = state.phase === 'conflict' ? 'rgba(248,113,113,0.35)' : (isSpace ? 'rgba(56,189,248,0.25)' : 'rgba(255,255,255,0.16)');
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ia.x, ia.y); ctx.lineTo(ib.x, ib.y); ctx.lineTo(ic.x, ic.y); ctx.lineTo(id.x, id.y); ctx.closePath();
    ctx.stroke();

    // Subtle low room divider walls on NW & NE sides of each room
    const divH = m.tileH * 0.42;
    isoPoly([a, d, { x: d.x, y: d.y - divH }, { x: a.x, y: a.y - divH }], 'rgba(15,23,42,0.55)', 'rgba(255,255,255,0.15)', 0.9);
    isoPoly([a, b, { x: b.x, y: b.y - divH }, { x: a.x, y: a.y - divH }], 'rgba(30,41,59,0.55)', 'rgba(255,255,255,0.15)', 0.9);

    // Detailed isometric furniture per room type
    if (z.prop === 'table') {
      // Dining / Cantina table + benches + food trays
      isoBox(z.x + 0.8, z.y + 1.0, 1.4, 0.9, m.tileH * 0.55, m, '#94a3b8', '#475569', '#64748b', 'rgba(255,255,255,0.18)');
      isoBox(z.x + 0.95, z.y + 0.55, 1.1, 0.25, m.tileH * 0.32, m, '#334155', '#1e293b', '#273549');
      isoBox(z.x + 0.95, z.y + 2.1, 1.1, 0.25, m.tileH * 0.32, m, '#334155', '#1e293b', '#273549');
      // Glowing food trays
      const f1 = toIso(z.x + 1.2, z.y + 1.45, m);
      const f2 = toIso(z.x + 1.8, z.y + 1.45, m);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.ellipse(f1.x, f1.y - m.tileH * 0.58, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath(); ctx.ellipse(f2.x, f2.y - m.tileH * 0.58, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
    } else if (z.prop === 'pod' || z.prop === 'bed') {
      // Cryo pods (spaceship) or cozy beds (village)
      [[z.x + 0.45, z.y + 0.6], [z.x + 1.65, z.y + 0.6]].forEach(([bx, by]) => {
        isoBox(bx, by, 0.85, 1.65, m.tileH * 0.42, m, '#e2e8f0', '#334155', '#475569', 'rgba(255,255,255,0.2)');
        if (z.prop === 'pod') {
          const gp = toIso(bx + 0.42, by + 0.82, m);
          const pulse = 0.6 + 0.4 * Math.sin(t * 2 + bx);
          ctx.fillStyle = `rgba(56,189,248,${0.32 * pulse})`;
          ctx.beginPath();
          ctx.ellipse(gp.x, gp.y - m.tileH * 0.52, m.tileW * 0.28, m.tileH * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          isoBox(bx + 0.08, by + 0.1, 0.68, 0.42, m.tileH * 0.56, m, '#f8fafc', '#cbd5e1', '#e2e8f0');
        }
      });
    } else if (z.prop === 'market') {
      // Holographic stall / market counter + cargo crates
      isoBox(z.x + 0.55, z.y + 0.7, 1.8, 0.65, m.tileH * 0.72, m, '#f59e0b', '#78350f', '#92400e', 'rgba(255,255,255,0.2)');
      isoBox(z.x + 0.55, z.y + 1.85, 0.65, 0.65, m.tileH * 0.52, m, '#64748b', '#334155', '#475569');
      isoBox(z.x + 1.4, z.y + 1.95, 0.55, 0.55, m.tileH * 0.42, m, '#38bdf8', '#0c4a6e', '#0369a1');
      // Holo display sign
      const hp = toIso(z.x + 1.45, z.y + 1.0, m);
      ctx.save();
      const hg = ctx.createRadialGradient(hp.x, hp.y - m.tileH * 1.15, 2, hp.x, hp.y - m.tileH * 1.15, m.tileW * 0.5);
      hg.addColorStop(0, 'rgba(251,191,36,0.55)');
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.arc(hp.x, hp.y - m.tileH * 1.15, m.tileW * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(254,243,199,0.9)';
      ctx.font = `800 ${Math.max(9, Math.round(m.tileW * 0.16))}px -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('CRÉDITOS', hp.x, hp.y - m.tileH * 1.12);
      ctx.restore();
    } else if (z.prop === 'gym') {
      // Treadmill + barbell rack
      isoBox(z.x + 0.55, z.y + 0.7, 0.75, 1.45, m.tileH * 0.25, m, '#1e293b', '#0f172a', '#334155');
      isoBox(z.x + 0.55, z.y + 0.7, 0.75, 0.22, m.tileH * 0.95, m, '#c084fc', '#581c87', '#7e22ce');
      // Barbell platform
      isoBox(z.x + 1.65, z.y + 1.0, 0.95, 0.95, m.tileH * 0.18, m, '#475569', '#1e293b', '#334155');
      const bp = toIso(z.x + 2.1, z.y + 1.45, m);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bp.x - 16, bp.y - m.tileH * 0.45);
      ctx.lineTo(bp.x + 16, bp.y - m.tileH * 0.45);
      ctx.stroke();
      ctx.fillStyle = '#a855f7';
      ctx.beginPath(); ctx.arc(bp.x - 16, bp.y - m.tileH * 0.45, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(bp.x + 16, bp.y - m.tileH * 0.45, 5, 0, Math.PI * 2); ctx.fill();
    } else if (z.prop === 'reactor' || z.prop === 'fountain') {
      // Pulsing spaceship warp core / luminous village fountain
      const ctr = toIso(z.x + z.w / 2, z.y + z.h / 2, m);
      const pulse = 1 + Math.sin(t * 2.8) * 0.14;
      const coreCol = state.phase === 'conflict' ? '#ef4444' : (z.prop === 'reactor' ? '#38bdf8' : '#2dd4bf');
      const glow = ctx.createRadialGradient(ctr.x, ctr.y - 14, 4, ctr.x, ctr.y - 14, m.tileW * 0.95 * pulse);
      glow.addColorStop(0, coreCol + 'aa');
      glow.addColorStop(0.5, coreCol + '28');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ctr.x, ctr.y - 14, m.tileW * 0.95 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Pedestal
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(ctr.x, ctr.y + 2, m.tileW * 0.42, m.tileH * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      if (z.prop === 'reactor') {
        // Glass cylinder core
        ctx.fillStyle = coreCol;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.roundRect(ctr.x - 12, ctr.y - m.tileH * 1.45, 24, m.tileH * 1.45, 8);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(ctr.x, ctr.y - m.tileH * 0.72, 19, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = coreCol;
        ctx.beginPath();
        ctx.ellipse(ctr.x, ctr.y - 2, m.tileW * 0.3, m.tileH * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(ctr.x, ctr.y - 2, m.tileW * 0.16 * pulse, m.tileH * 0.14 * pulse, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Crisp room label on front corner
    const lblPos = toIso(z.x + z.w / 2, z.y + z.h - 0.18, m);
    ctx.font = `800 ${Math.max(10, Math.round(m.tileW * 0.165))}px -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(2,6,23,0.72)';
    const tw = ctx.measureText(z.name).width + 12;
    ctx.beginPath();
    ctx.roundRect(lblPos.x - tw / 2, lblPos.y - 7, tw, 15, 6);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.textBaseline = 'middle';
    ctx.fillText(z.name, lblPos.x, lblPos.y + 0.5);
  }

  // ==================== ARTICULATED CHARACTER SPRITES ====================
  let lastFrameMs = performance.now();

  function drawNpc(npc, m, t, dt) {
    const sm = smoothNpcs[npc.npc_id] || { x: npc.x, y: npc.y, vx: 0, vy: 0, facing: 1, phase: Math.random() * 6 };
    const k = 1 - Math.exp(-8.5 * Math.max(0.008, Math.min(0.08, dt)));
    const prevX = sm.x, prevY = sm.y;
    sm.x += (npc.x - sm.x) * k;
    sm.y += (npc.y - sm.y) * k;
    const vx = (sm.x - prevX) / Math.max(0.008, dt);
    const vy = (sm.y - prevY) / Math.max(0.008, dt);
    const spd = Math.hypot(vx, vy);
    const isoVx = (vx - vy);
    if (Math.abs(isoVx) > 0.08) sm.facing = isoVx >= 0 ? 1 : -1;
    const moving = spd > 0.06 || Boolean(npc.moving);
    if (moving) sm.phase += dt * Math.min(12, 6 + spd * 4);
    smoothNpcs[npc.npc_id] = sm;

    const look = lookById[npc.npc_id] || npc.look || {};
    const skin = look.skin || '#f1c7a4';
    const hair = look.hair || '#2d1c12';
    const hairStyle = look.hair_style || 'short';
    const acc = look.accessory || '';
    const hScale = look.height || 1.0;
    const bScale = look.build || 1.0;

    const pos = toIso(sm.x, sm.y, m);
    const legSwing = moving ? Math.sin(sm.phase) * 5.2 : 0;
    const legLiftA = moving ? Math.max(0, -Math.cos(sm.phase)) * 3.0 : 0;
    const legLiftB = moving ? Math.max(0, Math.cos(sm.phase)) * 3.0 : 0;
    const armSwing = moving ? -legSwing * 0.95 : Math.sin(t * 2.0 + npc.npc_id.length) * 0.8;
    const bob = moving ? Math.abs(Math.sin(sm.phase)) * 2.8 : Math.sin(t * 2.4 + npc.npc_id.length) * 1.1;
    const s = Math.max(0.78, m.tileW / 58) * hScale;
    const w = s * bScale;
    const isSpace = snapshot.world.theme === 'spaceship';

    // Tiny subtle footstep puff while walking
    if (moving && Math.random() < 0.08) {
      particles.push({
        x: pos.x + (Math.random() - 0.5) * 6,
        y: pos.y + 3,
        vy: -0.25,
        vx: (Math.random() - 0.5) * 0.2,
        r: 1.8 + Math.random() * 1.2,
        a: 0.35,
        col: isSpace ? '#94a3b8' : '#d6d3d1',
      });
    }

    ctx.save();
    // Contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 4, 14 * w, 6.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hit flash ring
    if (npc.hit_flash > 0) {
      ctx.strokeStyle = 'rgba(239,68,68,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 3, 19 * w, 9 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Flip horizontally to face walking direction (keep text/bubble upright below!)
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.scale(sm.facing, 1);

    // Legs / boots with alternating stride + lift
    ctx.fillStyle = isSpace ? '#1e293b' : '#334155';
    ctx.beginPath();
    ctx.roundRect(-5.8 * w + legSwing * 0.55, -10.5 * s - legLiftA, 5.2 * w, 12 * s, 2.5 * s);
    ctx.roundRect(0.6 * w - legSwing * 0.55, -10.5 * s - legLiftB, 5.2 * w, 12 * s, 2.5 * s);
    ctx.fill();

    // Back arm
    ctx.fillStyle = npc.hit_flash > 0 ? '#ef4444' : npc.color;
    ctx.beginPath();
    ctx.roundRect(-12.5 * w - armSwing * 0.4, -25.5 * s - bob, 4.4 * w, 13 * s, 2.2 * s);
    ctx.fill();

    // Torso / spacesuit or tunic
    ctx.fillStyle = npc.hit_flash > 0 ? '#ef4444' : npc.color;
    ctx.beginPath();
    ctx.roundRect(-9.5 * w, -27 * s - bob, 19 * w, 19 * s, 6 * s);
    ctx.fill();

    // Front arm
    ctx.fillStyle = npc.hit_flash > 0 ? '#ef4444' : npc.color;
    ctx.beginPath();
    ctx.roundRect(8.2 * w + armSwing * 0.4, -25.5 * s - bob, 4.4 * w, 13 * s, 2.2 * s);
    ctx.fill();

    // Belt / suit chest badge
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-9 * w, -14 * s - bob, 18 * w, 3 * s);
    if (acc === 'apron') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(-6.5 * w, -22 * s - bob, 13 * w, 13.5 * s, 2 * s);
      ctx.fill();
    } else if (acc === 'scarf') {
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.roundRect(-8 * w, -28 * s - bob, 16 * w, 4.5 * s, 2 * s);
      ctx.fill();
    } else if (isSpace) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-2.5 * w, -23 * s - bob, 6 * w, 4 * s);
    }

    // Back hair / ponytail
    if (hairStyle === 'ponytail') {
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.ellipse(-9.5 * s, -34 * s - bob, 4 * s, 7.5 * s, -0.35 + (moving ? Math.sin(sm.phase) * 0.12 : 0), 0, Math.PI * 2);
      ctx.fill();
    }

    // Head
    const hy = -36.5 * s - bob;
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, hy, 10 * s, 0, Math.PI * 2);
    ctx.fill();

    // Hair styles
    ctx.fillStyle = hair;
    if (hairStyle === 'bob') {
      ctx.beginPath();
      ctx.arc(0, hy - 2 * s, 10.6 * s, Math.PI * 0.9, Math.PI * 2.1);
      ctx.fill();
      ctx.fillRect(-10.5 * s, hy - 2 * s, 3.6 * s, 8 * s);
      ctx.fillRect(6.9 * s, hy - 2 * s, 3.6 * s, 8 * s);
    } else if (hairStyle === 'bun') {
      ctx.beginPath();
      ctx.arc(0, hy - 3 * s, 10.2 * s, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-2 * s, hy - 12.5 * s, 4.6 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (hairStyle === 'cap') {
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(0, hy - 3 * s, 10.4 * s, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-1 * s, hy - 5.5 * s, 13 * s, 3 * s);
    } else if (hairStyle === 'chef') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(-7.5 * s, hy - 14 * s, 15 * s, 8 * s, 3 * s);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-4 * s, hy - 15 * s, 4.2 * s, 0, Math.PI * 2);
      ctx.arc(4 * s, hy - 15 * s, 4.2 * s, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, hy - 3.2 * s, 10.2 * s, Math.PI, Math.PI * 2);
      ctx.fill();
    }

    if (hairStyle === 'beard') {
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.arc(1.5 * s, hy + 4.5 * s, 6.2 * s, 0, Math.PI);
      ctx.fill();
    }

    // Accessories (visor / goggles / headset / headband)
    if (acc === 'visor') {
      ctx.fillStyle = 'rgba(14,165,233,0.78)';
      ctx.beginPath();
      ctx.roundRect(-5.5 * s, hy - 3 * s, 14.5 * s, 4.8 * s, 2.2 * s);
      ctx.fill();
    } else if (acc === 'goggles') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-8 * s, hy - 7.5 * s, 17 * s, 3.2 * s);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(-2.5 * s, hy - 6 * s, 2.5 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4.5 * s, hy - 6 * s, 2.5 * s, 0, Math.PI * 2); ctx.fill();
    } else if (acc === 'headband') {
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(-9.5 * s, hy - 5.5 * s, 19 * s, 2.6 * s);
    } else if (acc === 'headset') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, hy - 1 * s, 11 * s, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(-9.5 * s, hy, 2.8 * s, 0, Math.PI * 2); ctx.fill();
    }

    // Expressive eyes & mouth (slightly shifted toward facing direction)
    if (acc !== 'visor') {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-1.8 * s, hy + 0.5 * s, 1.45 * s, 0, Math.PI * 2);
      ctx.arc(4.6 * s, hy + 0.5 * s, 1.45 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    const angry = npc.mood < 40 || npc.hit_flash > 0;
    ctx.strokeStyle = angry ? '#991b1b' : '#451a03';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (angry) {
      ctx.arc(1.5 * s, hy + 6.5 * s, 2.8 * s, Math.PI * 1.15, Math.PI * 1.85);
    } else {
      ctx.arc(1.5 * s, hy + 3.5 * s, 2.8 * s, Math.PI * 0.15, Math.PI * 0.85);
    }
    ctx.stroke();
    ctx.restore(); // end flip

    // Name pill (always upright)
    const hyWorld = pos.y - 36.5 * s - bob;
    ctx.font = `700 ${Math.max(10, Math.round(10.5 * Math.max(0.9, m.tileW / 66)))}px -apple-system, sans-serif`;
    const nw = ctx.measureText(npc.name).width + 10;
    ctx.fillStyle = 'rgba(2,6,23,0.78)';
    ctx.beginPath();
    ctx.roundRect(pos.x - nw / 2, pos.y + 11, nw, 15, 6);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(npc.name, pos.x, pos.y + 18.5);

    // Action bubble (always upright)
    if (npc.bubble_ticks > 0 && npc.bubble) {
      const by = hyWorld - 22 * s;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(pos.x, by, 12 * Math.max(0.9, m.tileW / 64), 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `${Math.round(13 * Math.max(0.9, m.tileW / 64))}px sans-serif`;
      ctx.fillText(npc.bubble, pos.x, by + 1);
    }
    ctx.restore();
  }

  function drawScorchAndParticles(m, state) {
    if (state.phase === 'conflict' || state.phase === 'ruins') {
      const alpha = state.phase === 'ruins' ? 0.45 : 0.22;
      scorchMarks.slice(0, state.phase === 'ruins' ? 10 : 4).forEach(sm => {
        const p = toIso(sm.x, sm.y, m);
        ctx.fillStyle = `rgba(0,0,0,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, sm.r * m.tileW * 0.55, sm.r * m.tileH * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    ripples = ripples.filter(r => r.a > 0.02);
    ripples.forEach(r => {
      ctx.strokeStyle = `rgba(248,113,113,${r.a})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      r.r += 2.8;
      r.a *= 0.92;
    });

    if (state.phase === 'conflict' || state.phase === 'ruins') {
      if (Math.random() < (state.phase === 'ruins' ? 0.35 : 0.22)) {
        particles.push({
          x: Math.random() * (lastW - (lastW > 900 ? 280 : 0)),
          y: lastH + 10,
          vy: -0.9 - Math.random() * 1.5,
          vx: (Math.random() - 0.5) * 0.7,
          r: 1.5 + Math.random() * 2.5,
          a: 0.85,
          col: state.phase === 'ruins' ? '#a8a29e' : '#f97316',
        });
      }
    }
    particles = particles.filter(p => p.a > 0.05 && p.y > -20);
    particles.forEach(p => {
      ctx.globalAlpha = p.a;
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      p.x += p.vx;
      p.y += p.vy;
      p.a *= 0.992;
    });
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    const dt = Math.min(0.08, Math.max(0.008, (now - lastFrameMs) * 0.001));
    lastFrameMs = now;
    const t = now * 0.001;
    if (snapshot) {
      const m = isoMetrics();
      drawBackground(t, snapshot.world, snapshot.state);
      drawDioramaHull(m, snapshot.world, snapshot.state, t);
      snapshot.world.zones.forEach(z => drawRoom(z, m, t, snapshot.world, snapshot.state));
      const sorted = [...snapshot.npcs].sort((a, b) => (a.x + a.y) - (b.x + b.y));
      sorted.forEach(n => drawNpc(n, m, t, dt));
      drawScorchAndParticles(m, snapshot.state);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  async function interact(npcId, sx, sy) {
    if (sx != null) ripples.push({ x: sx, y: sy, r: 10, a: 0.95 });
    try {
      const res = await fetch(`/api/npcs/${encodeURIComponent(npcId)}/interact`, { method: 'POST' });
      if (res.ok) updateHud(await res.json());
    } catch {}
  }

  canvas.addEventListener('click', e => {
    if (!snapshot) return;
    const m = isoMetrics();
    let best = null, bestD = 42;
    snapshot.npcs.forEach(n => {
      const sm = smoothNpcs[n.npc_id] || n;
      const p = toIso(sm.x, sm.y, m);
      const d = Math.hypot(e.clientX - p.x, e.clientY - (p.y - 22));
      if (d < bestD) { bestD = d; best = { id: n.npc_id, x: p.x, y: p.y - 22 }; }
    });
    if (best) interact(best.id, best.x, best.y);
  });

  function updateHud(data) {
    snapshot = data;
    if (data.world && data.world.npc_looks) lookById = data.world.npc_looks;
    document.title = data.world.name;
    document.getElementById('worldName').textContent = data.world.name;
    document.getElementById('dayBadge').textContent = `Día ${data.state.day_count}`;
    document.getElementById('dbBadge').textContent = data.state.db_mode;

    const ph = document.getElementById('phaseBadge');
    ph.textContent = data.state.phase.toUpperCase();
    ph.className = 'phase-badge ' + data.state.phase;

    const tens = Math.round(data.state.tension);
    document.getElementById('tensionPct').textContent = tens + '%';
    document.getElementById('tensionFill').style.width = tens + '%';

    document.getElementById('btnPause').textContent = data.state.paused ? '▶' : '⏸';
    document.getElementById('btnSpeed').textContent = data.state.speed + '×';

    document.getElementById('npcList').innerHTML = data.npcs.map(n => `
      <div class="npc-row" data-npc="${n.npc_id}">
        <div class="npc-row-top">
          <span class="npc-name"><i class="npc-dot" style="background:${n.color}"></i>${n.name}</span>
          <span class="npc-cr">${n.credits} cr</span>
        </div>
        <div class="npc-mini-bars">
          <div>Hambre<div class="mini-bar"><div style="width:${Math.round(n.hunger)}%;background:#f59e0b"></div></div></div>
          <div>Energía<div class="mini-bar"><div style="width:${Math.round(n.energy)}%;background:#38bdf8"></div></div></div>
          <div>Ánimo<div class="mini-bar"><div style="width:${Math.round(n.mood)}%;background:#22c55e"></div></div></div>
        </div>
      </div>`).join('');

    document.querySelectorAll('.npc-row').forEach(row => {
      row.onclick = () => interact(row.dataset.npc);
    });

    document.getElementById('eventList').innerHTML = (data.events || []).map(ev =>
      `<div class="ev-item ${ev.action}">${ev.emoji} ${ev.message || ev.action}</div>`
    ).join('');
  }

  document.getElementById('btnLight').onclick = () => {
    lightIdx = (lightIdx + 1) % lightModes.length;
    const labels = { auto: '☀ Auto', day: '☀ Día', sunset: '🌇 Tarde', night: '🌙 Noche' };
    document.getElementById('btnLight').textContent = labels[lightModes[lightIdx]];
  };
  document.getElementById('btnPause').onclick = async () => {
    if (!snapshot) return;
    const res = await fetch('/api/sim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused: !snapshot.state.paused }),
    });
    if (res.ok) updateHud(await res.json());
  };
  document.getElementById('btnSpeed').onclick = async () => {
    if (!snapshot) return;
    const next = snapshot.state.speed >= 2 ? 1 : 2;
    const res = await fetch('/api/sim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speed: next }),
    });
    if (res.ok) updateHud(await res.json());
  };

  function connect() {
    const dot = document.getElementById('connDot');
    const es = new EventSource('/events');
    es.onopen = () => dot.classList.remove('off');
    es.onmessage = ev => {
      try { updateHud(JSON.parse(ev.data)); } catch {}
    };
    es.onerror = () => { dot.classList.add('off'); };
  }
  connect();
})();
