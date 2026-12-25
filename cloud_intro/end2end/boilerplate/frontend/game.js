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
  let lastFrameMs = performance.now();

  let deckImg = null;
  let deckSrc = '';
  let deckReady = false;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    lastW = window.innerWidth;
    lastH = window.innerHeight;
    canvas.width = Math.floor(lastW * dpr);
    canvas.height = Math.floor(lastH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!stars.length) {
      for (let i = 0; i < 120; i++) {
        stars.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.5 + Math.random() * 1.8,
          a: 0.25 + Math.random() * 0.75,
          s: 0.4 + Math.random() * 1.4,
          col: ['#e0f2fe', '#fef9c3', '#bae6fd', '#f5d0fe'][i % 4],
        });
      }
    }
  }
  window.addEventListener('resize', resize);
  resize();

  function ensureDeckImage(url) {
    if (!url || url === deckSrc) return;
    deckSrc = url;
    deckReady = false;
    const img = new Image();
    img.onload = () => { deckImg = img; deckReady = true; };
    img.onerror = () => { deckReady = false; };
    img.src = url + '?v=1';
  }

  function getLightingMode() {
    const m = lightModes[lightIdx];
    if (m !== 'auto') return m;
    const h = new Date().getHours();
    if (h >= 8 && h < 18) return 'day';
    if (h >= 18 && h < 21) return 'sunset';
    return 'night';
  }

  function getDeckRect() {
    const sidePad = lastW > 900 ? 276 : 0;
    const availW = lastW - sidePad;
    const availH = lastH;
    const imgRatio = (deckReady && deckImg) ? (deckImg.naturalWidth / deckImg.naturalHeight) : (16 / 9);
    let dw = availW;
    let dh = dw / imgRatio;
    if (dh > availH) {
      dh = availH;
      dw = dh * imgRatio;
    }
    // Slight overscan zoom so diorama fills generously
    const zoom = 1.04;
    dw *= zoom;
    dh *= zoom;
    const dx = (availW - dw) * 0.5;
    const dy = (availH - dh) * 0.5 + 14;
    return { x: dx, y: dy, w: dw, h: dh };
  }

  function toScreen(nx, ny, rect) {
    return {
      x: rect.x + nx * rect.w,
      y: rect.y + ny * rect.h,
    };
  }

  function drawBackdrop(t, world, state) {
    const mode = getLightingMode();
    const grad = ctx.createRadialGradient(lastW * 0.36, lastH * 0.3, 30, lastW * 0.4, lastH * 0.5, Math.max(lastW, lastH) * 0.9);
    if (state.phase === 'conflict') {
      grad.addColorStop(0, '#31101a');
      grad.addColorStop(1, '#050307');
    } else if (state.phase === 'ruins') {
      grad.addColorStop(0, '#1f1b1a');
      grad.addColorStop(1, '#050506');
    } else if (mode === 'sunset') {
      grad.addColorStop(0, '#231333');
      grad.addColorStop(1, '#04060e');
    } else {
      grad.addColorStop(0, '#09182e');
      grad.addColorStop(1, '#02040a');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, lastW, lastH);

    // Twinkling ambient stars
    stars.forEach((st, i) => {
      const tw = 0.4 + 0.6 * Math.sin(t * st.s + i * 1.9);
      ctx.globalAlpha = st.a * tw * 0.85;
      ctx.fillStyle = st.col;
      ctx.beginPath();
      ctx.arc(st.x * lastW, st.y * lastH, st.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function drawDeck(rect, world, state, t) {
    if (deckReady && deckImg) {
      ctx.save();
      ctx.drawImage(deckImg, rect.x, rect.y, rect.w, rect.h);

      // Subtle living glow pulse near central reactor core
      if (world.theme === 'spaceship') {
        const cx = rect.x + rect.w * 0.50;
        const cy = rect.y + rect.h * 0.48;
        const pulse = 0.65 + 0.35 * Math.sin(t * 2.6);
        const col = state.phase === 'conflict' ? 'rgba(239,68,68,' : 'rgba(56,189,248,';
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rect.w * 0.14 * pulse);
        g.addColorStop(0, col + (0.28 * pulse) + ')');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rect.w * 0.14 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      // Clean fallback slab if a custom student world has no deck.png yet
      ctx.save();
      ctx.fillStyle = world.palette.floor_a || '#1e293b';
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(rect.x + rect.w * 0.12, rect.y + rect.h * 0.15, rect.w * 0.76, rect.h * 0.7, 28);
      ctx.fill();
      ctx.stroke();
      (world.zones || []).forEach(z => {
        const zx = rect.x + rect.w * (0.14 + (z.x / 12) * 0.72);
        const zy = rect.y + rect.h * (0.17 + (z.y / 10) * 0.66);
        const zw = rect.w * (z.w / 12) * 0.72;
        const zh = rect.h * (z.h / 10) * 0.66;
        ctx.fillStyle = z.color;
        ctx.beginPath();
        ctx.roundRect(zx, zy, zw, zh, 14);
        ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '700 13px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${z.icon || ''} ${z.name}`, zx + zw / 2, zy + zh / 2);
      });
      ctx.restore();
    }

    // Lighting / Irreversible phase atmosphere tint (teamLab style)
    const mode = getLightingMode();
    if (state.phase === 'conflict') {
      const blink = 0.10 + 0.08 * Math.sin(t * 7);
      ctx.fillStyle = `rgba(220,38,38,${blink})`;
      ctx.fillRect(0, 0, lastW, lastH);
    } else if (state.phase === 'tense') {
      ctx.fillStyle = 'rgba(217,119,6,0.09)';
      ctx.fillRect(0, 0, lastW, lastH);
    } else if (state.phase === 'ruins') {
      ctx.fillStyle = 'rgba(28,25,23,0.42)';
      ctx.fillRect(0, 0, lastW, lastH);
    } else if (mode === 'sunset') {
      ctx.fillStyle = 'rgba(234,88,12,0.08)';
      ctx.fillRect(0, 0, lastW, lastH);
    } else if (mode === 'night') {
      ctx.fillStyle = 'rgba(2,6,23,0.22)';
      ctx.fillRect(0, 0, lastW, lastH);
    }
  }

  function drawNpc(npc, rect, t, dt) {
    const sm = smoothNpcs[npc.npc_id] || { x: npc.x, y: npc.y, facing: 1, phase: Math.random() * 6 };
    const k = 1 - Math.exp(-8.0 * dt);
    const prevX = sm.x, prevY = sm.y;
    sm.x += (npc.x - sm.x) * k;
    sm.y += (npc.y - sm.y) * k;
    const vx = (sm.x - prevX) / dt;
    const vy = (sm.y - prevY) / dt;
    const spd = Math.hypot(vx, vy);
    if (Math.abs(vx) > 0.008) sm.facing = vx >= 0 ? 1 : -1;
    const moving = spd > 0.012 || Boolean(npc.moving);
    if (moving) sm.phase += dt * Math.min(13, 7 + spd * 65);
    smoothNpcs[npc.npc_id] = sm;

    const look = npc.look || {};
    const skin = look.skin || '#f1c7a4';
    const hair = look.hair || '#2d1c12';
    const hairStyle = look.hair_style || 'short';
    const acc = look.accessory || '';
    const s = Math.max(0.75, Math.min(1.22, rect.w / 1080)) * (look.height || 1.0);
    const w = s * (look.build || 1.0);
    const isSpace = snapshot.world.theme === 'spaceship';

    const pos = toScreen(sm.x, sm.y, rect);
    const stride = moving ? Math.sin(sm.phase) * 5.2 : 0;
    const liftA = moving ? Math.max(0, -Math.cos(sm.phase)) * 3.0 : 0;
    const liftB = moving ? Math.max(0, Math.cos(sm.phase)) * 3.0 : 0;
    const arm = moving ? -stride * 0.9 : Math.sin(t * 2 + npc.npc_id.length) * 0.7;
    const bob = moving ? Math.abs(Math.sin(sm.phase)) * 2.8 : Math.sin(t * 2.3 + npc.npc_id.length) * 1.1;

    if (moving && Math.random() < 0.07) {
      particles.push({
        x: pos.x + (Math.random() - 0.5) * 6,
        y: pos.y + 3,
        vy: -0.25,
        vx: (Math.random() - 0.5) * 0.2,
        r: 1.8 + Math.random() * 1.4,
        a: 0.35,
        col: '#e2e8f0',
      });
    }

    ctx.save();
    // Ground contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 4 * s, 15 * w, 6.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hit flash ring
    if (npc.hit_flash > 0) {
      ctx.strokeStyle = 'rgba(239,68,68,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + 3 * s, 21 * w, 9.5 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Character body flipped to face movement direction
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.scale(sm.facing, 1);

    // Subtle dark outline helper for crisp visibility over detailed art
    const outline = 'rgba(2,6,23,0.72)';

    // Boots / legs
    ctx.fillStyle = isSpace ? '#0f172a' : '#27272a';
    ctx.beginPath();
    ctx.roundRect(-6 * w + stride * 0.55, -10.5 * s - liftA, 5.2 * w, 12 * s, 2.5 * s);
    ctx.roundRect(0.8 * w - stride * 0.55, -10.5 * s - liftB, 5.2 * w, 12 * s, 2.5 * s);
    ctx.fill();

    // Back arm
    ctx.fillStyle = npc.hit_flash > 0 ? '#ef4444' : npc.color;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-13 * w - arm * 0.4, -26 * s - bob, 4.6 * w, 13.5 * s, 2.3 * s);
    ctx.fill(); ctx.stroke();

    // Torso
    ctx.fillStyle = npc.hit_flash > 0 ? '#ef4444' : npc.color;
    ctx.beginPath();
    ctx.roundRect(-9.8 * w, -28 * s - bob, 19.6 * w, 19.5 * s, 6 * s);
    ctx.fill(); ctx.stroke();

    // Front arm
    ctx.fillStyle = npc.hit_flash > 0 ? '#ef4444' : npc.color;
    ctx.beginPath();
    ctx.roundRect(8.4 * w + arm * 0.4, -26 * s - bob, 4.6 * w, 13.5 * s, 2.3 * s);
    ctx.fill(); ctx.stroke();

    // Belt & outfit detail
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-9.2 * w, -14.5 * s - bob, 18.4 * w, 3 * s);
    if (acc === 'apron') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(-6.5 * w, -23 * s - bob, 13 * w, 14 * s, 2 * s);
      ctx.fill();
    } else if (acc === 'scarf') {
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.roundRect(-8 * w, -29 * s - bob, 16 * w, 4.5 * s, 2 * s);
      ctx.fill();
    } else if (isSpace) {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-2.5 * w, -23.5 * s - bob, 6 * w, 4 * s);
    }

    // Ponytail
    if (hairStyle === 'ponytail') {
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.ellipse(-9.5 * s, -35 * s - bob, 4.2 * s, 7.8 * s, -0.35 + (moving ? Math.sin(sm.phase) * 0.14 : 0), 0, Math.PI * 2);
      ctx.fill();
    }

    // Head
    const hy = -37.5 * s - bob;
    ctx.fillStyle = skin;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, hy, 10.5 * s, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // Hair
    ctx.fillStyle = hair;
    if (hairStyle === 'bob') {
      ctx.beginPath();
      ctx.arc(0, hy - 2 * s, 11.1 * s, Math.PI * 0.88, Math.PI * 2.12);
      ctx.fill();
      ctx.fillRect(-10.8 * s, hy - 2 * s, 3.8 * s, 8.2 * s);
      ctx.fillRect(7 * s, hy - 2 * s, 3.8 * s, 8.2 * s);
    } else if (hairStyle === 'bun') {
      ctx.beginPath(); ctx.arc(0, hy - 3 * s, 10.6 * s, Math.PI, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-2 * s, hy - 13 * s, 4.8 * s, 0, Math.PI * 2); ctx.fill();
    } else if (hairStyle === 'cap') {
      ctx.fillStyle = '#b45309';
      ctx.beginPath(); ctx.arc(0, hy - 3 * s, 10.8 * s, Math.PI, Math.PI * 2); ctx.fill();
      ctx.fillRect(-1 * s, hy - 5.5 * s, 13.5 * s, 3.2 * s);
    } else if (hairStyle === 'chef') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.roundRect(-7.5 * s, hy - 14.5 * s, 15 * s, 8 * s, 3 * s); ctx.fill();
      ctx.beginPath(); ctx.arc(-4 * s, hy - 15.5 * s, 4.4 * s, 0, Math.PI * 2); ctx.arc(4 * s, hy - 15.5 * s, 4.4 * s, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(0, hy - 3.2 * s, 10.6 * s, Math.PI, Math.PI * 2); ctx.fill();
    }
    if (hairStyle === 'beard') {
      ctx.fillStyle = hair;
      ctx.beginPath(); ctx.arc(1.5 * s, hy + 4.8 * s, 6.4 * s, 0, Math.PI); ctx.fill();
    }

    // Accessories
    if (acc === 'visor') {
      ctx.fillStyle = 'rgba(14,165,233,0.85)';
      ctx.beginPath(); ctx.roundRect(-5.5 * s, hy - 3 * s, 15 * s, 4.8 * s, 2.2 * s); ctx.fill();
    } else if (acc === 'goggles') {
      ctx.fillStyle = '#334155'; ctx.fillRect(-8.5 * s, hy - 7.8 * s, 17.5 * s, 3.2 * s);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(-2.5 * s, hy - 6.2 * s, 2.6 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4.8 * s, hy - 6.2 * s, 2.6 * s, 0, Math.PI * 2); ctx.fill();
    } else if (acc === 'headband') {
      ctx.fillStyle = '#f43f5e'; ctx.fillRect(-10 * s, hy - 5.5 * s, 20 * s, 2.8 * s);
    } else if (acc === 'headset') {
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, hy - 1 * s, 11.4 * s, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(-9.8 * s, hy, 3 * s, 0, Math.PI * 2); ctx.fill();
    }

    // Eyes & expression
    if (acc !== 'visor') {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-1.8 * s, hy + 0.5 * s, 1.5 * s, 0, Math.PI * 2);
      ctx.arc(4.8 * s, hy + 0.5 * s, 1.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    const angry = npc.mood < 40 || npc.hit_flash > 0;
    ctx.strokeStyle = angry ? '#991b1b' : '#451a03';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (angry) ctx.arc(1.5 * s, hy + 6.8 * s, 3 * s, Math.PI * 1.15, Math.PI * 1.85);
    else ctx.arc(1.5 * s, hy + 3.5 * s, 3 * s, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.restore(); // end facing flip

    // Name pill (upright)
    ctx.font = '800 11px -apple-system, sans-serif';
    const nw = ctx.measureText(npc.name).width + 12;
    ctx.fillStyle = 'rgba(2,6,23,0.82)';
    ctx.beginPath();
    ctx.roundRect(pos.x - nw / 2, pos.y + 10, nw, 17, 7);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(npc.name, pos.x, pos.y + 18.8);

    // Real speech bubble (or emoji icon)
    const hyWorld = pos.y - 37.5 * s - bob;
    if (npc.speech_ticks > 0 && npc.speech) {
      ctx.font = '700 11px -apple-system, sans-serif';
      const sw = ctx.measureText(npc.speech).width + 14;
      const bx = pos.x - sw / 2;
      const by = hyWorld - 34 * s;
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.strokeStyle = 'rgba(15,23,42,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, sw, 21, 9);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.fillText(npc.speech, pos.x, by + 11);
    } else if (npc.bubble_ticks > 0 && npc.bubble) {
      const by = hyWorld - 24 * s;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(pos.x, by, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '13px sans-serif';
      ctx.fillText(npc.bubble, pos.x, by + 1);
    }
    ctx.restore();
  }

  function drawEffects(state) {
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
          x: Math.random() * (lastW - (lastW > 900 ? 276 : 0)),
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
      const rect = getDeckRect();
      drawBackdrop(t, snapshot.world, snapshot.state);
      drawDeck(rect, snapshot.world, snapshot.state, t);
      const sorted = [...snapshot.npcs].sort((a, b) => a.y - b.y);
      sorted.forEach(n => drawNpc(n, rect, t, dt));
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
    const rect = getDeckRect();
    let best = null, bestD = 44;
    snapshot.npcs.forEach(n => {
      const sm = smoothNpcs[n.npc_id] || n;
      const p = toScreen(sm.x, sm.y, rect);
      const d = Math.hypot(e.clientX - p.x, e.clientY - (p.y - 20));
      if (d < bestD) { bestD = d; best = { id: n.npc_id, x: p.x, y: p.y - 20 }; }
    });
    if (best) interact(best.id, best.x, best.y);
  });

  function updateHud(data) {
    snapshot = data;
    if (data.world && data.world.deck_image) ensureDeckImage(data.world.deck_image);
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
        <div style="font-size:10.5px;color:#94a3b8;margin-bottom:5px">${n.task_label || n.role}</div>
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
