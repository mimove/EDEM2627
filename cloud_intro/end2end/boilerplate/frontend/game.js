(() => {
  const canvas = document.getElementById('worldCanvas');
  const ctx = canvas.getContext('2d');

  // Higher-resolution 16-bit pixel-art map (32 x 19 tiles @ 16px = 512 x 304 native)
  const TILE = 16;
  const MAP_W = 32;
  const MAP_H = 19;
  const VW = MAP_W * TILE; // 512
  const VH = MAP_H * TILE; // 304

  const buf = document.createElement('canvas');
  buf.width = VW;
  buf.height = VH;
  const bctx = buf.getContext('2d');
  bctx.imageSmoothingEnabled = false;

  function loadImg(src) {
    const img = new Image();
    img.src = src;
    return img;
  }
  const IMG = {
    village: loadImg('/static/assets/tiles/village.png'),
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

  const NPC_SPRITE_KEYS = ['samuraiBlue', 'ninjaBlue', 'samuraiGreen', 'samuraiBlue'];

  // Realistic village zones with crisp wooden signposts matching backend actions
  const SIGNS = [
    { label: 'Taberna',     tx: 7.4,  ty: 5.5 },
    { label: 'Biblioteca',  tx: 12.8, ty: 5.5 },
    { label: 'Casas',       tx: 24.4, ty: 5.4 },
    { label: 'Plaza',       tx: 16.0, ty: 9.0 },
    { label: 'Huerto',      tx: 7.8,  ty: 11.7 },
    { label: 'Mercado',     tx: 16.0, ty: 11.8 },
    { label: 'Taller',      tx: 22.8, ty: 11.7 },
  ];

  // Y-sorted scenery (buildings, trees, stalls, props)
  const SCENERY = [
    // Perimeter lush forest frame
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: -0.4, ty: -0.4 },
    { img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 2.6, ty: -0.2 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 28.8, ty: -0.3 },
    { img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 26.8, ty: 0.2 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: -0.5, ty: 6.2 },
    { img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 0.5, ty: 10.6 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 29.0, ty: 6.5 },
    { img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 29.2, ty: 11.0 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: -0.3, ty: 15.6 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 28.6, ty: 15.4 },
    { img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 10.8, ty: 15.8 },
    { img: 'village', sx: 48, sy: 96, sw: 32, sh: 48, tx: 19.8, ty: 15.8 },

    // NW: Taberna (comida y café)
    { img: 'village', sx: 192, sy: 112, sw: 64, sh: 80, tx: 5.4, ty: 1.0 },
    { img: 'crate', tx: 4.5, ty: 5.8 },
    { img: 'pot', tx: 9.8, ty: 5.6 },

    // N: Biblioteca / Mirador
    { img: 'village', sx: 176, sy: 0, sw: 48, sh: 48, tx: 11.3, ty: 2.2 },
    { img: 'village', sx: 256, sy: 160, sw: 64, sh: 32, tx: 14.8, ty: 3.6 },

    // NE: Casas / Posada (descanso)
    { img: 'village', sx: 256, sy: 80, sw: 64, sh: 80, tx: 22.2, ty: 0.8 },
    { img: 'pot', tx: 21.5, ty: 5.6 },
    { img: 'pot', tx: 26.5, ty: 5.6 },

    // Center: Fuente / Plaza del pueblo
    { img: 'village', sx: 144, sy: 80, sw: 32, sh: 32, tx: 15.0, ty: 7.5 },
    { img: 'village', sx: 32, sy: 48, sw: 16, sh: 48, tx: 12.8, ty: 6.4 },
    { img: 'village', sx: 32, sy: 48, sw: 16, sh: 48, tx: 18.2, ty: 6.4 },

    // SW: Huerto & Granja props
    { img: 'crate', tx: 4.4, ty: 12.4 },
    { img: 'crate', tx: 5.5, ty: 12.5 },
    { img: 'pot', tx: 10.2, ty: 12.8 },

    // S: Mercado del pueblo
    { img: 'village', sx: 256, sy: 160, sw: 64, sh: 32, tx: 14.0, ty: 12.2 },
    { img: 'crate', tx: 13.0, ty: 13.0 },
    { img: 'crate', tx: 18.4, ty: 13.1 },
    { img: 'pot', tx: 18.8, ty: 12.2 },

    // SE: Taller & Entrenamiento
    { img: 'village', sx: 176, sy: 0, sw: 48, sh: 48, tx: 21.2, ty: 11.4 },
    { img: 'crate', tx: 20.6, ty: 14.2 },
    { img: 'crate', tx: 24.4, ty: 14.0 },

    // Bushes & grass details across the clearing
    { img: 'village', sx: 64, sy: 80, sw: 16, sh: 16, tx: 4.2, ty: 7.6 },
    { img: 'village', sx: 80, sy: 80, sw: 16, sh: 16, tx: 27.0, ty: 7.8 },
    { img: 'village', sx: 64, sy: 80, sw: 16, sh: 16, tx: 26.8, ty: 14.6 },
    { img: 'grass', tx: 10.5, ty: 9.2 },
    { img: 'grass', tx: 20.2, ty: 8.6 },
    { img: 'grass', tx: 11.8, ty: 13.8 },
    { img: 'grass', tx: 19.6, ty: 13.6 },
    { img: 'grass', tx: 16.0, ty: 14.8 },
  ];

  // Cute ambient village pig wandering near the garden & plaza
  const pig = { x: 10.4, y: 12.8, tx: 12.2, ty: 13.4, facing: 1, timer: 2.2, phase: 0 };

  // Drifting cherry blossom petals
  const petals = Array.from({ length: 28 }, () => ({
    x: Math.random() * VW,
    y: Math.random() * VH,
    vx: 6 + Math.random() * 10,
    vy: 8 + Math.random() * 10,
    frame: Math.floor(Math.random() * 6),
    a: 0.65 + Math.random() * 0.35,
  }));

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
    // Map backend normalized 0..1 coords straight onto our 32x19 village canvas
    return {
      x: Math.max(3.6, Math.min(27.8, nx * MAP_W)) * TILE,
      y: Math.max(5.2, Math.min(15.2, ny * MAP_H)) * TILE,
    };
  }

  function getScreenRect() {
    const sidePad = lastW > 900 ? 276 : 0;
    const availW = lastW - sidePad;
    const availH = lastH;
    const scale = Math.max(availW / VW, availH / VH);
    const dw = VW * scale;
    const dh = VH * scale;
    return { x: (availW - dw) * 0.5, y: (availH - dh) * 0.5, w: dw, h: dh, scale };
  }

  function drawGround(t) {
    // Meadow grass with rich organic texture
    bctx.fillStyle = '#5fa03d';
    bctx.fillRect(0, 0, VW, VH);

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const n = (x * 17 + y * 31) % 7;
        if (n === 0 || n === 4) {
          bctx.fillStyle = '#569436';
          bctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        } else if (n === 2) {
          bctx.fillStyle = '#68aa45';
          bctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        }
        // Subtle wildflower speckles
        if ((x * 11 + y * 13) % 23 === 0) {
          bctx.fillStyle = (x + y) % 2 === 0 ? '#fef08a' : '#fbcfe8';
          bctx.fillRect(x * TILE + 4, y * TILE + 5, 2, 2);
          bctx.fillStyle = '#fef9c3';
          bctx.fillRect(x * TILE + 10, y * TILE + 10, 2, 2);
        }
      }
    }

    // Connected dirt roads between all village zones
    bctx.fillStyle = '#b98b5b';
    bctx.fillRect(6 * TILE, 8.6 * TILE, 20 * TILE, 1.8 * TILE);     // main east-west road
    bctx.fillRect(14.8 * TILE, 5.2 * TILE, 2.4 * TILE, 8.8 * TILE);  // north-south spine
    bctx.fillRect(6.8 * TILE, 5.8 * TILE, 1.8 * TILE, 7.6 * TILE);   // west lane (Taberna <-> Huerto)
    bctx.fillRect(23.4 * TILE, 5.6 * TILE, 1.8 * TILE, 7.4 * TILE);  // east lane (Casas <-> Taller)

    // Central cobblestone plaza
    bctx.fillStyle = '#c89e72';
    bctx.beginPath();
    bctx.roundRect(12.2 * TILE, 6.8 * TILE, 7.6 * TILE, 5.0 * TILE, 12);
    bctx.fill();
    if (IMG.village.complete && IMG.village.naturalWidth) {
      bctx.drawImage(IMG.village, 96, 48, 48, 32, 14.5 * TILE, 9.6 * TILE, 48, 32);
    }

    // Farm / Huerto soil beds with crops (SW)
    bctx.fillStyle = '#6f4e31';
    bctx.beginPath();
    bctx.roundRect(5.8 * TILE, 12.2 * TILE, 4.1 * TILE, 2.8 * TILE, 6);
    bctx.fill();
    for (let row = 0; row < 3; row++) {
      bctx.fillStyle = '#533822';
      bctx.fillRect(6.2 * TILE, (12.6 + row * 0.8) * TILE, 3.3 * TILE, 6);
      for (let col = 0; col < 5; col++) {
        const sway = Math.round(Math.sin(t * 2 + col + row) * 0.5);
        bctx.fillStyle = row === 1 ? '#f59e0b' : '#4ade80';
        bctx.fillRect((6.4 + col * 0.65) * TILE + sway, (12.5 + row * 0.8) * TILE, 4, 4);
      }
    }

    // Small tavern outdoor dining terrace (wooden deck, NW)
    bctx.fillStyle = '#8b623c';
    bctx.fillRect(6.0 * TILE, 6.0 * TILE, 2.8 * TILE, 1.2 * TILE);
    bctx.fillStyle = '#6e4a2a';
    bctx.fillRect(6.3 * TILE, 6.2 * TILE, 10, 6);
    bctx.fillRect(7.6 * TILE, 6.2 * TILE, 10, 6);

    // Small tranquil pond (NE edge)
    bctx.fillStyle = '#2b82a8';
    bctx.beginPath();
    bctx.ellipse(27.0 * TILE, 9.8 * TILE, 1.9 * TILE, 1.2 * TILE, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.fillStyle = '#60b6d9';
    bctx.beginPath();
    bctx.ellipse(26.7 * TILE + Math.sin(t * 2) * 2, 9.6 * TILE, 0.7 * TILE, 0.35 * TILE, 0, 0, Math.PI * 2);
    bctx.fill();

    // Animated golden lanterns flanking central plaza
    if (IMG.waterAnim.complete && IMG.waterAnim.naturalWidth) {
      const f = Math.floor(t * 4) % 4;
      bctx.drawImage(IMG.waterAnim, f * 16, 0, 16, 16, 13.6 * TILE, 8.8 * TILE, 16, 16);
      bctx.drawImage(IMG.waterAnim, f * 16, 0, 16, 16, 17.4 * TILE, 8.8 * TILE, 16, 16);
    }

    // Dirt pebbles detail
    bctx.fillStyle = '#9c7148';
    for (let i = 0; i < 48; i++) {
      const px = ((i * 61) % (VW - 128)) + 64;
      const py = 8.6 * TILE + ((i * 17) % 24);
      bctx.fillRect(px, py, 2, 2);
    }

    // Autonomous unlocked village upgrades (persisted in Postgres!)
    const ups = (snapshot && snapshot.state && snapshot.state.unlocked_upgrades) || [];
    if (ups.includes('well')) {
      // Stone well on west side of plaza
      bctx.fillStyle = '#64748b';
      bctx.beginPath(); bctx.roundRect(11.0 * TILE, 8.6 * TILE, 18, 16, 5); bctx.fill();
      bctx.fillStyle = '#38bdf8';
      bctx.fillRect(11.0 * TILE + 4, 8.6 * TILE + 4, 10, 7);
      bctx.fillStyle = '#78350f';
      bctx.fillRect(11.0 * TILE + 1, 8.6 * TILE - 7, 16, 4);
    }
    if (ups.includes('bakery')) {
      // Warm stone bakery oven beside tavern
      bctx.fillStyle = '#7c2d12';
      bctx.beginPath(); bctx.roundRect(9.5 * TILE, 6.1 * TILE, 20, 16, 5); bctx.fill();
      bctx.fillStyle = '#fb923c';
      bctx.fillRect(9.5 * TILE + 6, 6.1 * TILE + 8, 8, 6);
      bctx.fillStyle = '#d6d3d1';
      bctx.fillRect(9.5 * TILE + 13, 6.1 * TILE - 6, 4, 8);
    }
    if (ups.includes('library')) {
      // Cozy outdoor reading pavilion near library
      bctx.fillStyle = '#8b5e34';
      bctx.fillRect(13.8 * TILE, 5.2 * TILE, 28, 10);
      bctx.fillStyle = '#fef3c7';
      bctx.fillRect(14.1 * TILE, 5.4 * TILE, 6, 5);
      bctx.fillRect(14.9 * TILE, 5.4 * TILE, 6, 5);
    }
    if (ups.includes('festival')) {
      // Glowing garland lanterns across the central plaza
      const colors = ['#facc15', '#fb7185', '#38bdf8', '#4ade80'];
      for (let i = 0; i < 6; i++) {
        const lx = (12.8 + i * 1.2) * TILE;
        const ly = 7.4 * TILE + Math.round(Math.sin(t * 2 + i) * 1);
        bctx.fillStyle = colors[i % colors.length];
        bctx.fillRect(Math.round(lx), Math.round(ly), 4, 5);
      }
    }
  }

  function updatePig(dt) {
    pig.timer -= dt;
    const dx = pig.tx - pig.x;
    const dy = pig.ty - pig.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.08) {
      pig.x += (dx / d) * dt * 1.1;
      pig.y += (dy / d) * dt * 1.1;
      pig.facing = dx >= 0 ? -1 : 1;
      pig.phase += dt * 7;
    } else if (pig.timer <= 0) {
      pig.tx = 7.5 + Math.random() * 14;
      pig.ty = 8.8 + Math.random() * 5.2;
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
      if (Math.abs(vx) > Math.abs(vy)) sm.dir = vx < 0 ? 2 : 3;
      else sm.dir = vy < 0 ? 1 : 0;
    }
    if (sm.moving) sm.phase += dt * 8.5;
    smoothNpcs[npc.npc_id] = sm;

    const spr = IMG[NPC_SPRITE_KEYS[idx % NPC_SPRITE_KEYS.length]];
    const attacking = npc.current_action === 'attack' || npc.hit_flash > 0;
    const row = attacking ? 4 : (sm.moving ? (Math.floor(sm.phase) % 4) : 0);

    if (IMG.shadow.complete && IMG.shadow.naturalWidth) {
      bctx.drawImage(IMG.shadow, Math.round(sm.x - 6), Math.round(sm.y - 2), 12, 6);
    }
    if (spr.complete && spr.naturalWidth) {
      bctx.save();
      if (npc.hit_flash > 0 && Math.floor(t * 16) % 2 === 0) {
        bctx.filter = 'brightness(1.8) saturate(2) hue-rotate(-30deg)';
      } else if (idx === 3) {
        bctx.filter = 'hue-rotate(155deg) saturate(1.15)';
      }
      bctx.drawImage(spr, sm.dir * 16, row * 16, 16, 16, Math.round(sm.x - 8), Math.round(sm.y - 14), 16, 16);
      bctx.restore();
    }
    return sm;
  }

  function drawAtmosphere(t, dt, state) {
    if (state.phase !== 'ruins' && IMG.petal.complete && IMG.petal.naturalWidth) {
      petals.forEach(pt => {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt + Math.sin(t * 2 + pt.x * 0.08) * 3 * dt;
        if (pt.x > VW + 10) pt.x = -8;
        if (pt.y > VH + 10) pt.y = -8;
        const f = Math.floor(t * 4 + pt.frame) % 6;
        bctx.globalAlpha = pt.a * 0.8;
        bctx.drawImage(IMG.petal, f * 12, 0, 12, 7, Math.round(pt.x), Math.round(pt.y), 9, 5);
      });
      bctx.globalAlpha = 1;
    }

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

    const lm = getLightingMode();
    if (state.phase === 'conflict') {
      bctx.fillStyle = `rgba(185, 28, 28, ${0.18 + 0.1 * Math.sin(t * 8)})`;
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
    drawAtmosphere(t, dt, snapshot.state);

    // Blit crisp pixel-art buffer to full viewport
    const rect = getScreenRect();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, lastW, lastH);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, Math.round(rect.x), Math.round(rect.y), Math.round(rect.w), Math.round(rect.h));

    // Crisp Retina zone labels (subtle wooden badges)
    ctx.font = '700 10.5px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    SIGNS.forEach(s => {
      const sx = rect.x + s.tx * TILE * rect.scale;
      const sy = rect.y + s.ty * TILE * rect.scale;
      const sw = ctx.measureText(s.label).width + 12;
      ctx.fillStyle = 'rgba(28, 19, 12, 0.72)';
      ctx.strokeStyle = 'rgba(217, 169, 115, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx - sw / 2, sy - 8, sw, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(s.label, sx, sy + 0.5);
    });

    // Crisp Retina villager names & Spanish speech bubbles
    projected.forEach(({ n, sm }) => {
      const sx = rect.x + sm.x * rect.scale;
      const sy = rect.y + sm.y * rect.scale;
      const headY = sy - 16 * rect.scale;

      ctx.font = '800 11px -apple-system, sans-serif';
      const nw = ctx.measureText(n.name).width + 12;
      ctx.fillStyle = 'rgba(2,6,23,0.82)';
      ctx.beginPath();
      ctx.roundRect(sx - nw / 2, sy + 4, nw, 17, 7);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(n.name, sx, sy + 13);

      if (n.speech_ticks > 0 && n.speech) {
        ctx.font = '700 11.5px -apple-system, sans-serif';
        const sw = ctx.measureText(n.speech).width + 16;
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.strokeStyle = 'rgba(15,23,42,0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(sx - sw / 2, headY - 24, sw, 22, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.fillText(n.speech, sx, headY - 12.5);
      } else if (n.bubble_ticks > 0 && n.bubble) {
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.arc(sx, headY - 12, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '13px sans-serif';
        ctx.fillText(n.bubble, sx, headY - 11);
      }
    });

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

    const prosp = Math.round(data.state.prosperity || 0);
    const nextUp = data.state.next_upgrade;
    const pGoal = nextUp ? nextUp.prosperity : 105;
    document.getElementById('prospVal').textContent = nextUp ? `${prosp}/${pGoal}` : `${prosp} ★`;
    document.getElementById('prospLabel').textContent = nextUp ? `Próximo: ${nextUp.name}` : 'Aldea completa';
    document.getElementById('prospFill').style.width = Math.min(100, Math.round((prosp / pGoal) * 100)) + '%';

    document.getElementById('btnPause').textContent = data.state.paused ? '▶' : '⏸';
    document.getElementById('btnSpeed').textContent = data.state.speed + '×';

    document.getElementById('npcList').innerHTML = data.npcs.map(n => `
      <div class="npc-row" data-npc="${n.npc_id}">
        <div class="npc-row-top">
          <span class="npc-name"><i class="npc-dot" style="background:${n.color}"></i>${n.name} <small style="color:#94a3b8;font-weight:700">Niv.${n.level || 1}</small></span>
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
