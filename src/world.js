import * as THREE from 'three';
import { rand, rayAABB } from './mathx.js';

const HALF = 44; // playable half-extent

function canvasTex(size, draw, repeat = 1, srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function asphaltMaps() {
  const albedo = canvasTex(512, (g, s) => {
    g.fillStyle = '#1a1d23'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 26000; i++) {
      const v = 16 + Math.random() * 46;
      g.fillStyle = `rgba(${v},${v + 3},${v + 7},${Math.random() * .55})`;
      g.fillRect(Math.random() * s, Math.random() * s, 1.6, 1.6);
    }
    // cracks
    g.strokeStyle = 'rgba(8,9,12,.55)'; g.lineWidth = 1.4;
    for (let i = 0; i < 26; i++) {
      g.beginPath(); let x = Math.random() * s, y = Math.random() * s; g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { x += rand(-40, 40); y += rand(-40, 40); g.lineTo(x, y); }
      g.stroke();
    }
    // lane paint
    g.fillStyle = 'rgba(205,195,140,.28)';
    for (let y = 16; y < s; y += 78) g.fillRect(248, y, 13, 42);
  }, 9);

  // Roughness map doubles as the wet-puddle mask: dark = glossy
  const rough = canvasTex(256, (g, s) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * s, y = Math.random() * s, r = rand(8, 34);
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(30,30,30,.95)');
      grd.addColorStop(1, 'rgba(216,216,216,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  }, 9, false);

  return { albedo, rough };
}

function concreteTex() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#2a2d34'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 9000; i++) {
      const v = 30 + Math.random() * 40;
      g.fillStyle = `rgba(${v},${v},${v + 4},${Math.random() * .5})`;
      g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
    g.fillStyle = 'rgba(10,12,16,.35)';
    for (let y = 0; y < s; y += 64) g.fillRect(0, y, s, 2);
  }, 4);
}

/** Facade texture with lit/unlit window grid baked in (1 draw call per building). */
function facadeMaps(w, h) {
  const cols = Math.max(3, Math.round(w / 2.6)), rows = Math.max(4, Math.round(h / 3));
  const S = 256;
  const draw = (g, lit) => {
    g.fillStyle = lit ? '#000000' : '#23262e';
    g.fillRect(0, 0, S, S);
    if (!lit) {
      for (let i = 0; i < 6000; i++) {
        const v = 26 + Math.random() * 26;
        g.fillStyle = `rgba(${v},${v},${v + 5},${Math.random() * .5})`;
        g.fillRect(Math.random() * S, Math.random() * S, 2, 2);
      }
    }
    const cw = S / cols, ch = S / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const on = Math.random() < 0.3;
      const x = c * cw + cw * .22, y = r * ch + ch * .18, ww = cw * .56, wh = ch * .5;
      if (lit) {
        if (!on) continue;
        const warm = Math.random() < .78;
        g.fillStyle = warm ? `rgba(255,${180 + Math.random() * 50 | 0},${110 + Math.random() * 60 | 0},${.5 + Math.random() * .5})`
          : `rgba(130,200,255,${.35 + Math.random() * .4})`;
        g.fillRect(x, y, ww, wh);
      } else {
        g.fillStyle = on ? '#3a3f4a' : '#111419';
        g.fillRect(x, y, ww, wh);
      }
    }
  };
  return { map: canvasTex(S, g => draw(g, false), 1), emissive: canvasTex(S, g => draw(g, true), 1) };
}

export class World {
  constructor(scene, quality) {
    this.scene = scene;
    this.quality = quality;
    this.colliders = [];
    this.spawnPoints = [];
    this.lamps = [];
    this.disposables = [];
    this.build();
  }

  track(obj) {
    if (obj) this.disposables.push(obj);
    return obj;
  }

  addCollider(x, z, w, d, h = 7) {
    this.colliders.push({
      minX: x - w / 2, maxX: x + w / 2,
      minY: 0, maxY: h,
      minZ: z - d / 2, maxZ: z + d / 2
    });
  }

