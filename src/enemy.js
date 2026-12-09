import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { resolveClips } from './assets.js';
import { rand, damp, shortestAngle, rayCylinder, raySphere } from './mathx.js';

const TYPES = {
  walker: { hp: 95, speed: 1.45, dmg: 11, score: 100, scale: 1.0, radius: .42, height: 1.75, color: 0x5d7a52 },
  runner: { hp: 70, speed: 3.1, dmg: 9, score: 150, scale: .95, radius: .38, height: 1.7, color: 0x7a6a4a },
  brute: { hp: 620, speed: 1.75, dmg: 30, score: 700, scale: 1.75, radius: .8, height: 3.0, color: 0x6b3b35 }
};

/** Procedural fallback body, used when no GLB is available. */
function buildProcedural(color, hi) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color, roughness: .9, metalness: .03 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x252a33, roughness: .98 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff3b2f, emissive: 0xff2a1f, emissiveIntensity: 3.5 });
  const part = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    m.castShadow = hi; g.add(m); return m;
  };
  const torso = part(new THREE.CapsuleGeometry(.26, .5, 4, 10), cloth, 0, 1.17, 0);
  torso.scale.set(1.15, 1, .72);
  const head = part(new THREE.SphereGeometry(.19, 14, 12), skin, 0, 1.68, .02);
  const jaw = part(new THREE.BoxGeometry(.18, .09, .2), skin, 0, 1.58, .08);
  const eyeGeo = new THREE.SphereGeometry(.028, 6, 6);
  part(eyeGeo, eyeMat, -.065, 1.71, .185);
  part(eyeGeo, eyeMat, .065, 1.71, .185);
  const armGeo = new THREE.CapsuleGeometry(.075, .42, 3, 8);
  const armL = part(armGeo, skin, -.33, 1.28, .1);
  const armR = part(armGeo, skin, .33, 1.28, .1);
  armL.rotation.x = armR.rotation.x = -1.35;
  const legGeo = new THREE.CapsuleGeometry(.1, .48, 3, 8);
  const legL = part(legGeo, cloth, -.14, .45, 0);
  const legR = part(legGeo, cloth, .14, .45, 0);
  g.userData.rig = { torso, head, jaw, armL, armR, legL, legR };
  g.userData.ownsGeometry = true;
  return g;
}

export class EnemyFactory {
  constructor(assets, quality) {
    this.quality = quality;
    this.templates = {};
    for (const key of ['zombie', 'runner']) {
      const a = assets[key];
      if (!a) continue;
      // normalise height to ~1.8 world units
      const box = new THREE.Box3().setFromObject(a.scene);
      const h = Math.max(0.1, box.max.y - box.min.y);
      this.templates[key] = { scene: a.scene, clips: a.clips, norm: 1.8 / h };
    }
    this.hasModels = Object.keys(this.templates).length > 0;
  }

  create(type) {
    const def = TYPES[type];
    const hi = this.quality !== 'low';
    const tplKey = type === 'runner' && this.templates.runner ? 'runner' : 'zombie';
    const tpl = this.templates[tplKey];

    const root = new THREE.Group();
    let mixer = null, actions = null, visual;

    if (tpl) {
      visual = SkeletonUtils.clone(tpl.scene);
      visual.scale.setScalar(tpl.norm * def.scale);

      // Put the lowest point of any imported model exactly on the ground.
      visual.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(visual);
      visual.position.y -= box.min.y;

      visual.traverse(o => {
        if (!o.isMesh) return;
        if (Array.isArray(o.material)) o.material = o.material.map(m => m.clone());
        else if (o.material) o.material = o.material.clone();
        o.castShadow = hi;
        o.receiveShadow = false;
      });

      root.add(visual);
      mixer = new THREE.AnimationMixer(visual);
      const clips = resolveClips(tpl.clips);
      actions = {};

      for (const [key, clip] of Object.entries(clips)) {
        if (!clip) continue;
        const action = mixer.clipAction(clip);
        if (key === 'death') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        }
        actions[key] = action;
      }
    } else {
      visual = buildProcedural(def.color, hi);
      visual.scale.setScalar(def.scale);
      root.add(visual);
    }

