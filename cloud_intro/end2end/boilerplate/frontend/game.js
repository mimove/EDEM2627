(() => {
  const canvas = document.getElementById('worldCanvas');
  const ctx = canvas.getContext('2d');

  let snapshot = null;
  let smoothNpcs = {};
  let ripples = [];
  let particles = [];
  let stars = [];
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
      for (let i = 0; i < 95; i++) {
        stars.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.6 + Math.random() * 1.8,
          a: 0.3 + Math.random() * 0.7,
          s: 0.4 + Math.random() * 1.2,
        });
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
    const sidePad = lastW > 900 ? 280 : 20;
    const availW = lastW - sidePad - 40;
    const availH = lastH - 140;
    const tileW = Math.min(availW / ((gw + gh) * 0.54), availH / ((gw + gh) * 0.28), 78);
    const tileH = tileW * 0.5;
    const originX = (availW * 0.5) + 20 + ((gh - gw) * tileW * 0.25);
    const originY = (lastH * 0.5) - ((gw + gh) * tileH * 0.22) + 34;
    return { tileW, tileH, originX, originY, gw, gh };
  }

  function toIso(gx, gy, m) {
    return {
      x: m.originX + (gx - gy) * (m.tileW / 2),
      y: m.originY + (gx + gy) * (m.tileH / 2),
    };
  }

  function drawBackground(t, world, state) {
    const mode = getLightingMode();
    const p = world.palette;
    let topCol = p.sky_day || '#0f2027';
    if (mode === 'sunset') topCol = p.sky_sunset || '#2c1b29';
    if (mode === 'night') topCol = p.sky_night || '#070b14';

    const grad = ctx.createRadialGradient(lastW * 0.36, lastH * 0.28, 30, lastW * 0.4, lastH * 0.5, Math.max(lastW, lastH) * 0.85);
    if (state.phase === 'conflict') {
      grad.addColorStop(0, '#3b151e');
      grad.addColorStop(1, '#09060b');
    } else if (state.phase === 'ruins') {
      grad.addColorStop(0, '#262121');
      grad.addColorStop(1, '#070708');
    } else {
      grad.addColorStop(0, topCol);
      grad.addColorStop(1, '#04070d');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, lastW, lastH);

    // Ambient stars / fireflies
    const isSpace = world.theme === 'spaceship';
    stars.forEach((st, i) => {
      const twinkle = 0.45 + 0.55 * Math.sin(t * st.s + i * 1.7);
      const sx = st.x * lastW + (isSpace ? 0 : Math.sin(t * 0.25 + i) * 14);
      const sy = st.y * lastH + (isSpace ? 0 : Math.cos(t * 0.2 + i) * 10);
      ctx.globalAlpha = st.a * twinkle * (mode === 'day' && !isSpace ? 0.25 : 0.9);
      ctx.fillStyle = isSpace ? '#e0f2fe' : (state.phase === 'conflict' ? '#fca5a5' : '#fde68a');
      ctx.beginPath();
      ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function drawSlab(m, palette, phase) {
    const { gw, gh } = m;
    const pN = toIso(0, 0, m);
    const pE = toIso(gw, 0, m);
    const pS = toIso(gw, gh, m);
    const pW = toIso(0, gh, m);
    const depth = m.tileH * 0.85;

    // Soft floating shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.moveTo(pN.x, pN.y + depth + 26);
    ctx.lineTo(pE.x + 14, pE.y + depth + 26);
    ctx.lineTo(pS.x, pS.y + depth + 36);
    ctx.lineTo(pW.x - 14, pW.y + depth + 26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Left beveled side
    ctx.fillStyle = phase === 'ruins' ? '#1c1917' : '#0f172a';
    ctx.beginPath();
    ctx.moveTo(pW.x, pW.y);
    ctx.lineTo(pS.x, pS.y);
    ctx.lineTo(pS.x, pS.y + depth);
    ctx.lineTo(pW.x, pW.y + depth);
    ctx.closePath();
    ctx.fill();

    // Right beveled side
    ctx.fillStyle = phase === 'ruins' ? '#292524' : '#162336';
    ctx.beginPath();
    ctx.moveTo(pS.x, pS.y);
    ctx.lineTo(pE.x, pE.y);
    ctx.lineTo(pE.x, pE.y + depth);
    ctx.lineTo(pS.x, pS.y + depth);
    ctx.closePath();
    ctx.fill();

    // Base tiles
    for (let x = 0; x < gw; x++) {
      for (let y = 0; y < gh; y++) {
        const a = toIso(x, y, m);
        const b = toIso(x + 1, y, m);
        const c = toIso(x + 1, y + 1, m);
        const d = toIso(x, y + 1, m);
        ctx.fillStyle = (x + y) % 2 === 0 ? palette.floor_a : palette.floor_b;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = palette.grid_line || 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function drawZone(z, m, t) {
    const a = toIso(z.x, z.y, m);
    const b = toIso(z.x + z.w, z.y, m);
    const c = toIso(z.x + z.w, z.y + z.h, m);
    const d = toIso(z.x, z.y + z.h, m);

    ctx.save();
    ctx.fillStyle = z.color;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Zone prop centerpiece
    const ctr = toIso(z.x + z.w / 2, z.y + z.h / 2, m);
    if (z.prop === 'fountain' || z.prop === 'reactor') {
      const pulse = 1 + Math.sin(t * 2.5) * 0.12;
      const g = ctx.createRadialGradient(ctr.x, ctr.y - 6, 4, ctr.x, ctr.y - 6, m.tileW * 0.65 * pulse);
      g.addColorStop(0, z.prop === 'reactor' ? 'rgba(56,189,248,0.65)' : 'rgba(45,212,191,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ctr.x, ctr.y - 6, m.tileW * 0.65 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = z.prop === 'reactor' ? '#38bdf8' : '#2dd4bf';
      ctx.beginPath();
      ctx.ellipse(ctr.x, ctr.y, m.tileW * 0.24, m.tileH * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(ctr.x, ctr.y + 4, m.tileW * 0.34, m.tileH * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `${Math.max(16, Math.round(m.tileW * 0.36))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(z.icon || '◆', ctr.x, ctr.y - 4);
    }

    // Zone label
    ctx.font = `700 ${Math.max(10, Math.round(m.tileW * 0.17))}px -apple-system, sans-serif`;
    ctx.fillStyle = 'rgba(241,245,249,0.88)';
    ctx.textAlign = 'center';
    ctx.fillText(z.name, ctr.x, c.y - 10);
    ctx.restore();
  }

  function drawNpc(npc, m, t) {
    const sm = smoothNpcs[npc.npc_id] || { x: npc.x, y: npc.y };
    sm.x += (npc.x - sm.x) * 0.16;
    sm.y += (npc.y - sm.y) * 0.16;
    smoothNpcs[npc.npc_id] = sm;

    const pos = toIso(sm.x, sm.y, m);
    const moving = Math.hypot(npc.target_x - sm.x, npc.target_y - sm.y) > 0.08;
    const bob = moving ? Math.abs(Math.sin(t * 9 + npc.npc_id.length)) * 5 : Math.sin(t * 2.5 + pos.x * 0.02) * 1.5;
    const s = Math.max(0.75, m.tileW / 62);

    ctx.save();
    // Contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 4, 13 * s, 6.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hit flash ring
    if (npc.hit_flash > 0) {
      ctx.strokeStyle = 'rgba(239,68,68,0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 3, 18 * s, 9 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Body (capsule)
    ctx.fillStyle = npc.hit_flash > 0 ? '#ef4444' : npc.color;
    ctx.beginPath();
    ctx.roundRect(pos.x - 9 * s, pos.y - 24 * s - bob, 18 * s, 23 * s, 8 * s);
    ctx.fill();

    // Head
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(pos.x, pos.y - 31 * s - bob, 9.5 * s, 0, Math.PI * 2);
    ctx.fill();

    // Eyes / visor
    ctx.fillStyle = snapshot.world.theme === 'spaceship' ? '#0f172a' : '#1e293b';
    if (snapshot.world.theme === 'spaceship') {
      ctx.beginPath();
      ctx.roundRect(pos.x - 6 * s, pos.y - 34 * s - bob, 12 * s, 5 * s, 2.5 * s);
      ctx.fill();
      ctx.fillStyle = 'rgba(56,189,248,0.6)';
      ctx.fillRect(pos.x - 4 * s, pos.y - 33 * s - bob, 5 * s, 1.8 * s);
    } else {
      ctx.beginPath();
      ctx.arc(pos.x - 3 * s, pos.y - 31 * s - bob, 1.5 * s, 0, Math.PI * 2);
      ctx.arc(pos.x + 3 * s, pos.y - 31 * s - bob, 1.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Name pill
    ctx.font = `700 ${Math.max(10, Math.round(11 * s))}px -apple-system, sans-serif`;
    const nw = ctx.measureText(npc.name).width + 10;
    ctx.fillStyle = 'rgba(2,6,23,0.75)';
    ctx.beginPath();
    ctx.roundRect(pos.x - nw / 2, pos.y + 10, nw, 16, 6);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(npc.name, pos.x, pos.y + 18.5);

    // Floating action bubble
    if (npc.bubble_ticks > 0 && npc.bubble) {
      const by = pos.y - 54 * s - bob;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(pos.x, by, 12 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `${Math.round(13 * s)}px sans-serif`;
      ctx.fillText(npc.bubble, pos.x, by + 1);
    }
    ctx.restore();
  }

  function drawEffects(state) {
    // Click ripples
    ripples = ripples.filter(r => r.a > 0.02);
    ripples.forEach(r => {
      ctx.strokeStyle = `rgba(248,113,113,${r.a})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      r.r += 2.6;
      r.a *= 0.92;
    });

    // Tension embers / ash
    if (state.phase === 'conflict' || state.phase === 'ruins') {
      if (Math.random() < (state.phase === 'ruins' ? 0.35 : 0.22)) {
        particles.push({
          x: Math.random() * (lastW - (lastW > 900 ? 280 : 0)),
          y: lastH + 10,
          vy: -0.9 - Math.random() * 1.4,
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
    const t = now * 0.001;
    if (snapshot) {
      const m = isoMetrics();
      drawBackground(t, snapshot.world, snapshot.state);
      drawSlab(m, snapshot.world.palette, snapshot.state.phase);
      snapshot.world.zones.forEach(z => drawZone(z, m, t));
      const sorted = [...snapshot.npcs].sort((a, b) => (a.x + a.y) - (b.x + b.y));
      sorted.forEach(n => drawNpc(n, m, t));
      drawEffects(snapshot.state);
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
    let best = null, bestD = 38;
    snapshot.npcs.forEach(n => {
      const sm = smoothNpcs[n.npc_id] || n;
      const p = toIso(sm.x, sm.y, m);
      const d = Math.hypot(e.clientX - p.x, e.clientY - (p.y - 18));
      if (d < bestD) { bestD = d; best = { id: n.npc_id, x: p.x, y: p.y - 18 }; }
    });
    if (best) interact(best.id, best.x, best.y);
  });

  function updateHud(data) {
    snapshot = data;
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
