(() => {
  const canvas = document.getElementById('worldCanvas');
  const ctx = canvas.getContext('2d');

  // Higher-resolution 16-bit pixel-art map (32 x 19 tiles @ 16px = 512 x 304)
  const TILE = 16;
  const MAP_W = 32;
  const MAP_H = 19;
  const VW = MAP_W * TILE;
  const VH = MAP_H * TILE;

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

  // Clean FULL tree clusters only (no sliced half-trees!)
  const BASE_SCENERY = [
    // Lush forest (logging area - far NW)
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 0.4, ty: 1.5 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 2.8, ty: 2.0 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 0.2, ty: 6.4 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 0.4, ty: 11.4 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 2.8, ty: 14.2 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 27.8, ty: 13.8 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 28.0, ty: 9.2 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 10.6, ty: 14.8 },
    { img: 'village', sx: 0, sy: 96, sw: 48, sh: 48, tx: 18.6, ty: 14.8 },

    // Starting main house (house1)
    { img: 'village', sx: 192, sy: 112, sw: 64, sh: 80, tx: 6.9, ty: 1.4 },
    { img: 'pot', tx: 11.0, ty: 5.6 },
    { img: 'crate', tx: 6.0, ty: 5.6 },

    // Stone Quarry pillars & rocks (far NE)
    { img: 'village', sx: 32, sy: 48, sw: 16, sh: 48, tx: 26.8, ty: 3.3 },
    { img: 'village', sx: 32, sy: 48, sw: 16, sh: 48, tx: 28.2, ty: 4.0 },
    { img: 'crate', tx: 26.2, ty: 6.2 },

    // Bushes & grass tufts
    { img: 'village', sx: 64, sy: 80, sw: 16, sh: 16, tx: 4.4, ty: 7.4 },
    { img: 'village', sx: 80, sy: 80, sw: 16, sh: 16, tx: 25.8, ty: 7.8 },
    { img: 'village', sx: 64, sy: 80, sw: 16, sh: 16, tx: 14.2, ty: 5.4 },
    { img: 'village', sx: 80, sy: 80, sw: 16, sh: 16, tx: 17.6, ty: 5.5 },
    { img: 'grass', tx: 11.4, ty: 7.6 },
    { img: 'grass', tx: 19.8, ty: 7.8 },
    { img: 'grass', tx: 13.0, ty: 12.8 },
    { img: 'grass', tx: 18.8, ty: 12.6 },
  ];

  // Dynamic Age of Empires buildings unlocked as villagers gather wood & stone!
  const UPGRADE_SCENERY = {
    farm: [
      { img: 'crate', tx: 6.4, ty: 12.0 },
      { img: 'pot', tx: 11.2, ty: 12.6 },
    ],
    well: [
      { img: 'village', sx: 144, sy: 80, sw: 32, sh: 32, tx: 12.1, ty: 7.4 },
    ],
    market: [
      { img: 'village', sx: 256, sy: 160, sw: 64, sh: 32, tx: 14.0, ty: 11.6 },
      { img: 'crate', tx: 13.0, ty: 12.4 },
      { img: 'crate', tx: 18.2, ty: 12.5 },
    ],
    house2: [
      { img: 'village', sx: 256, sy: 80, sw: 64, sh: 80, tx: 20.8, ty: 1.2 },
      { img: 'pot', tx: 20.1, ty: 5.8 },
    ],
    workshop: [
      { img: 'village', sx: 176, sy: 0, sw: 48, sh: 48, tx: 21.5, ty: 11.2 },
      { img: 'crate', tx: 20.6, ty: 13.8 },
      { img: 'crate', tx: 24.6, ty: 13.6 },
    ],
  };

  // Ambient village pig wandering near center road
  const pig = { x: 14.5, y: 10.6, tx: 16.5, ty: 10.8, facing: 1, timer: 2.2, phase: 0 };

  const petals = Array.from({ length: 24 }, () => ({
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
    return { x: nx * VW, y: ny * VH };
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

  function drawGround(t, built) {
    // Softer cohesive meadow grass (less harsh checkerboard!)
    bctx.fillStyle = '#5c9a3f';
    bctx.fillRect(0, 0, VW, VH);

    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const n = (x * 17 + y * 31) % 9;
        if (n === 0 || n === 5) {
          bctx.fillStyle = '#56923a';
          bctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        } else if (n === 2) {
          bctx.fillStyle = '#63a244';
          bctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        }
        if ((x * 11 + y * 13) % 21 === 0) {
          bctx.fillStyle = (x + y) % 2 === 0 ? '#fef08a' : '#fbcfe8';
          bctx.fillRect(x * TILE + 5, y * TILE + 6, 2, 2);
        }
      }
    }

    // Subtle dark-grass road border then warm dirt road
    bctx.fillStyle = '#8b6a46';
    bctx.fillRect(8.1 * TILE, 8.7 * TILE, 15.8 * TILE, 1.6 * TILE);
    bctx.fillRect(8.1 * TILE, 5.7 * TILE, 1.6 * TILE, 4.0 * TILE);
    bctx.fillRect(4.7 * TILE, 5.7 * TILE, 4.4 * TILE, 1.4 * TILE);
    bctx.fillRect(22.3 * TILE, 5.7 * TILE, 1.6 * TILE, 4.0 * TILE);
    bctx.fillRect(23.1 * TILE, 5.7 * TILE, 4.2 * TILE, 1.4 * TILE);

    bctx.fillStyle = '#c49868';
    bctx.fillRect(8.2 * TILE, 8.8 * TILE, 15.6 * TILE, 1.4 * TILE);
    bctx.fillRect(8.2 * TILE, 5.8 * TILE, 1.4 * TILE, 3.8 * TILE);
    bctx.fillRect(4.8 * TILE, 5.8 * TILE, 4.2 * TILE, 1.2 * TILE);
    bctx.fillRect(22.4 * TILE, 5.8 * TILE, 1.4 * TILE, 3.8 * TILE);
    bctx.fillRect(23.2 * TILE, 5.8 * TILE, 4.0 * TILE, 1.2 * TILE);

    // Central plaza
    bctx.fillStyle = '#cfa676';
    bctx.beginPath();
    bctx.roundRect(14.0 * TILE, 8.2 * TILE, 4.0 * TILE, 2.6 * TILE, 8);
    bctx.fill();

    // Cozy shimmering pond (east edge)
    bctx.fillStyle = '#25799e';
    bctx.beginPath();
    bctx.ellipse(26.6 * TILE, 10.6 * TILE, 1.9 * TILE, 1.15 * TILE, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.fillStyle = '#6ec6e6';
    bctx.beginPath();
    bctx.ellipse(26.3 * TILE + Math.sin(t * 2.2) * 2, 10.4 * TILE, 0.7 * TILE, 0.3 * TILE, 0, 0, Math.PI * 2);
    bctx.fill();

    // Dynamic road spurs + foundations as buildings unlock!
    if (built.includes('farm')) {
      bctx.fillStyle = '#b98b5b';
      bctx.fillRect(8.2 * TILE, 9.6 * TILE, 1.4 * TILE, 3.8 * TILE);
      // Cultivated soil & swaying crops
      bctx.fillStyle = '#6f4e31';
      bctx.beginPath();
      bctx.roundRect(7.0 * TILE, 12.2 * TILE, 4.0 * TILE, 2.7 * TILE, 6);
      bctx.fill();
      for (let row = 0; row < 3; row++) {
        bctx.fillStyle = '#533822';
        bctx.fillRect(7.4 * TILE, (12.6 + row * 0.78) * TILE, 3.2 * TILE, 6);
        for (let col = 0; col < 5; col++) {
          const sway = Math.round(Math.sin(t * 2 + col + row) * 0.5);
          bctx.fillStyle = row === 1 ? '#f59e0b' : '#4ade80';
          bctx.fillRect((7.6 + col * 0.62) * TILE + sway, (12.5 + row * 0.78) * TILE, 4, 4);
        }
      }
    } else {
      // Unbuilt farm plot outline (dashed)
      bctx.strokeStyle = 'rgba(255,255,255,0.28)';
      bctx.setLineDash([4, 4]);
      bctx.strokeRect(7.2 * TILE, 12.4 * TILE, 3.6 * TILE, 2.2 * TILE);
      bctx.setLineDash([]);
    }

    if (built.includes('market')) {
      bctx.fillStyle = '#b98b5b';
      bctx.fillRect(15.3 * TILE, 10.4 * TILE, 1.4 * TILE, 3.2 * TILE);
      if (IMG.village.complete && IMG.village.naturalWidth) {
        bctx.drawImage(IMG.village, 96, 48, 48, 32, 14.5 * TILE, 10.4 * TILE, 48, 32);
      }
    }

    if (built.includes('workshop')) {
      bctx.fillStyle = '#b98b5b';
      bctx.fillRect(22.4 * TILE, 9.6 * TILE, 1.4 * TILE, 3.6 * TILE);
      // Glowing plaza lanterns unlocked with final upgrade!
      if (IMG.waterAnim.complete && IMG.waterAnim.naturalWidth) {
        const f = Math.floor(t * 4) % 4;
        bctx.drawImage(IMG.waterAnim, f * 16, 0, 16, 16, 13.8 * TILE, 8.6 * TILE, 16, 16);
        bctx.drawImage(IMG.waterAnim, f * 16, 0, 16, 16, 17.4 * TILE, 8.6 * TILE, 16, 16);
      }
    }

    // Small quarry stone patch (NE)
    bctx.fillStyle = '#78716c';
    bctx.beginPath();
    bctx.ellipse(27.0 * TILE, 6.2 * TILE, 1.9 * TILE, 1.1 * TILE, 0, 0, Math.PI * 2);
    bctx.fill();
    bctx.fillStyle = '#a8a29e';
    bctx.fillRect(26.2 * TILE, 5.8 * TILE, 6, 5);
    bctx.fillRect(27.4 * TILE, 6.3 * TILE, 8, 6);
  }

  function updatePig(dt) {
    pig.timer -= dt;
    const dx = pig.tx - pig.x;
    const dy = pig.ty - pig.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.08) {
      pig.x += (dx / d) * dt * 0.9;
      pig.y += (dy / d) * dt * 0.9;
      pig.facing = dx >= 0 ? -1 : 1;
      pig.phase += dt * 7;
    } else if (pig.timer <= 0) {
      pig.tx = 11.5 + Math.random() * 8.5;
      pig.ty = 9.2 + Math.random() * 1.4;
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
    if (IMG.petal.complete && IMG.petal.naturalWidth) {
      petals.forEach(pt => {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt + Math.sin(t * 2 + pt.x * 0.08) * 3 * dt;
        if (pt.x > VW + 10) pt.x = -8;
        if (pt.y > VH + 10) pt.y = -8;
        const f = Math.floor(t * 4 + pt.frame) % 6;
        bctx.globalAlpha = pt.a * 0.65;
        bctx.drawImage(IMG.petal, f * 12, 0, 12, 7, Math.round(pt.x), Math.round(pt.y), 9, 5);
      });
      bctx.globalAlpha = 1;
    }

    // Real simulated day/night cycle driven by backend hour (0..24)!
    const h = state.hour != null ? state.hour : 12;
    let tint = null;
    if (h >= 19.5 && h < 21.5) {
      const k = (h - 19.5) / 2.0;
      tint = `rgba(180, 83, 9, ${0.14 + k * 0.14})`;
    } else if (h >= 21.5 || h < 5.0) {
      tint = 'rgba(15, 23, 42, 0.50)';
    } else if (h >= 5.0 && h < 7.0) {
      const k = 1 - (h - 5.0) / 2.0;
      tint = `rgba(217, 119, 6, ${0.18 * k})`;
    }
    if (tint) {
      bctx.fillStyle = tint;
      bctx.fillRect(0, 0, VW, VH);
    }

    // Warm window/lantern glows at night
    if (h >= 20.0 || h < 6.0) {
      const glowAt = (gx, gy, r) => {
        const g = bctx.createRadialGradient(gx, gy, 2, gx, gy, r);
        g.addColorStop(0, 'rgba(253, 224, 71, 0.42)');
        g.addColorStop(1, 'rgba(253, 224, 71, 0)');
        bctx.fillStyle = g;
        bctx.beginPath(); bctx.arc(gx, gy, r, 0, Math.PI * 2); bctx.fill();
      };
      glowAt(8.9 * TILE, 5.4 * TILE, 34);
      glowAt(15.6 * TILE, 9.2 * TILE, 30);
      if ((state.unlocked_buildings || []).includes('house2')) glowAt(22.8 * TILE, 5.2 * TILE, 34);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.06, Math.max(0.008, (now - lastMs) * 0.001));
    lastMs = now;
    const t = now * 0.001;
    if (!snapshot) return;

    const built = snapshot.state.unlocked_buildings || [];
    updatePig(dt);
    drawGround(t, built);

    // Combine base scenery + only unlocked buildings!
    const allScenery = [...BASE_SCENERY];
    built.forEach(id => {
      if (UPGRADE_SCENERY[id]) allScenery.push(...UPGRADE_SCENERY[id]);
    });

    const drawList = [];
    allScenery.forEach(sc => {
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

    const rect = getScreenRect();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, lastW, lastH);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, Math.round(rect.x), Math.round(rect.y), Math.round(rect.w), Math.round(rect.h));

    // Crisp dynamic zone signs
    const signs = [
      { label: 'Bosque 🪵', tx: 4.0, ty: 4.9 },
      { label: 'Casa',      tx: 8.9, ty: 5.5 },
      { label: 'Cantera 🪨',tx: 27.0, ty: 5.0 },
      { label: 'Plaza',     tx: 16.0, ty: 8.6 },
    ];
    if (built.includes('farm')) signs.push({ label: 'Huerto', tx: 9.0, ty: 11.7 });
    if (built.includes('market')) signs.push({ label: 'Mercado', tx: 16.0, ty: 11.3 });
    if (built.includes('house2')) signs.push({ label: 'Casa 2', tx: 22.8, ty: 5.4 });
    if (built.includes('workshop')) signs.push({ label: 'Taller', tx: 23.0, ty: 11.0 });

    ctx.font = '700 10.5px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    signs.forEach(s => {
      const sx = rect.x + s.tx * TILE * rect.scale;
      const sy = rect.y + s.ty * TILE * rect.scale;
      const sw = ctx.measureText(s.label).width + 12;
      ctx.fillStyle = 'rgba(28, 19, 12, 0.74)';
      ctx.strokeStyle = 'rgba(217, 169, 115, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx - sw / 2, sy - 8, sw, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(s.label, sx, sy + 0.5);
    });

    // Crisp names & speech bubbles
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

      // Always show clear action icon badge when doing a task or tired/hungry!
      const actEmoji = n.current_action === 'eat' ? '🍞'
        : n.current_action === 'sleep' ? '💤'
        : n.current_action === 'chop' ? '🪓'
        : n.current_action === 'mine' ? '⛏️'
        : n.current_action === 'farm' ? '🌾'
        : n.current_action === 'build' ? '🏗️'
        : (n.slow ? '😩' : '');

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
      } else if ((n.bubble_ticks > 0 && n.bubble) || actEmoji) {
        const icon = (n.bubble_ticks > 0 && n.bubble) ? n.bubble : actEmoji;
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
        ctx.beginPath();
        ctx.arc(sx, headY - 12, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '13px sans-serif';
        ctx.fillText(icon, sx, headY - 11);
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
    const h = data.state.hour != null ? data.state.hour : 12;
    const skyIcon = (h >= 21 || h < 6) ? '🌙' : (h >= 19 ? '🌇' : '☀');
    document.getElementById('dayBadge').textContent = `Día ${data.state.day_count} · ${data.state.clock || '09:00'} ${skyIcon}`;
    document.getElementById('dbBadge').textContent = data.state.db_mode;

    const res = data.state.resources || { wood: 0, stone: 0, food: 0 };
    document.getElementById('resWood').textContent = res.wood;
    document.getElementById('resStone').textContent = res.stone;
    document.getElementById('resFood').textContent = res.food;

    const nb = data.state.next_building;
    document.getElementById('nextBuildPill').textContent = nb
      ? `🏗️ ${nb.name} (${nb.wood}🪵 ${nb.stone}🪨)`
      : '★ Aldea completa';

    document.getElementById('btnPause').textContent = data.state.paused ? '▶' : '⏸';
    document.getElementById('btnSpeed').textContent = data.state.speed + '×';

    document.getElementById('npcList').innerHTML = data.npcs.map(n => `
      <div class="npc-row" data-npc="${n.npc_id}">
        <div class="npc-row-top">
          <span class="npc-name"><i class="npc-dot" style="background:${n.color}"></i>${n.name} <small style="color:#94a3b8;font-weight:700">Niv.${n.level || 1}</small></span>
          <span class="npc-cr">${n.credits} 🪙</span>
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

  document.getElementById('btnPause').onclick = async () => {
    if (!snapshot) return;
    const res = await fetch('/api/sim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paused: !snapshot.state.paused }) });
    if (res.ok) updateHud(await res.json());
  };
  document.getElementById('btnSpeed').onclick = async () => {
    if (!snapshot) return;
    const steps = [1, 2, 4, 8];
    const idx = steps.indexOf(Number(snapshot.state.speed));
    const next = steps[(idx + 1) % steps.length];
    const res = await fetch('/api/sim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ speed: next }) });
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
