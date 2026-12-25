(() => {
  const canvas = document.getElementById('worldCanvas');
  const ctx = canvas.getContext('2d');

  // Native 16-bit pixel-art virtual resolution (22 x 13 tiles @ 16px)
  const TILE = 16;
  const MAP_W = 22;
  const MAP_H = 13;
  const VW = MAP_W * TILE; // 352
  const VH = MAP_H * TILE; // 208

  const buf = document.createElement('canvas');
  buf.width = VW;
  buf.height = VH;
  const bctx = buf.getContext('2d');
  bctx.imageSmoothingEnabled = false;

  // Load real CC0 pixel-art assets (Pixel-Boy Ninja Adventure)
  function loadImg(src) {
    const img = new Image();
    img.src = src;
    return img;
  }
  const IMG = {
    village: loadImg('/static/assets/tiles/village.png'),
    floor: loadImg('/static/assets/tiles/floor.png'),
    waterAnim: loadImg('/static/assets/tiles/water_anim.png'),
    shadow: loadImg('/static/assets/chars/shadow.png'),
    samuraiBlue: loadImg('/static/assets/chars/samurai_blue.png'),
    ninjaBlue: loadImg('/static/assets/chars/ninja_blue.png'),
    samuraiGreen: loadImg('/static/assets/chars/samurai_green.png'),
    pig: loadImg('/static/assets/chars/pig.png'),
    crate: loadImg('/static/assets/props/crate.png'),
    pot: loadImg('/static/assets/props/pot.png'),
    grass: loadImg('/static/assets/props/grass.png'),
    petal: loadImg('/static/assets/props/petal.png'),
  };

  // Exact spritesheet assignments per NPC id
  const NPC_SPRITE_KEYS = ['samuraiBlue', 'ninjaBlue', 'samuraiGreen', 'samuraiBlue'];

  // Hand-placed lush village scenery (Y-sorted with characters!)
  const SCENERY = [
    // Perimeter lush forest trees (village.png exact coords)
    { type: 'img', img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: -0.4, ty: -0.4 },
    { type: 'img', img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 19.3, ty: -0.3 },
    { type: 'img', img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 3.1, ty: -0.2 },
    { type: 'img', img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 17.6, ty: 0.1 },
    { type: 'img', img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: -0.5, ty: 9.2 },
    { type: 'img', img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 19.2, ty: 9.0 },
    { type: 'img', img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 0.1, ty: 5.0 },
    { type: 'img', img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 19.8, ty: 4.8 },

    // Main Village Houses (mossy wooden dojo + house + shrine gate)
    { type: 'img', img: 'village', sx: 192, sy: 112, sw: 64, sh: 80, tx: 4.6, ty: 0.2 },
    { type: 'img', img: 'village', sx: 256, sy: 80, sw: 64, sh: 80, tx: 13.0, ty: 0.1 },
    { type: 'img', img: 'village', sx: 176, sy: 0, sw: 48, sh: 48, tx: 9.5, ty: 1.0 },

    // Stone Frog Shrine & pillars in central plaza
    { type: 'img', img: 'village', sx: 144, sy: 80, sw: 32, sh: 32, tx: 10.0, ty: 5.2 },
    { type: 'img', img: 'village', sx: 32, sy: 48, sw: 16, sh: 48, tx: 8.6, ty: 4.0 },
    { type: 'img', img: 'village', sx: 32, sy: 48, sw: 16, sh: 48, tx: 12.4, ty: 4.0 },

    // Market stalls / bookshelves / crates / pots
    { type: 'img', img: 'village', sx: 256, sy: 160, sw: 64, sh: 32, tx: 4.2, ty: 8.6 },
    { type: 'img', img: 'crate', tx: 3.4, ty: 9.5 },
    { type: 'img', img: 'crate', tx: 8.4, ty: 9.2 },
    { type: 'img', img: 'pot', tx: 4.2, ty: 5.2 },
    { type: 'img', img: 'pot', tx: 16.5, ty: 5.0 },
    { type: 'img', img: 'pot', tx: 13.8, ty: 8.8 },

    // Decorative bushes & grass tufts
    { type: 'img', img: 'village', sx: 64, sy: 80, sw: 16, sh: 16, tx: 3.4, ty: 4.4 },
    { type: 'img', img: 'village', sx: 80, sy: 80, sw: 16, sh: 16, tx: 17.5, ty: 4.6 },
    { type: 'img', img: 'village', sx: 64, sy: 80, sw: 16, sh: 16, tx: 16.8, ty: 8.6 },
    { type: 'img', img: 'grass', tx: 7.4, ty: 5.8 },
    { type: 'img', img: 'grass', tx: 14.2, ty: 6.4 },
    { type: 'img', img: 'grass', tx: 6.2, ty: 7.6 },
    { type: 'img', img: 'grass', tx: 11.4, ty: 9.8 },
    { type: 'img', img: 'grass', tx: 15.2, ty: 10.2 },
  ];

  // Cute wandering village pig!
  const pig = { x: 11.2, y: 8.2, tx: 12.6, ty: 8.4, facing: 1, timer: 2.0, phase: 0 };

  // Drifting sakura petals
  const petals = Array.from({ length: 24 }, () => ({
    x: Math.random() * VW,
    y: Math.random() * VH,
    vx: 6 + Math.random() * 10,
    vy: 8 + Math.random() * 12,
    frame: Math.floor(Math.random() * 6),
    a: 0.7 + Math.random() * 0.3,
  }));

  // Conflict/ruins embers
  const embers = [];

  let snapshot = null;
  let smoothNpcs = {};
  let ripples = [];
  let lightModes = ['auto', 'day', 'sunset', 'night'];
  let lightIdx = 0;
  let lastW = 0, lastH = 0;
  let lastMs = performance.now();

  function resize() {
    lastW = window.innerWidth;
    lastH = window.innerHeight;
    canvas.width = lastW;
    canvas.height = lastH;
    ctx.imageSmoothingEnabled = false;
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

  function normToBuf(nx, ny) {
    // Map backend normalized 0.18..0.80 x, 0.20..0.78 y -> walkable village clearing (x: 3..18.5, y: 4.3..10.8)
    const tx = 3.0 + ((nx - 0.18) / 0.62) * 15.2;
    const ty = 4.3 + ((ny - 0.20) / 0.58) * 6.4;
    return {
      x: Math.max(2.6, Math.min(18.8, tx)) * TILE,
      y: Math.max(4.0, Math.min(11.1, ty)) * TILE,
    };
  }

  function getScreenRect() {
    const sidePad = lastW > 900 ? 276 : 0;
    const availW = lastW - sidePad;
    const availH = lastH;
    const scale = Math.max(availW / VW, availH / VH);
    const dw = VW * scale;
    const dh = VH * scale;
    const dx = (availW - dw) * 0.5;
    const dy = (availH - dh) * 0.5;
    return { x: dx, y: dy, w: dw, h: dh, scale };
  }

  function drawGround(t) {
    // Lush RPG grass base painted with subtle pixel variation
    bctx.fillStyle = '#5f9e3d';
    bctx.fillRect(0, 0, VW, VH);

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        // Checkered organic meadow variation
        const n = (x * 13 + y * 29) % 7;
        if (n === 0 || n === 3) {
          bctx.fillStyle = '#559136';
          bctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        } else if (n === 5) {
          bctx.fillStyle = '#68a845';
          bctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        }
        // Subtle pixel wildflower dots
        if ((x * 7 + y * 11) % 19 === 0 && (y < 4 || y > 9)) {
          bctx.fillStyle = (x + y) % 2 === 0 ? '#fef08a' : '#fbcfe8';
          bctx.fillRect(x * TILE + 5, y * TILE + 6, 2, 2);
          bctx.fillStyle = '#fef9c3';
          bctx.fillRect(x * TILE + 11, y * TILE + 11, 2, 2);
        }
      }
    }

    // Warm dirt village crossroads & central plaza
    bctx.fillStyle = '#b98b5b';
    bctx.fillRect(3 * TILE, 5.6 * TILE, 16 * TILE, 1.9 * TILE); // main horizontal road
    bctx.fillRect(9.8 * TILE, 3.2 * TILE, 2.4 * TILE, 8.2 * TILE); // vertical shrine road
    bctx.fillStyle = '#c89b6a';
    bctx.beginPath();
    bctx.roundRect(8.4 * TILE, 4.6 * TILE, 5.2 * TILE, 3.6 * TILE, 10);
    bctx.fill();

    // Soft pixel dirt edge pebbles
    bctx.fillStyle = '#9c7148';
    for (let i = 0; i < 38; i++) {
      const px = ((i * 53) % (VW - 64)) + 32;
      const py = 5.6 * TILE + ((i * 19) % (2 * TILE - 4));
      bctx.fillRect(px, py, 2, 2);
    }

    // Stone stepping tiles in central plaza (from village.png)
    if (IMG.village.complete && IMG.village.naturalWidth) {
      bctx.drawImage(IMG.village, 96, 48, 48, 32, 9.2 * TILE, 6.9 * TILE, 48, 32);
    }

    // Animated golden shrine lotus lantern on both sides of bridge
    if (IMG.waterAnim.complete && IMG.waterAnim.naturalWidth) {
      const f = Math.floor(t * 4) % 4;
      bctx.drawImage(IMG.waterAnim, f * 16, 0, 16, 16, 9.0 * TILE, 6.4 * TILE, 16, 16);
      bctx.drawImage(IMG.waterAnim, f * 16, 0, 16, 16, 12.0 * TILE, 6.4 * TILE, 16, 16);
    }
  }

  function updatePig(dt) {
    pig.timer -= dt;
    const dx = pig.tx - pig.x;
    const dy = pig.ty - pig.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.06) {
      pig.x += (dx / d) * dt * 1.1;
      pig.y += (dy / d) * dt * 1.1;
      pig.facing = dx >= 0 ? -1 : 1;
      pig.phase += dt * 7;
    } else if (pig.timer <= 0) {
      pig.tx = 6 + Math.random() * 10;
      pig.ty = 6 + Math.random() * 4.5;
      pig.timer = 2.5 + Math.random() * 3.5;
    }
  }

  function drawNpcSprite(npc, idx, t, dt) {
    const sm = smoothNpcs[npc.npc_id] || (() => {
      const p = normToBuf(npc.x, npc.y);
      return { x: p.x, y: p.y, dir: 0, phase: Math.random() * 4, moving: false };
    })();
    const tgt = normToBuf(npc.x, npc.y);
    const k = 1 - Math.exp(-9.0 * dt);
    const prevX = sm.x, prevY = sm.y;
    sm.x += (tgt.x - sm.x) * k;
    sm.y += (tgt.y - sm.y) * k;
    const vx = (sm.x - prevX) / dt;
    const vy = (sm.y - prevY) / dt;
    const spd = Math.hypot(vx, vy);
    sm.moving = spd > 3.5 || Boolean(npc.moving);

    if (spd > 2.2) {
      if (Math.abs(vx) > Math.abs(vy)) sm.dir = vx < 0 ? 2 : 3; // 2=left, 3=right
      else sm.dir = vy < 0 ? 1 : 0; // 1=up, 0=down
    }
    if (sm.moving) sm.phase += dt * 8.5;
    smoothNpcs[npc.npc_id] = sm;

    const sprKey = NPC_SPRITE_KEYS[idx % NPC_SPRITE_KEYS.length];
    const spr = IMG[sprKey];
    const attacking = npc.current_action === 'attack' || npc.hit_flash > 0;
    const row = attacking ? 4 : (sm.moving ? (Math.floor(sm.phase) % 4) : 0);
    const col = sm.dir;

    const drawX = Math.round(sm.x - 8);
    const drawY = Math.round(sm.y - 14);

    // Real pixel contact shadow
    if (IMG.shadow.complete && IMG.shadow.naturalWidth) {
      bctx.drawImage(IMG.shadow, Math.round(sm.x - 6), Math.round(sm.y - 2), 12, 6);
    }

    if (spr.complete && spr.naturalWidth) {
      bctx.save();
      if (npc.hit_flash > 0 && Math.floor(t * 16) % 2 === 0) {
        bctx.filter = 'brightness(1.8) saturate(2) hue-rotate(-30deg)';
      } else if (idx === 3) {
        // Distinguish 4th villager with warm crimson cloak hue
        bctx.filter = 'hue-rotate(155deg) saturate(1.15)';
      }
      bctx.drawImage(spr, col * 16, row * 16, 16, 16, drawX, drawY, 16, 16);
      bctx.restore();
    }

    return sm;
  }

  function drawAtmosphereAndParticles(t, dt, state) {
    // Drifting sakura cherry blossom petals (teamLab mood)
    const showPetals = state.phase !== 'ruins';
    if (showPetals && IMG.petal.complete && IMG.petal.naturalWidth) {
      petals.forEach(pt => {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt + Math.sin(t * 2 + pt.x * 0.1) * 4 * dt;
        if (pt.x > VW + 10) pt.x = -8;
        if (pt.y > VH + 10) pt.y = -8;
        const f = Math.floor(t * 4 + pt.frame) % 6;
        bctx.globalAlpha = pt.a * 0.85;
        bctx.drawImage(IMG.petal, f * 12, 0, 12, 7, Math.round(pt.x), Math.round(pt.y), 9, 5);
      });
      bctx.globalAlpha = 1;
    }

    // Conflict / ruins embers & ash
    if (state.phase === 'conflict' || state.phase === 'ruins') {
      if (Math.random() < 0.35) {
        embers.push({
          x: Math.random() * VW,
          y: VH + 4,
          vy: -14 - Math.random() * 18,
          vx: (Math.random() - 0.5) * 8,
          col: state.phase === 'ruins' ? '#d6d3d1' : '#fb923c',
        });
      }
    }
    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i];
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.y < -6) { embers.splice(i, 1); continue; }
      bctx.fillStyle = e.col;
      bctx.fillRect(Math.round(e.x), Math.round(e.y), 2, 2);
    }

    // Time-of-day / irreversible phase tint overlay
    const lm = getLightingMode();
    if (state.phase === 'conflict') {
      const a = 0.18 + 0.1 * Math.sin(t * 8);
      bctx.fillStyle = `rgba(185, 28, 28, ${a})`;
      bctx.fillRect(0, 0, VW, VH);
    } else if (state.phase === 'ruins') {
      bctx.fillStyle = 'rgba(28, 25, 23, 0.45)';
      bctx.fillRect(0, 0, VW, VH);
    } else if (state.phase === 'tense') {
      bctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
      bctx.fillRect(0, 0, VW, VH);
    } else if (lm === 'sunset') {
      bctx.fillStyle = 'rgba(234, 88, 12, 0.18)';
      bctx.fillRect(0, 0, VW, VH);
    } else if (lm === 'night') {
      bctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      bctx.fillRect(0, 0, VW, VH);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.06, Math.max(0.008, (now - lastMs) * 0.001));
    lastMs = now;
    const t = now * 0.001;
    if (!snapshot) return;

    updatePig(dt);
    drawGround(t);

    // Collect Y-sorted renderables (scenery + pig + villagers)
    const drawList = [];
    SCENERY.forEach(sc => {
      const img = IMG[sc.img];
      if (!img || !img.complete || !img.naturalWidth) return;
      const sh = sc.sh || img.naturalHeight;
      drawList.push({
        sortY: sc.ty * TILE + sh,
        draw: () => {
          if (sc.sw) bctx.drawImage(img, sc.sx, sc.sy, sc.sw, sc.sh, Math.round(sc.tx * TILE), Math.round(sc.ty * TILE), sc.sw, sc.sh);
          else bctx.drawImage(img, Math.round(sc.tx * TILE), Math.round(sc.ty * TILE));
        },
      });
    });

    // Pig entity
    drawList.push({
      sortY: pig.y * TILE,
      draw: () => {
        if (!IMG.pig.complete || !IMG.pig.naturalWidth) return;
        const f = Math.floor(pig.phase) % 2;
        bctx.save();
        bctx.translate(Math.round(pig.x * TILE), Math.round(pig.y * TILE - 12));
        bctx.scale(pig.facing, 1);
        bctx.drawImage(IMG.pig, f * 16, 0, 16, 16, -8, 0, 16, 16);
        bctx.restore();
      },
    });

    // Villagers
    const projected = [];
    snapshot.npcs.forEach((n, idx) => {
      const sm = smoothNpcs[n.npc_id] || normToBuf(n.x, n.y);
      drawList.push({
        sortY: sm.y,
        draw: () => {
          const updated = drawNpcSprite(n, idx, t, dt);
          projected.push({ n, sm: updated });
        },
      });
    });

    drawList.sort((a, b) => a.sortY - b.sortY);
    drawList.forEach(item => item.draw());
    drawAtmosphereAndParticles(t, dt, snapshot.state);

    // Blit crisp pixel buffer to screen
    const rect = getScreenRect();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, lastW, lastH);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, Math.round(rect.x), Math.round(rect.y), Math.round(rect.w), Math.round(rect.h));

    // Crisp Retina UI overlays (name pills + real Spanish speech bubbles)
    projected.forEach(({ n, sm }) => {
      const sx = rect.x + sm.x * rect.scale;
      const sy = rect.y + sm.y * rect.scale;
      const headY = sy - 16 * rect.scale;

      // Name pill
      ctx.font = '800 11px -apple-system, sans-serif';
      const nw = ctx.measureText(n.name).width + 12;
      ctx.fillStyle = 'rgba(2,6,23,0.82)';
      ctx.beginPath();
      ctx.roundRect(sx - nw / 2, sy + 4, nw, 17, 7);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(n.name, sx, sy + 13);

      // Speech bubble or action emoji
      if (n.speech_ticks > 0 && n.speech) {
        ctx.font = '700 11.5px -apple-system, sans-serif';
        const sw = ctx.measureText(n.speech).width + 16;
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.strokeStyle = 'rgba(15,23,42,0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(sx - sw / 2, headY - 26, sw, 22, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.fillText(n.speech, sx, headY - 14.5);
      } else if (n.bubble_ticks > 0 && n.bubble) {
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.arc(sx, headY - 14, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '13px sans-serif';
        ctx.fillText(n.bubble, sx, headY - 13);
      }
    });

    // Click ripples
    ripples = ripples.filter(r => r.a > 0.04);
    ripples.forEach(r => {
      ctx.strokeStyle = `rgba(248,113,113,${r.a})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      r.r += 2.6;
      r.a *= 0.91;
    });
  }
  requestAnimationFrame(frame);

  async function interact(npcId, sx, sy) {
    if (sx != null) ripples.push({ x: sx, y: sy, r: 8, a: 0.95 });
    try {
      const res = await fetch(`/api/npcs/${encodeURIComponent(npcId)}/interact`, { method: 'POST' });
      if (res.ok) updateHud(await res.json());
    } catch {}
  }

  canvas.addEventListener('click', e => {
    if (!snapshot) return;
    const rect = getScreenRect();
    let best = null, bestD = 42;
    snapshot.npcs.forEach(n => {
      const sm = smoothNpcs[n.npc_id] || normToBuf(n.x, n.y);
      const sx = rect.x + sm.x * rect.scale;
      const sy = rect.y + (sm.y - 8) * rect.scale;
      const d = Math.hypot(e.clientX - sx, e.clientY - sy);
      if (d < bestD) { bestD = d; best = { id: n.npc_id, x: sx, y: sy }; }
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
    const res = await fetch('/api/sim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paused: !snapshot.state.paused }) });
    if (res.ok) updateHud(await res.json());
  };
  document.getElementById('btnSpeed').onclick = async () => {
    if (!snapshot) return;
    const res = await fetch('/api/sim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ speed: snapshot.state.speed >= 2 ? 1 : 2 }) });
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
