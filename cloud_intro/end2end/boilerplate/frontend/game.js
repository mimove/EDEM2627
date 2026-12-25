(() => {
  const mount = document.getElementById('sceneMount');
  const labelLayer = document.getElementById('labelLayer');

  // ==================== THREE.JS SCENE ====================
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040914);
  scene.fog = new THREE.FogExp2(0x040914, 0.011);

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 220);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  mount.appendChild(renderer.domElement);

  // Orbit state (lightweight, offline, zero extra CDN plugins)
  let camYaw = 0.0;
  let camPitch = 0.86;
  let camDist = 28.5;
  let dragging = false;
  let dragMoved = false;
  let lastX = 0, lastY = 0;

  function updateCamera() {
    const targetX = window.innerWidth > 900 ? 2.4 : 0;
    const x = targetX + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
    const y = Math.sin(camPitch) * camDist;
    const z = Math.cos(camYaw) * Math.cos(camPitch) * camDist;
    camera.position.set(x, y, z);
    camera.lookAt(targetX, 0.5, 0);
  }
  updateCamera();

  mount.addEventListener('pointerdown', e => {
    dragging = true;
    dragMoved = false;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 3) dragMoved = true;
    camYaw -= dx * 0.0065;
    camPitch = Math.max(0.42, Math.min(1.28, camPitch + dy * 0.006));
    lastX = e.clientX;
    lastY = e.clientY;
    updateCamera();
  });
  window.addEventListener('pointerup', () => { dragging = false; });
  mount.addEventListener('wheel', e => {
    e.preventDefault();
    camDist = Math.max(15, Math.min(46, camDist + e.deltaY * 0.02));
    updateCamera();
  }, { passive: false });

  document.getElementById('btnCam').onclick = () => {
    camYaw = 0.0; camPitch = 0.86; camDist = 28.5;
    updateCamera();
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    updateCamera();
  });

  // ==================== LIGHTS ====================
  const hemiLight = new THREE.HemisphereLight(0x9bd2ff, 0x1e1b2e, 0.72);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xeef6ff, 1.35);
  keyLight.position.set(16, 26, 14);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 70;
  keyLight.shadow.camera.left = -20;
  keyLight.shadow.camera.right = 20;
  keyLight.shadow.camera.top = 18;
  keyLight.shadow.camera.bottom = -18;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x6366f1, 0.55);
  rimLight.position.set(-18, 12, -16);
  scene.add(rimLight);

  const coreLight = new THREE.PointLight(0x38bdf8, 4.2, 16, 1.4);
  coreLight.position.set(0, 2.8, 0);
  scene.add(coreLight);

  const cantinaLight = new THREE.PointLight(0xfbbf24, 3.0, 12, 1.4);
  cantinaLight.position.set(-6.5, 3.2, -3.8);
  scene.add(cantinaLight);

  const marketLight = new THREE.PointLight(0xf59e0b, 2.6, 11, 1.4);
  marketLight.position.set(-6.5, 3.0, 4.0);
  scene.add(marketLight);

  const alertLight = new THREE.PointLight(0xef4444, 0, 26, 1.2);
  alertLight.position.set(0, 5.5, 0);
  scene.add(alertLight);

  // ==================== WORLD HELPERS ====================
  let worldBuilt = false;
  let worldTheme = 'spaceship';
  let animObjects = { rings: [], thrusters: [], pods: [], embers: null, planet: null };
  let npcMeshes = {};
  let labelEls = {};
  let snapshot = null;
  let lightModes = ['auto', 'day', 'sunset', 'night'];
  let lightIdx = 0;

  function normToWorld(nx, ny) {
    // Map backend normalized 0.18..0.80 x, 0.20..0.78 y -> 3D floor (-10..10 x, -6..6 z)
    return {
      x: ((nx - 0.5) / 0.62) * 19.0,
      z: ((ny - 0.5) / 0.58) * 11.4,
    };
  }

  function makeBox(w, h, d, color, opts = {}) {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.55,
      metalness: opts.metalness ?? 0.25,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 0,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
    });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.castShadow = opts.castShadow ?? true;
    m.receiveShadow = opts.receiveShadow ?? true;
    return m;
  }

  function buildBackdrop(isSpace) {
    // Starfield
    const count = 900;
    const pos = new Float32Array(count * 3);
    const cols = new Float32Array(count * 3);
    const palette = [new THREE.Color(0xe0f2fe), new THREE.Color(0xfef3c7), new THREE.Color(0xc4b5fd), new THREE.Color(0x7dd3fc)];
    for (let i = 0; i < count; i++) {
      const r = 42 + Math.random() * 68;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph);
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      const c = palette[i % palette.length];
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.36, vertexColors: true, transparent: true, opacity: isSpace ? 0.92 : 0.45 })));

    if (isSpace) {
      // Distant ringed planet
      const pg = new THREE.Group();
      pg.position.set(-22, 7.5, -24);
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(5.2, 32, 32),
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65, metalness: 0.1, emissive: 0x0c4a6e, emissiveIntensity: 0.45 })
      );
      pg.add(planet);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(6.6, 9.6, 48),
        new THREE.MeshBasicMaterial({ color: 0xbae6fd, side: THREE.DoubleSide, transparent: true, opacity: 0.36 })
      );
      ring.rotation.x = Math.PI * 0.42;
      ring.rotation.y = 0.28;
      pg.add(ring);
      scene.add(pg);
      animObjects.planet = pg;
    }

    // Conflict/ruins floating embers pool
    const ec = 140;
    const epos = new Float32Array(ec * 3);
    for (let i = 0; i < ec; i++) {
      epos[i * 3] = (Math.random() - 0.5) * 24;
      epos[i * 3 + 1] = Math.random() * 8;
      epos[i * 3 + 2] = (Math.random() - 0.5) * 14;
    }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(epos, 3));
    const embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xf97316, size: 0.22, transparent: true, opacity: 0.0 }));
    scene.add(embers);
    animObjects.embers = embers;
  }

  function buildWorld(world) {
    if (worldBuilt) return;
    worldBuilt = true;
    worldTheme = world.theme;
    const isSpace = world.theme === 'spaceship';
    buildBackdrop(isSpace);

    // ==================== MAIN DECK HULL ====================
    const hullColor = isSpace ? 0x162235 : 0x2d423e;
    const trimColor = isSpace ? 0x38bdf8 : 0x2dd4bf;

    const slab = makeBox(23.2, 1.3, 14.4, hullColor, { roughness: 0.42, metalness: 0.55 });
    slab.position.set(0, -0.66, 0);
    scene.add(slab);

    // Glowing perimeter rail
    const stripGeo = new THREE.BoxGeometry(23.45, 0.14, 14.65);
    const strip = new THREE.Mesh(stripGeo, new THREE.MeshStandardMaterial({ color: trimColor, emissive: trimColor, emissiveIntensity: 0.9, roughness: 0.2 }));
    strip.position.set(0, -0.35, 0);
    scene.add(strip);

    // Spaceship nose cone + side nacelles + pulsing thrusters
    if (isSpace) {
      const nose = makeBox(3.4, 1.15, 7.6, 0x1d2e47, { roughness: 0.35, metalness: 0.65 });
      nose.position.set(12.2, -0.58, 0);
      scene.add(nose);

      // Cockpit panoramic glass dome
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(2.35, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32, metalness: 0.85, roughness: 0.08, emissive: 0x0284c7, emissiveIntensity: 0.35 })
      );
      dome.position.set(11.6, 0.05, 0);
      scene.add(dome);

      // Side wings
      [-8.0, 8.0].forEach(wz => {
        const wing = makeBox(11.0, 0.45, 2.2, 0x1e293b, { metalness: 0.7, roughness: 0.3 });
        wing.position.set(-1.5, -0.55, wz);
        scene.add(wing);
      });

      // Rear twin ion thrusters
      [-3.8, 3.8].forEach(tz => {
        const pod = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.35, 2.2, 20),
          new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.28 })
        );
        pod.rotation.z = Math.PI / 2;
        pod.position.set(-12.3, -0.45, tz);
        scene.add(pod);

        const glow = new THREE.Mesh(
          new THREE.CylinderGeometry(0.82, 0.15, 3.2, 16),
          new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.65 })
        );
        glow.rotation.z = Math.PI / 2;
        glow.position.set(-14.6, -0.45, tz);
        scene.add(glow);
        animObjects.thrusters.push(glow);
      });
    }

    // Back cutaway walls with panoramic windows
    const wallBack = makeBox(23.2, 3.0, 0.35, isSpace ? 0x1e2e47 : 0x3b4d49, { roughness: 0.5, metalness: 0.45 });
    wallBack.position.set(0, 1.5, -7.05);
    scene.add(wallBack);

    [-7.0, 0.0, 7.0].forEach(wx => {
      const win = makeBox(4.2, 1.5, 0.42, 0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.55, transparent: true, opacity: 0.35, castShadow: false });
      win.position.set(wx, 1.75, -7.05);
      scene.add(win);
    });

    // Subtle glowing floor corridor guide strips
    const crossA = makeBox(21.8, 0.04, 0.18, trimColor, { emissive: trimColor, emissiveIntensity: 0.55, castShadow: false });
    crossA.position.set(0, 0.01, 0);
    scene.add(crossA);
    const crossB = makeBox(0.18, 0.04, 13.0, trimColor, { emissive: trimColor, emissiveIntensity: 0.55, castShadow: false });
    crossB.position.set(0, 0.01, 0);
    scene.add(crossB);

    // ==================== ROOM 1: CANTINA (Top-Left) ====================
    const rCantina = makeBox(7.2, 0.06, 5.2, 0x3d2f24, { roughness: 0.75 });
    rCantina.position.set(-6.8, 0.02, -3.7);
    scene.add(rCantina);
    // Dining table + chairs + counter + coffee maker
    const table = makeBox(2.9, 0.75, 1.4, 0x854d2b, { roughness: 0.6 });
    table.position.set(-6.8, 0.38, -3.1);
    scene.add(table);
    [[-7.8, -4.1], [-5.8, -4.1], [-7.8, -2.1], [-5.8, -2.1]].forEach(([cx, cz]) => {
      const ch = makeBox(0.58, 0.5, 0.58, 0x475569);
      ch.position.set(cx, 0.25, cz); scene.add(ch);
    });
    const counter = makeBox(4.2, 0.95, 0.9, 0x57453a);
    counter.position.set(-6.8, 0.48, -5.5); scene.add(counter);
    const coffee = makeBox(0.65, 0.6, 0.5, 0xe2e8f0, { metalness: 0.7, roughness: 0.2 });
    coffee.position.set(-8.2, 1.25, -5.5); scene.add(coffee);

    // ==================== ROOM 2: CRYO / CÁPSULAS (Top-Right) ====================
    const rCryo = makeBox(7.2, 0.06, 5.2, 0x1a2847, { roughness: 0.5 });
    rCryo.position.set(6.8, 0.02, -3.7);
    scene.add(rCryo);
    [4.6, 6.8, 9.0].forEach(px => {
      const base = makeBox(1.55, 0.48, 2.8, 0x334155, { metalness: 0.6, roughness: 0.3 });
      base.position.set(px, 0.24, -4.2); scene.add(base);
      const pillow = makeBox(1.05, 0.22, 0.62, 0xe2e8f0, { roughness: 0.85 });
      pillow.position.set(px, 0.55, -5.1); scene.add(pillow);
      const glass = makeBox(1.42, 0.72, 2.4, 0x38bdf8, { transparent: true, opacity: 0.34, emissive: 0x0284c7, emissiveIntensity: 0.5, roughness: 0.1, castShadow: false });
      glass.position.set(px, 0.82, -4.2); scene.add(glass);
      animObjects.pods.push(glass);
    });

    // ==================== ROOM 3: INVERNADERO (Mid-Left) ====================
    const rGreen = makeBox(3.4, 0.08, 3.0, 0x133326, { roughness: 0.85 });
    rGreen.position.set(-8.9, 0.03, 0.0); scene.add(rGreen);
    [-0.75, 0.75].forEach(dz => {
      const bed = makeBox(2.4, 0.45, 0.85, 0x452b1a);
      bed.position.set(-8.9, 0.23, dz); scene.add(bed);
      [-0.7, 0.0, 0.7].forEach(dx => {
        const bush = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.42, 0),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65, emissive: 0x14532d, emissiveIntensity: 0.35 })
        );
        bush.position.set(-8.9 + dx, 0.72, dz);
        bush.castShadow = true;
        scene.add(bush);
      });
    });

    // ==================== ROOM 4: CENTRAL WARP CORE (Center) ====================
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.45, 0.38, 32), new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.25 }));
    ped.position.set(0, 0.19, 0); ped.receiveShadow = true; scene.add(ped);

    const coreCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.78, 4.1, 24),
      new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x06b6d4, emissiveIntensity: 1.5, transparent: true, opacity: 0.88 })
    );
    coreCol.position.set(0, 2.15, 0);
    scene.add(coreCol);

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.11, 16, 48), new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 1.1, metalness: 0.8 }));
    ringA.position.set(0, 2.1, 0);
    scene.add(ringA);
    const ringB = ringA.clone();
    ringB.scale.set(0.84, 0.84, 0.84);
    scene.add(ringB);
    animObjects.rings.push(ringA, ringB);

    // Command consoles flanking core
    [-2.4, 2.4].forEach(cx => {
      const desk = makeBox(1.5, 0.85, 0.7, 0x334155, { metalness: 0.6 });
      desk.position.set(cx, 0.42, -1.9); scene.add(desk);
      const scr = makeBox(1.2, 0.55, 0.08, 0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.9, castShadow: false });
      scr.position.set(cx, 1.15, -2.1); scene.add(scr);
    });

    // ==================== ROOM 5: BAZAR GALÁCTICO (Bottom-Left) ====================
    const rMarket = makeBox(7.2, 0.06, 5.2, 0x362a1e, { roughness: 0.7 });
    rMarket.position.set(-6.8, 0.02, 3.7); scene.add(rMarket);
    const stall = makeBox(3.4, 1.0, 1.1, 0x78350f, { roughness: 0.7 });
    stall.position.set(-7.1, 0.5, 3.6); scene.add(stall);
    // Striped awning
    [-8.3, -7.5, -6.7, -5.9].forEach((ax, i) => {
      const aw = makeBox(0.78, 0.14, 1.5, i % 2 === 0 ? 0xf59e0b : 0xfef3c7, { roughness: 0.6 });
      aw.position.set(ax, 2.15, 3.6); aw.rotation.x = 0.22; scene.add(aw);
    });
    // Cargo crates
    const crate1 = makeBox(0.95, 0.85, 0.95, 0x475569); crate1.position.set(-4.3, 0.42, 4.4); scene.add(crate1);
    const crate2 = makeBox(0.8, 0.7, 0.8, 0x0284c7, { emissive: 0x0369a1, emissiveIntensity: 0.25 }); crate2.position.set(-4.2, 0.35, 3.2); scene.add(crate2);

    // ==================== ROOM 6: GIMNASIO & TALLER (Bottom-Right) ====================
    const rGym = makeBox(7.2, 0.06, 5.2, 0x261d3a, { roughness: 0.6 });
    rGym.position.set(6.8, 0.02, 3.7); scene.add(rGym);
    // Treadmill
    const tm = makeBox(1.3, 0.28, 2.4, 0x0f172a); tm.position.set(4.8, 0.14, 3.6); scene.add(tm);
    const tmBar = makeBox(1.25, 1.25, 0.25, 0x7e22ce, { emissive: 0x9333ea, emissiveIntensity: 0.35 }); tmBar.position.set(4.8, 0.65, 2.55); scene.add(tmBar);
    // Barbell
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 12), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 }));
    bar.rotation.z = Math.PI / 2; bar.position.set(7.2, 0.42, 3.8); bar.castShadow = true; scene.add(bar);
    [-1.0, 1.0].forEach(px => {
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 20), new THREE.MeshStandardMaterial({ color: 0xa855f7, metalness: 0.4, roughness: 0.4 }));
      pl.rotation.z = Math.PI / 2; pl.position.set(7.2 + px, 0.42, 3.8); scene.add(pl);
    });
    // Engineering workbench
    const bench = makeBox(1.4, 0.9, 2.4, 0x334155); bench.position.set(9.3, 0.45, 3.7); scene.add(bench);
    const holo = makeBox(0.12, 0.85, 1.5, 0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.85, castShadow: false }); holo.position.set(9.8, 1.35, 3.7); scene.add(holo);
  }

  // ==================== ARTICULATED 3D FIGURINES ====================
  function createNpcMesh(npc) {
    const look = npc.look || {};
    const group = new THREE.Group();
    const hScale = look.height || 1.0;
    const bScale = look.build || 1.0;
    const skin = new THREE.Color(look.skin || '#f1c7a4');
    const hair = new THREE.Color(look.hair || '#2d1c12');
    const outfit = new THREE.Color(npc.color || '#38bdf8');
    const hairStyle = look.hair_style || 'short';
    const acc = look.accessory || '';

    // Legs
    const legGeo = new THREE.CylinderGeometry(0.13 * bScale, 0.12 * bScale, 0.62, 12);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    const legL = new THREE.Mesh(legGeo, legMat);
    legL.position.set(-0.18 * bScale, 0.31, 0); legL.castShadow = true;
    const legR = legL.clone();
    legR.position.x = 0.18 * bScale;
    group.add(legL, legR);

    // Torso
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32 * bScale, 0.56, 8, 16),
      new THREE.MeshStandardMaterial({ color: outfit, roughness: 0.42, metalness: 0.22 })
    );
    body.position.y = 0.92; body.castShadow = true;
    group.add(body);

    // Belt
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * bScale, 0.34 * bScale, 0.1, 16), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }));
    belt.position.y = 0.72; group.add(belt);

    if (acc === 'apron') {
      const apron = makeBox(0.46 * bScale, 0.52, 0.12, 0xf8fafc, { roughness: 0.85 });
      apron.position.set(0, 0.82, 0.29 * bScale); group.add(apron);
    }

    // Arms
    const armGeo = new THREE.CapsuleGeometry(0.11, 0.42, 6, 10);
    const armMat = new THREE.MeshStandardMaterial({ color: outfit, roughness: 0.45 });
    const armL = new THREE.Mesh(armGeo, armMat);
    armL.position.set(-0.42 * bScale, 1.0, 0); armL.castShadow = true;
    const armR = armL.clone();
    armR.position.x = 0.42 * bScale;
    group.add(armL, armR);

    // Head
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 20, 20),
      new THREE.MeshStandardMaterial({ color: skin, roughness: 0.65 })
    );
    head.position.y = 1.62; head.castShadow = true;
    group.add(head);

    // Hair / Hat
    const hMat = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.75 });
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.385, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hMat);
    hairTop.position.y = 1.67; group.add(hairTop);

    if (hairStyle === 'ponytail') {
      const pt = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.34, 6, 10), hMat);
      pt.position.set(0, 1.56, -0.36); pt.rotation.x = 0.35; group.add(pt);
    } else if (hairStyle === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), hMat);
      bun.position.set(0, 2.02, -0.14); group.add(bun);
    } else if (hairStyle === 'chef') {
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.38, 14), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 }));
      hat.position.y = 2.06; group.add(hat);
    }

    // Accessories (visor / goggles / headset)
    if (acc === 'visor') {
      const vis = makeBox(0.54, 0.17, 0.22, 0x38bdf8, { emissive: 0x0ea5e9, emissiveIntensity: 0.85, roughness: 0.1, metalness: 0.8 });
      vis.position.set(0, 1.64, 0.28); group.add(vis);
    } else if (acc === 'goggles') {
      const band = makeBox(0.58, 0.12, 0.2, 0x334155);
      band.position.set(0, 1.79, 0.25); group.add(band);
      [-0.14, 0.14].forEach(gx => {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 }));
        lens.position.set(gx, 1.79, 0.34); group.add(lens);
      });
    } else if (acc === 'headset') {
      const mic = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7 }));
      mic.position.set(-0.36, 1.62, 0.04); group.add(mic);
    }

    // Eyes
    if (acc !== 'visor') {
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
      [-0.12, 0.12].forEach(ex => {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), eyeMat);
        e.position.set(ex, 1.63, 0.33); group.add(e);
      });
    }

    // Hit / click indicator ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.68, 24),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.0 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);

    group.scale.setScalar(hScale);
    group.userData = { npcId: npc.npc_id, legL, legR, armL, armR, body, ring, phase: Math.random() * 6, yaw: 0 };
    group.traverse(ch => { ch.userData.npcId = npc.npc_id; });
    scene.add(group);
    return group;
  }

  // ==================== RAYCASTER CLICK ====================
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  mount.addEventListener('pointerup', e => {
    if (dragMoved || !snapshot) return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const meshes = Object.values(npcMeshes);
    const hits = raycaster.intersectObjects(meshes, true);
    if (hits.length) {
      const id = hits[0].object.userData.npcId;
      if (id) interact(id);
    }
  });

  // ==================== HUD & SYNC ====================
  async function interact(npcId) {
    try {
      const res = await fetch(`/api/npcs/${encodeURIComponent(npcId)}/interact`, { method: 'POST' });
      if (res.ok) updateHud(await res.json());
    } catch {}
  }

  function updateHud(data) {
    snapshot = data;
    buildWorld(data.world);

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

    data.npcs.forEach(n => {
      if (!npcMeshes[n.npc_id]) {
        npcMeshes[n.npc_id] = createNpcMesh(n);
        const p = normToWorld(n.x, n.y);
        npcMeshes[n.npc_id].position.set(p.x, 0, p.z);
        const el = document.createElement('div');
        el.className = 'npc-label-3d';
        el.innerHTML = `<div class="npc-speech-3d" style="display:none"></div><div class="npc-emoji-3d" style="display:none"></div><div class="npc-tag-3d">${n.name}</div>`;
        labelLayer.appendChild(el);
        labelEls[n.npc_id] = el;
      }
      npcMeshes[n.npc_id].userData.data = n;
    });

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

  // ==================== ANIMATION LOOP ====================
  const tmpVec = new THREE.Vector3();
  let lastMs = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.06, Math.max(0.008, (now - lastMs) * 0.001));
    lastMs = now;
    const t = now * 0.001;

    // Spin reactor rings
    if (animObjects.rings.length === 2) {
      animObjects.rings[0].rotation.x = t * 0.9;
      animObjects.rings[0].rotation.y = t * 0.55;
      animObjects.rings[1].rotation.x = -t * 0.7;
      animObjects.rings[1].rotation.z = t * 0.85;
    }
    if (animObjects.planet) animObjects.planet.rotation.y = t * 0.04;
    animObjects.thrusters.forEach((th, i) => {
      const s = 0.85 + 0.25 * Math.sin(t * 14 + i * 2);
      th.scale.set(1, s, 1);
    });
    animObjects.pods.forEach((p, i) => {
      p.material.emissiveIntensity = 0.35 + 0.25 * Math.sin(t * 2 + i);
    });

    // Phase-driven teamLab atmosphere
    if (snapshot) {
      const ph = snapshot.state.phase;
      const lm = lightModes[lightIdx] === 'auto' ? (new Date().getHours() >= 18 ? 'sunset' : 'day') : lightModes[lightIdx];
      if (ph === 'conflict') {
        alertLight.intensity = 4.0 + 3.5 * Math.sin(t * 10);
        coreLight.color.setHex(0xef4444);
        scene.background.setHex(0x1b070e);
        animObjects.embers.material.opacity = 0.85;
      } else if (ph === 'ruins') {
        alertLight.intensity = 0.4;
        hemiLight.intensity = 0.32;
        scene.background.setHex(0x141212);
        animObjects.embers.material.color.setHex(0xa8a29e);
        animObjects.embers.material.opacity = 0.7;
      } else if (ph === 'tense') {
        alertLight.color.setHex(0xf59e0b);
        alertLight.intensity = 1.6 + 1.2 * Math.sin(t * 4);
        animObjects.embers.material.opacity = 0.0;
      } else {
        alertLight.intensity = 0;
        coreLight.color.setHex(0x38bdf8);
        hemiLight.intensity = lm === 'night' ? 0.48 : (lm === 'sunset' ? 0.65 : 0.82);
        scene.background.setHex(lm === 'sunset' ? 0x160e24 : 0x040914);
        animObjects.embers.material.opacity = 0.0;
      }

      if (animObjects.embers.material.opacity > 0.01) {
        const arr = animObjects.embers.geometry.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i + 1] += dt * 1.4;
          if (arr[i + 1] > 8) arr[i + 1] = 0;
        }
        animObjects.embers.geometry.attributes.position.needsUpdate = true;
      }
    }

    // Update NPC positions, walking animation, and projected crisp 2D labels
    Object.values(npcMeshes).forEach(g => {
      const n = g.userData.data;
      if (!n) return;
      const target = normToWorld(n.x, n.y);
      const k = 1 - Math.exp(-8.5 * dt);
      const dx = target.x - g.position.x;
      const dz = target.z - g.position.z;
      g.position.x += dx * k;
      g.position.z += dz * k;
      const spd = Math.hypot(dx, dz) / dt;
      const moving = spd > 0.25 || Boolean(n.moving);

      if (Math.hypot(dx, dz) > 0.02) {
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - g.userData.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        g.userData.yaw += diff * 0.18;
        g.rotation.y = g.userData.yaw;
      }

      if (moving) {
        g.userData.phase += dt * Math.min(13, 8 + spd * 1.4);
        const sw = Math.sin(g.userData.phase) * 0.55;
        g.userData.legL.rotation.x = sw;
        g.userData.legR.rotation.x = -sw;
        g.userData.armL.rotation.x = -sw * 0.85;
        g.userData.armR.rotation.x = sw * 0.85;
        g.position.y = Math.abs(Math.sin(g.userData.phase)) * 0.14;
      } else {
        g.userData.legL.rotation.x *= 0.85;
        g.userData.legR.rotation.x *= 0.85;
        g.userData.armL.rotation.x *= 0.85;
        g.userData.armR.rotation.x *= 0.85;
        g.position.y = Math.sin(t * 2.2 + g.userData.phase) * 0.04;
      }

      g.userData.ring.material.opacity = n.hit_flash > 0 ? 0.85 : 0.0;

      // Project crisp HTML label above head
      const el = labelEls[n.npc_id];
      if (el) {
        tmpVec.set(g.position.x, g.position.y + 2.35 * (n.look?.height || 1), g.position.z);
        tmpVec.project(camera);
        if (tmpVec.z < 1) {
          el.style.display = 'flex';
          el.style.left = ((tmpVec.x * 0.5 + 0.5) * window.innerWidth) + 'px';
          el.style.top = ((-tmpVec.y * 0.5 + 0.5) * window.innerHeight) + 'px';
          const sp = el.querySelector('.npc-speech-3d');
          const em = el.querySelector('.npc-emoji-3d');
          if (n.speech_ticks > 0 && n.speech) {
            sp.style.display = 'block'; sp.textContent = n.speech;
            em.style.display = 'none';
          } else if (n.bubble_ticks > 0 && n.bubble) {
            sp.style.display = 'none';
            em.style.display = 'grid'; em.textContent = n.bubble;
          } else {
            sp.style.display = 'none';
            em.style.display = 'none';
          }
        } else {
          el.style.display = 'none';
        }
      }
    });

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);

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