    return new Enemy(type, root, visual, mixer, actions, def);
  }
}

export class Enemy {
  constructor(type, root, visual, mixer, actions, def) {
    this.type = type;
    this.root = root;
    this.visual = visual;
    this.mixer = mixer;
    this.actions = actions;
    this.def = def;

    this.maxHp = def.hp;
    this.hp = def.hp;
    this.speed = def.speed;
    this.damage = def.dmg;
    this.score = def.score;
    this.radius = def.radius;
    this.height = def.height;

    this.dead = false;
    this.remove = false;
    this.deathTime = 0;
    this.attackCooldown = rand(.1, .7);
    this.walkPhase = rand(0, Math.PI * 2);
    this.state = '';
    this.flash = 0;
    this.stagger = 0;
    this.lastHitWasHead = false;

    this.materials = [];
    root.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m || this.materials.includes(m)) continue;
        this.materials.push(m);
        m.userData.baseEmissive = m.emissive ? m.emissive.clone() : new THREE.Color(0);
        m.userData.baseIntensity = m.emissiveIntensity || 0;
      }
    });

    this.setAction(type === 'runner' ? 'run' : 'walk', 0);
  }

  applyWaveScale(wave) {
    const hpScale = 1 + wave * .13;
    const speedScale = 1 + Math.min(.25, wave * .035);
    this.maxHp *= hpScale;
    this.hp = this.maxHp;
    this.speed *= speedScale;
  }

  setAction(name, fade = .18) {
    if (!this.actions || this.state === name) return;
    const next = this.actions[name] || this.actions.walk || this.actions.idle;
    if (!next) return;

    const old = this.actions[this.state];
    if (old && old !== next) old.fadeOut(fade);

    next.reset().fadeIn(fade).play();
    this.state = name;
  }

  update(dt, time, player, world, enemies) {
    if (this.mixer) this.mixer.update(dt);

    if (this.flash > 0) {
      this.flash -= dt;
      const strength = Math.max(0, this.flash * 9);
      for (const m of this.materials) {
        if (!m.emissive) continue;
        m.emissive.setRGB(.65, .02, .01);
        m.emissiveIntensity = strength;
      }
    } else {
      for (const m of this.materials) {
        if (!m.emissive) continue;
        m.emissive.copy(m.userData.baseEmissive);
        m.emissiveIntensity = m.userData.baseIntensity;
      }
    }

    if (this.dead) {
      this.deathTime += dt;

      if (!this.actions?.death) {
        this.root.rotation.z = damp(this.root.rotation.z, Math.PI * .48, 8, dt);
        this.root.position.y = Math.max(-.18, this.root.position.y - dt * .14);
      }

      if (this.deathTime > 2.25) {
        const fade = Math.max(0, 1 - (this.deathTime - 2.25) / .75);
        for (const m of this.materials) {
          m.transparent = true;
          m.opacity = fade;
        }
      }

      if (this.deathTime > 3) this.remove = true;
      return;
    }

    this.attackCooldown -= dt;
    this.stagger = Math.max(0, this.stagger - dt);

    const dx = player.position.x - this.root.position.x;
    const dz = player.position.z - this.root.position.z;
    const distance = Math.max(.001, Math.hypot(dx, dz));
    const targetYaw = Math.atan2(dx, dz);
    this.root.rotation.y += shortestAngle(this.root.rotation.y, targetYaw) * Math.min(1, dt * 7);

    const attackDistance = this.radius + .95;
    if (distance <= attackDistance) {
      this.setAction('attack');
      this.animateFallback(dt, time, false, true);

      if (this.attackCooldown <= 0) {
        this.attackCooldown = this.type === 'brute' ? 1.4 : .92;
        player.hurt(this.damage);
      }
      return;
    }

    this.setAction(this.type === 'runner' ? 'run' : 'walk');

    let sepX = 0;
    let sepZ = 0;
    for (const other of enemies) {
      if (other === this || other.dead) continue;
      const ox = this.root.position.x - other.root.position.x;
      const oz = this.root.position.z - other.root.position.z;
      const d2 = ox * ox + oz * oz;
      const min = this.radius + other.radius + .2;
      if (d2 > .001 && d2 < min * min) {
        const inv = 1 / Math.sqrt(d2);
        sepX += ox * inv;
        sepZ += oz * inv;
      }
    }

    const slow = this.stagger > 0 ? .28 : 1;
    const step = this.speed * slow * dt;
    this.root.position.x += (dx / distance + sepX * .65) * step;
    this.root.position.z += (dz / distance + sepZ * .65) * step;
    world.resolve(this.root.position, this.radius);

    this.walkPhase += dt * this.speed * 4.2;
    this.animateFallback(dt, time, true, false);
  }

  animateFallback(_dt, time, moving, attacking) {
    const rig = this.visual.userData.rig;
    if (!rig) return;

    if (moving) {
      const swing = Math.sin(this.walkPhase) * .65;
      rig.legL.rotation.x = swing;
      rig.legR.rotation.x = -swing;
      rig.armL.rotation.x = -1.25 - swing * .22;
      rig.armR.rotation.x = -1.25 + swing * .22;
      rig.torso.rotation.z = Math.sin(this.walkPhase * .5) * .05;
      this.visual.position.y = Math.abs(Math.sin(this.walkPhase)) * .025;
    } else if (attacking) {
      const lunge = Math.sin(time * 11) * .2;
      rig.armL.rotation.x = -1.75 + lunge;
      rig.armR.rotation.x = -1.75 - lunge;
      rig.torso.rotation.x = -.12;
    }
  }

  rayHit(origin, direction, maxDistance = 120) {
    if (this.dead) return null;

    const p = this.root.position;
    const headY = p.y + this.height * .88;
    const headRadius = this.radius * .52;

    const headT = raySphere(origin, direction, p.x, headY, p.z, headRadius);
    const bodyT = rayCylinder(origin, direction, p.x, p.z, p.y + .08, this.height * .78, this.radius);

    let t = -1;
    let head = false;

    if (headT >= 0 && headT <= maxDistance) {
      t = headT;
      head = true;
    }
    if (bodyT >= 0 && bodyT <= maxDistance && (t < 0 || bodyT < t)) {
      t = bodyT;
      head = false;
    }

    if (t < 0) return null;

    return {
      enemy: this,
      t,
      head,
      point: origin.clone().addScaledVector(direction, t)
    };
  }

  takeDamage(amount, headshot, game) {
    if (this.dead) return false;

    const finalDamage = headshot ? amount * 2.35 : amount;
    this.hp -= finalDamage;
    this.flash = .13;
    this.stagger = headshot ? .22 : .1;
    this.lastHitWasHead = headshot;

    if (this.hp > 0) return false;

    this.dead = true;
    this.deathTime = 0;
    this.setAction('death', .08);

    if (!this.actions?.death && this.mixer) {
      this.mixer.stopAllAction();
    }

    game.onEnemyKilled(this, headshot);
    return true;
  }

  dispose() {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.visual);
    }
    for (const m of this.materials) {
      try { m.dispose?.(); } catch (_) {}
    }
    this.materials.length = 0;
    if (this.visual?.userData?.ownsGeometry) {
      const seenGeo = new Set();
      this.visual.traverse(o => {
        if (o.isMesh && o.geometry && !seenGeo.has(o.geometry)) {
          seenGeo.add(o.geometry);
          try { o.geometry.dispose(); } catch (_) {}
        }
      });
    }
    this.root.removeFromParent();
  }
}