  build() {
    const s = this.scene;
    const hi = this.quality !== 'low';

    s.fog = new THREE.FogExp2(0x080d16, 0.019);
    s.background = new THREE.Color(0x070b12);

    // --- lighting ---
    s.add(new THREE.HemisphereLight(0x2c3a56, 0x05070c, 0.5));
    const moon = new THREE.DirectionalLight(0xa9c6ff, 1.15);
    moon.position.set(46, 72, -38);
    moon.castShadow = hi;
    if (hi) {
      const d = 52;
      moon.shadow.mapSize.set(this.quality === 'high' ? 2048 : 1024, this.quality === 'high' ? 2048 : 1024);
      Object.assign(moon.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 1, far: 190 });
      moon.shadow.bias = -0.0005;
      moon.shadow.normalBias = 0.03;
    }
    s.add(moon);
    this.moon = moon;

    // --- ground ---
    const { albedo, rough } = asphaltMaps();
    this.track(albedo); this.track(rough);
    const ground = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(HALF * 2 + 50, HALF * 2 + 50)),
      this.track(new THREE.MeshStandardMaterial({
        map: albedo, roughnessMap: rough, roughness: 1, metalness: 0.32,
        envMapIntensity: 0.9, color: 0x8d93a0
      }))
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = hi;
    s.add(ground);

    // --- sidewalks (raised kerb ring) ---
    const conc = this.track(concreteTex());
    const cmat = this.track(new THREE.MeshStandardMaterial({ map: conc, roughness: .92, metalness: .02 }));
    for (const [x, z, w, d] of [[0, -30, 70, 3], [0, 30, 70, 3], [-30, 0, 3, 70], [30, 0, 3, 70]]) {
      const k = new THREE.Mesh(this.track(new THREE.BoxGeometry(w, .28, d)), cmat);
      k.position.set(x, .14, z); k.receiveShadow = hi; s.add(k);
    }

    // --- perimeter walls ---
    const wallMat = this.track(new THREE.MeshStandardMaterial({ map: conc, color: 0x6a707c, roughness: .95 }));
    for (const [x, z, w, d] of [[0, HALF, HALF * 2, 1.4], [0, -HALF, HALF * 2, 1.4], [HALF, 0, 1.4, HALF * 2], [-HALF, 0, 1.4, HALF * 2]]) {
      const m = new THREE.Mesh(this.track(new THREE.BoxGeometry(w, 7, d)), wallMat);
      m.position.set(x, 3.5, z); m.castShadow = hi; m.receiveShadow = hi; s.add(m);
      this.addCollider(x, z, w, d, 7);
    }

    // --- buildings ---
    const layout = [
      [-35, -35, 17, 17, 22], [35, -34, 19, 18, 26], [-36, 34, 18, 18, 30], [34, 35, 17, 17, 20],
      [0, -40, 26, 9, 16], [0, 40, 26, 11, 19], [-41, 0, 9, 26, 24], [41, 2, 9, 22, 17]
    ];
    for (const [x, z, w, d, h] of layout) {
      const { map, emissive } = facadeMaps(w, h);
      this.track(map); this.track(emissive);
      map.repeat.set(1, 1); emissive.repeat.set(1, 1);
      const mat = this.track(new THREE.MeshStandardMaterial({
        map, emissiveMap: emissive, emissive: 0xffffff, emissiveIntensity: 1.25,
        roughness: .88, metalness: .08
      }));
      const b = new THREE.Mesh(this.track(new THREE.BoxGeometry(w, h, d)), mat);
      b.position.set(x, h / 2, z); b.castShadow = hi; b.receiveShadow = hi; s.add(b);
      this.addCollider(x, z, w, d, h);
      const cap = new THREE.Mesh(this.track(new THREE.BoxGeometry(w + .6, .8, d + .6)), wallMat);
      cap.position.set(x, h + .4, z); cap.castShadow = hi; s.add(cap);
    }

    // --- street lamps + volumetric cones ---
    const poleMat = this.track(new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: .45, metalness: .85 }));
    const coneMat = this.track(new THREE.MeshBasicMaterial({
      color: 0xffb060, transparent: true, opacity: .055,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }));
    const poleGeo = this.track(new THREE.CylinderGeometry(.13, .19, 7, 8));
    const armGeo = this.track(new THREE.BoxGeometry(1.1, .14, .14));
    const bulbGeo = this.track(new THREE.SphereGeometry(.26, 10, 10));
    const coneGeo = hi ? this.track(new THREE.ConeGeometry(4.2, 6.8, 14, 1, true)) : null;

    for (const [x, z] of [[-19, -19], [19, -19], [-19, 19], [19, 19], [0, 0], [-26, 4], [26, -4]]) {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x, 3.5, z); pole.castShadow = hi; s.add(pole);
      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(x + .5, 6.9, z); s.add(arm);
      const bulb = new THREE.Mesh(bulbGeo,
        this.track(new THREE.MeshStandardMaterial({ color: 0xfff0cc, emissive: 0xffbe72, emissiveIntensity: 5 })));
      bulb.position.set(x + 1, 6.8, z); s.add(bulb);

      if (hi && coneGeo) {
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(x + 1, 3.5, z); s.add(cone);
      }
      const pl = new THREE.PointLight(0xffa857, 3.2, 24, 2);
      pl.position.set(x + 1, 6.6, z);
      s.add(pl);
      this.lamps.push({ light: pl, bulb, phase: Math.random() * 10, base: 3.2, broken: Math.random() < .25 });
    }

    // --- neon sign ---
    const neon = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(7, 1.9)),
      this.track(new THREE.MeshBasicMaterial({ color: 0xff3366, transparent: true, opacity: .85 }))
    );
    neon.position.set(0, 7.5, -39.2); s.add(neon);
    const neonLight = new THREE.PointLight(0xff3366, 2.4, 22, 2);
    neonLight.position.set(0, 7, -37); s.add(neonLight);
    this.neon = { mesh: neon, light: neonLight };

    // --- cover props: barriers, dumpsters, wrecks ---
    const propMat = this.track(new THREE.MeshStandardMaterial({ color: 0x3b3326, roughness: .92, metalness: .12 }));
    const metalMat = this.track(new THREE.MeshStandardMaterial({ color: 0x27343a, roughness: .55, metalness: .8 }));
    const props = [
      [-9, -7, 2.6, 1.3, 1.4, metalMat], [10, -11, 2.4, 1.6, 2.4, propMat],
      [-12, 10, 2.2, 1.1, 2.2, propMat], [8, 12, 3.2, 1.5, 1.6, metalMat],
      [-5, 16, 2, 1, 2, propMat], [16, 3, 2.6, 1.4, 1.5, metalMat],
      [-16, -3, 2.4, 1.2, 2.4, propMat], [3, -17, 4.4, 1.5, 2, metalMat],
      [-22, -12, 2.2, 1.2, 2.2, propMat], [22, 14, 2.6, 1.3, 1.8, metalMat]
    ];
    for (const [x, z, w, h, d, mat] of props) {
      const m = new THREE.Mesh(this.track(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, h / 2, z); m.rotation.y = rand(-.5, .5);
      m.castShadow = hi; m.receiveShadow = hi; s.add(m);
      this.addCollider(x, z, w * 1.1, d * 1.1, h);
    }

    // --- wrecked cars ---
    const carBodyGeo = this.track(new THREE.BoxGeometry(4.3, .95, 1.95));
    const carBodyMat = this.track(new THREE.MeshStandardMaterial({ color: 0x4a2a28, roughness: .72, metalness: .55 }));
    const cabinGeo = this.track(new THREE.BoxGeometry(2.2, .8, 1.75));
    const cabinMat = this.track(new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: .35, metalness: .5 }));
    const wheelGeo = this.track(new THREE.CylinderGeometry(.42, .42, .32, 12));
    const wheelMat = this.track(new THREE.MeshStandardMaterial({ color: 0x0e1013, roughness: .95 }));

    for (const [x, z, ry] of [[-14, -22, .4], [17, 21, -.9], [-24, 18, 1.8]]) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(carBodyGeo, carBodyMat);
      body.position.y = .72; g.add(body);
      const cabin = new THREE.Mesh(cabinGeo, cabinMat);
      cabin.position.set(-.2, 1.5, 0); g.add(cabin);
      for (const [wx, wz] of [[1.4, 1], [1.4, -1], [-1.4, 1], [-1.4, -1]]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.rotation.z = Math.PI / 2; w.position.set(wx, .42, wz); g.add(w);
      }
      g.position.set(x, 0, z); g.rotation.y = ry;
      g.traverse(o => { if (o.isMesh) { o.castShadow = hi; o.receiveShadow = hi; } });
      s.add(g);
      this.addCollider(x, z, 4.6, 4.6, 1.9);
    }

    // --- rain ---
    if (hi) {
      const N = this.quality === 'high' ? 2600 : 1300;
      const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        pos[i * 3] = rand(-HALF, HALF); pos[i * 3 + 1] = rand(0, 26); pos[i * 3 + 2] = rand(-HALF, HALF);
      }
      const geo = this.track(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const rainMat = this.track(new THREE.PointsMaterial({
        color: 0xaecbf0, size: .07, transparent: true, opacity: .4, depthWrite: false
      }));
      this.rain = new THREE.Points(geo, rainMat);
      s.add(this.rain);
    }

    // --- spawn ring ---
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      this.spawnPoints.push(new THREE.Vector3(Math.cos(a) * (HALF - 6), 0, Math.sin(a) * (HALF - 6)));
    }
  }

  /** Ray vs world colliders (walls, buildings, cars, cover). Prevents shooting through walls. */
  rayHit(origin, direction, maxDistance = 120) {
    let bestT = maxDistance;
    let hit = false;
    for (const o of this.colliders) {
      const t = rayAABB(origin, direction, o.minX, o.maxX, o.minY, o.maxY, o.minZ, o.maxZ);
      if (t >= 0 && t < bestT) {
        bestT = t;
        hit = true;
      }
    }
    if (!hit) return null;
    return { t: bestT, point: origin.clone().addScaledVector(direction, bestT) };
  }

  /** Push a point out of every collider. Mutates pos. */
  resolve(pos, radius) {
    const lim = HALF - 1.4;
    pos.x = Math.max(-lim, Math.min(lim, pos.x));
    pos.z = Math.max(-lim, Math.min(lim, pos.z));
    for (const o of this.colliders) {
      if (pos.x < o.minX - radius || pos.x > o.maxX + radius ||
          pos.z < o.minZ - radius || pos.z > o.maxZ + radius) continue;
      const cx = Math.max(o.minX, Math.min(pos.x, o.maxX));
      const cz = Math.max(o.minZ, Math.min(pos.z, o.maxZ));
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > radius * radius) continue;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2), push = (radius - d) / d;
        pos.x += dx * push; pos.z += dz * push;
      } else {
        const l = pos.x - o.minX, r = o.maxX - pos.x, b = pos.z - o.minZ, t = o.maxZ - pos.z;
        const m = Math.min(l, r, b, t);
        if (m === l) pos.x = o.minX - radius; else if (m === r) pos.x = o.maxX + radius;
        else if (m === b) pos.z = o.minZ - radius; else pos.z = o.maxZ + radius;
      }
    }
  }

  blocked(x, z) {
    for (const o of this.colliders)
      if (x > o.minX - .6 && x < o.maxX + .6 && z > o.minZ - .6 && z < o.maxZ + .6) return true;
    return false;
  }

  randomSpawn(awayFrom, minDist = 18) {
    for (let i = 0; i < 12; i++) {
      const p = this.spawnPoints[(Math.random() * this.spawnPoints.length) | 0];
      const x = p.x + rand(-3, 3), z = p.z + rand(-3, 3);
      if (this.blocked(x, z)) continue;
      const d = Math.hypot(x - awayFrom.x, z - awayFrom.z);
      if (d > minDist) return new THREE.Vector3(x, 0, z);
    }
    const p = this.spawnPoints[0];
    return new THREE.Vector3(p.x, 0, p.z);
  }

  update(dt) {
    for (const l of this.lamps) {
      l.phase += dt;
      const flicker = l.broken
        ? (Math.sin(l.phase * 22) > .2 ? 1 : .08) * (Math.random() < .03 ? 0 : 1)
        : .9 + Math.sin(l.phase * 6) * .07;
      l.light.intensity = l.base * flicker;
      l.bulb.material.emissiveIntensity = 5 * flicker;
    }
    if (this.neon) {
      const f = Math.random() < .02 ? .2 : 1;
      this.neon.mesh.material.opacity = .85 * f;
      this.neon.light.intensity = 2.4 * f;
    }
    if (this.rain) {
      const p = this.rain.geometry.attributes.position.array;
      for (let i = 1; i < p.length; i += 3) {
        p[i] -= 26 * dt;
        if (p[i] < 0) { p[i] = 26; p[i - 1] = rand(-HALF, HALF); p[i + 1] = rand(-HALF, HALF); }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
  }

  dispose() {
    for (const d of this.disposables) {
      try { d.dispose?.(); } catch (_) {}
    }
    this.disposables.length = 0;
  }
}

export { HALF };
