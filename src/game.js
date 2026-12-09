import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { loadAssets } from './assets.js';
import { World } from './world.js';
import { EnemyFactory } from './enemy.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { SFX } from './sfx.js';
import { clamp, rand } from './mathx.js';

const WAVES = [
  ['walker', 'walker', 'walker', 'walker', 'walker', 'runner'],
  ['walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'runner', 'runner', 'runner'],
  ['walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'runner', 'runner', 'runner', 'runner', 'runner'],
  ['walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'runner', 'runner', 'runner', 'runner', 'runner', 'runner', 'runner'],
  ['walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'runner', 'runner', 'runner', 'runner', 'runner', 'runner', 'runner', 'runner', 'runner'],
  ['brute', 'walker', 'walker', 'walker', 'walker', 'walker', 'walker', 'runner', 'runner', 'runner', 'runner', 'runner']
];

export class Game {
  constructor() {
    this.host = document.querySelector('#app');
    this.input = new Input();
    this.hud = new HUD();
    this.sfx = new SFX();

    this.settings = {
      quality: localStorage.getItem('nf-quality') || 'medium',
      aimAssist: Number(localStorage.getItem('nf-assist') ?? 1),
      sensitivity: Number(localStorage.getItem('nf-sens') ?? 130)
    };

    this.state = 'loading';
    this.assets = null;
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.composer = null;
    this.bloom = null;
    this.world = null;
    this.player = null;
    this.enemyFactory = null;
    this.enemies = [];
    this.effects = [];

    this.wave = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.betweenWaves = false;
    this.waveBreak = 0;

    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.shots = 0;
    this.hits = 0;
    this.combo = 1;
    this.comboTimer = 0;

    this.clock = new THREE.Clock(false);
    this.elapsed = 0;

    this.renderScale = 1;
    this.frameCount = 0;
    this.frameTime = 0;
    this.fps = 60;
    this.perfCooldown = 0;
    this.lastAim = null;

    this.loop = this.loop.bind(this);
  }

  async boot() {
    this.bindMenus();
    this.applyMenuValues();
    this.createRenderer();

    this.assets = await loadAssets(progress => {
      document.querySelector('#load-fill').style.width = `${6 + progress * 90}%`;
      document.querySelector('#load-txt').textContent =
        `LOADING DISTRICT 9 · ${Math.round(progress * 100)}%`;
    });

    document.querySelector('#load-fill').style.width = '100%';

    if (this.assets.failed.length) {
      document.querySelector('#load-txt').textContent =
        'MODELS READY · PROCEDURAL FALLBACK ENABLED';
    }

    setTimeout(() => {
      document.querySelector('#screen-load').classList.add('hide');
      document.querySelector('#screen-menu').classList.remove('hide');
      this.state = 'menu';
    }, 450);

    this.renderer.setAnimationLoop(this.loop);
  }

  createRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      precision: 'highp'
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x070b12);
    this.host.appendChild(this.renderer.domElement);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setupScene() {
    if (this.player) {
      this.player.dispose();
      this.player = null;
    }
    if (this.world) {
      this.world.dispose();
      this.world = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.scene?.environment) {
      this.scene.environment.dispose();
    }

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .05, 220);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const environment = pmrem.fromScene(roomEnv, .04).texture;
    roomEnv.dispose();
    this.scene.environment = environment;
    pmrem.dispose();

    this.world = new World(this.scene, this.settings.quality);
    this.enemyFactory = new EnemyFactory(this.assets, this.settings.quality);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(innerWidth, innerHeight),
      this.settings.quality === 'high' ? .42 : .27,
      .5,
      .83
    );
    this.composer.addPass(this.bloom);

    this.player = new Player(
      this.camera,
      this.scene,
      this.input,
      this.world,
      this.hud,
      this.sfx,
      this.settings,
      {
        fire: () => this.fire(),
        melee: () => this.melee(),
        died: () => this.finish(false),
        getAimAssist: () => this.getAimAssist()
      },
      this.assets?.weapon || null
    );

    this.applyQuality();
  }

  start() {
    this.sfx.init();
    this.clearRun();
    this.setupScene();

    this.state = 'playing';
    this.clock.start();
    this.clock.getDelta();
    this.elapsed = 0;

    document.querySelector('#screen-menu').classList.add('hide');
    document.querySelector('#screen-over').classList.add('hide');
    document.querySelector('#screen-pause').classList.add('hide');

    this.hud.show(this.input.touch);
    this.hud.setScore(0);
    this.hud.setCombo(1);
    this.startWave(0);

    if (!this.input.touch) this.host.requestPointerLock?.();
    this.tryLandscape();
  }

  clearRun() {
    for (const enemy of this.enemies) enemy.dispose();
    this.enemies.length = 0;

    for (const effect of this.effects) {
      effect.object.removeFromParent();
      effect.object.geometry?.dispose?.();
      effect.object.material?.dispose?.();
    }
    this.effects.length = 0;

    this.wave = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.betweenWaves = false;
    this.waveBreak = 0;

    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.shots = 0;
    this.hits = 0;
    this.combo = 1;
    this.comboTimer = 0;
  }

  startWave(index) {
    this.wave = index;
    this.spawnQueue = [...WAVES[index]].sort(() => Math.random() - .5);
    this.spawnTimer = .45;
    this.betweenWaves = false;

    this.hud.setWave(index + 1);
    this.hud.banner(
      index === WAVES.length - 1 ? 'FINAL WAVE' : `WAVE ${index + 1}`,
      index === WAVES.length - 1 ? 'THE BRUTE IS COMING' : `${this.spawnQueue.length} HOSTILES INBOUND`,
      2.4
    );
  }

  spawnEnemy(type) {
    const enemy = this.enemyFactory.create(type);
    enemy.applyWaveScale(this.wave);

    const spawn = this.world.randomSpawn(this.player.position, 19);
    enemy.root.position.copy(spawn);

    this.scene.add(enemy.root);
    this.enemies.push(enemy);
  }

  updateWave(dt) {
    if (this.betweenWaves) {
      this.waveBreak -= dt;

      if (this.waveBreak <= 0) {
        if (this.wave + 1 >= WAVES.length) this.finish(true);
        else this.startWave(this.wave + 1);
      }
      return;
    }

    const alive = this.enemies.filter(e => !e.dead).length;
    const cap = this.settings.quality === 'low' ? 12 : 18;

    if (this.spawnQueue.length && alive < cap) {
      this.spawnTimer -= dt;

      if (this.spawnTimer <= 0) {
        const type = this.spawnQueue.shift();
        this.spawnEnemy(type);
        this.spawnTimer = Math.max(.38, 1.15 - this.wave * .1);
      }
    }

    if (!this.spawnQueue.length && alive === 0) {
      this.betweenWaves = true;
      this.waveBreak = 4.5;

      if (this.wave + 1 < WAVES.length) {
        this.player.reserve = Math.min(240, this.player.reserve + 45);
        this.player.health = Math.min(this.player.maxHealth, this.player.health + 30);
        this.player.syncHUD();
        this.hud.banner('AREA CLEAR', 'AMMO +45 · NEXT WAVE IN 5', 2.7);
      }
    }

    this.hud.setEnemies(alive + this.spawnQueue.length);
  }

  getAimAssist() {
    if (!this.player || this.settings.aimAssist <= 0) {
      this.hud.setLocked(false);
      this.lastAim = null;
      return null;
    }

    const origin = this.camera.position;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const maxAngle = this.settings.aimAssist === 2 ? .17 : .095;

    let best = null;
    let bestScore = Infinity;

    for (const enemy of this.enemies) {
      if (enemy.dead) continue;

      const target = enemy.root.position.clone();
      target.y += enemy.height * .82;

      const to = target.sub(origin);
      const distance = to.length();
      if (distance > 46) continue;

      to.normalize();
      const dot = clamp(forward.dot(to), -1, 1);
      const angle = Math.acos(dot);
      if (angle > maxAngle) continue;

      // Skip enemies occluded behind walls/buildings
      const wall = this.world.rayHit(origin, to, distance - .2);
      if (wall) continue;

      const score = angle * 8 + distance * .004;
      if (score >= bestScore) continue;

      const yaw = Math.atan2(-to.x, -to.z);
      const pitch = Math.asin(to.y);

      bestScore = score;
      best = {
        enemy,
        yaw,
        pitch,
        angle,
        autoEligible: angle < (this.settings.aimAssist === 2 ? .07 : .045) && distance < 32
      };
    }

    this.lastAim = best;
    this.hud.setLocked(Boolean(best));
    return best;
  }

  fire() {
    if (this.state !== 'playing') return;

    const { origin, direction } = this.player.shotRay();
    this.shots++;

    // Test world walls/buildings/cars first so bullets cannot pass through solid cover
    const wallHit = this.world.rayHit(origin, direction, 120);
    const maxEnemyDist = wallHit ? wallHit.t : 120;

    let closest = null;
    for (const enemy of this.enemies) {
      const hit = enemy.rayHit(origin, direction, maxEnemyDist);
      if (hit && (!closest || hit.t < closest.t)) closest = hit;
    }

    const end = closest
      ? closest.point
      : (wallHit ? wallHit.point : origin.clone().addScaledVector(direction, 95));

    this.addTracer(origin.clone().addScaledVector(direction, .65), end);

    if (!closest) {
      this.addSparks(end);
      return;
    }

    this.hits++;
    const killed = closest.enemy.takeDamage(this.player.damage, closest.head, this);
    this.addBlood(closest.point, closest.head);
    this.sfx.hit(closest.head);
    this.hud.hit(killed);
  }

  melee() {
    if (this.state !== 'playing') return;

    this.sfx.melee();
    this.input.vibrate(18);

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    let target = null;
    let bestDistance = 2.35;

    for (const enemy of this.enemies) {
      if (enemy.dead) continue;

      const to = enemy.root.position.clone().sub(this.player.position);
      to.y = 0;
      const distance = to.length();
      if (distance >= bestDistance) continue;

      to.normalize();
      const flatForward = forward.clone();
      flatForward.y = 0;
      flatForward.normalize();

      if (flatForward.dot(to) < .5) continue;
      target = enemy;
      bestDistance = distance;
    }

    if (target) {
      const point = target.root.position.clone();
      point.y += target.height * .55;
      const killed = target.takeDamage(110, false, this);
      this.addBlood(point, false);
      this.hud.hit(killed);
      this.hits++;
    }

    this.player.weapon.rotation.x = -.35;
    setTimeout(() => {
      if (this.player?.weapon) this.player.weapon.rotation.x = -.02;
    }, 150);
  }

  onEnemyKilled(enemy, headshot) {
    this.kills++;
    if (headshot) this.headshots++;

    this.combo = this.comboTimer > 0 ? Math.min(8, this.combo + 1) : 1;
    this.comboTimer = 3.2;

    const headBonus = headshot ? 75 : 0;
    this.score += (enemy.score + headBonus) * this.combo;

    this.hud.setScore(this.score);
    this.hud.setCombo(this.combo);

    if (headshot) this.hud.toast(`HEADSHOT · +${(enemy.score + headBonus) * this.combo}`);
    else if (this.combo >= 3) this.hud.toast(`${this.combo}x COMBO`);

    if (enemy.type === 'brute') {
      this.hud.banner('BRUTE DOWN', 'HOLD THE INTERSECTION', 2);
      this.input.vibrate([35, 30, 55]);
    }
  }

  addTracer(start, end) {
    const geometry = new THREE.BufferGeometry().setFromPoints([start, end]);
    const material = new THREE.LineBasicMaterial({
      color: 0xffe1a3,
      transparent: true,
      opacity: .92,
      blending: THREE.AdditiveBlending
    });
    const line = new THREE.Line(geometry, material);

    this.scene.add(line);
    this.effects.push({ type: 'fade', object: line, life: .055, max: .055 });
  }

  addBlood(point, headshot) {
    const count = headshot ? 22 : 13;
    const positions = new Float32Array(count * 3);
    const velocity = [];

    for (let i = 0; i < count; i++) {
      positions[i * 3] = point.x;
      positions[i * 3 + 1] = point.y;
      positions[i * 3 + 2] = point.z;
      velocity.push(new THREE.Vector3(rand(-2.8, 2.8), rand(.6, 3.5), rand(-2.8, 2.8)));
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const material = new THREE.PointsMaterial({
      color: 0x8c1010,
      size: headshot ? .13 : .1,
      transparent: true,
      opacity: .95,
      depthWrite: false
    });

    const points = new THREE.Points(geometry, material);
    this.scene.add(points);

    this.effects.push({
      type: 'particles',
      object: points,
      velocity,
      life: .55,
      max: .55
    });
  }

  addSparks(point) {
    if (point.distanceTo(this.camera.position) > 70) return;

    const count = 5;
    const positions = new Float32Array(count * 3);
    const velocity = [];

    for (let i = 0; i < count; i++) {
      positions[i * 3] = point.x;
      positions[i * 3 + 1] = point.y;
      positions[i * 3 + 2] = point.z;
      velocity.push(new THREE.Vector3(rand(-2, 2), rand(.5, 2.8), rand(-2, 2)));
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const material = new THREE.PointsMaterial({
      color: 0xffbd62,
      size: .07,
      transparent: true,
      opacity: .9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const points = new THREE.Points(geometry, material);
    this.scene.add(points);

    this.effects.push({
      type: 'particles',
      object: points,
      velocity,
      life: .22,
      max: .22
    });
  }

  updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      effect.life -= dt;

      if (effect.type === 'fade') {
        effect.object.material.opacity = Math.max(0, effect.life / effect.max);
      } else if (effect.type === 'particles') {
        const positions = effect.object.geometry.attributes.position.array;

        for (let j = 0; j < effect.velocity.length; j++) {
          const v = effect.velocity[j];
          v.y -= 8.5 * dt;

          positions[j * 3] += v.x * dt;
          positions[j * 3 + 1] = Math.max(.02, positions[j * 3 + 1] + v.y * dt);
          positions[j * 3 + 2] += v.z * dt;
        }

        effect.object.geometry.attributes.position.needsUpdate = true;
        effect.object.material.opacity = Math.max(0, effect.life / effect.max);
      }

      if (effect.life > 0) continue;

      effect.object.removeFromParent();
      effect.object.geometry?.dispose?.();
      effect.object.material?.dispose?.();
      this.effects.splice(i, 1);
    }
  }

  update(dt) {
    this.elapsed += dt;

    if (this.input.consumePause()) {
      this.pause();
      return;
    }

    this.player.update(dt, this.elapsed);
    this.world.update(dt, this.elapsed);

    for (const enemy of this.enemies) {
      enemy.update(dt, this.elapsed, this.player, this.world, this.enemies);
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].remove) continue;
      this.enemies[i].dispose();
      this.enemies.splice(i, 1);
    }

    this.updateWave(dt);
    this.updateEffects(dt);

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.hud.setCombo(1);
      }
    }

    this.hud.update(dt, {
      fps: this.fps,
      enemies: this.enemies.length,
      scale: this.renderScale
    });
  }

  pause() {
    if (this.state !== 'playing') return;

    this.state = 'paused';
    this.clock.stop();
    this.input.firing = false;

    this.hud.touch.classList.add('hide');
    document.querySelector('#screen-pause').classList.remove('hide');

    if (document.pointerLockElement) document.exitPointerLock();
  }

  resume() {
    if (this.state !== 'paused') return;

    this.state = 'playing';
    document.querySelector('#screen-pause').classList.add('hide');
    this.hud.touch.classList.toggle('hide', !this.input.touch);

    this.clock.start();
    this.clock.getDelta();

    if (!this.input.touch) this.host.requestPointerLock?.();
  }

  finish(won) {
    if (this.state === 'over') return;

    this.state = 'over';
    this.clock.stop();
    this.input.firing = false;
    this.hud.hide();

    if (document.pointerLockElement) document.exitPointerLock();

    document.querySelector('#over-title').textContent = won ? 'DISTRICT SECURED' : 'YOU DIED';
    document.querySelector('#over-tag').textContent = won ? 'YOU SURVIVED THE NIGHT' : 'DISTRICT 9 OVERRUN';
    document.querySelector('#s-wave').textContent = this.wave + 1;
    document.querySelector('#s-kills').textContent = this.kills;
    document.querySelector('#s-head').textContent = this.headshots;
    document.querySelector('#s-acc').textContent =
      `${this.shots ? Math.round(this.hits / this.shots * 100) : 0}%`;
    document.querySelector('#s-score').textContent = Math.round(this.score).toLocaleString('en-US');

    setTimeout(() => {
      document.querySelector('#screen-over').classList.remove('hide');
    }, 600);
  }

  quit() {
    this.state = 'menu';
    this.clock.stop();
    this.input.firing = false;
    this.hud.hide();

    document.querySelector('#screen-pause').classList.add('hide');
    document.querySelector('#screen-over').classList.add('hide');
    document.querySelector('#screen-menu').classList.remove('hide');

    if (document.pointerLockElement) document.exitPointerLock();
  }

  applyQuality() {
    if (!this.renderer) return;

    const quality = this.settings.quality;
    const baseScale = quality === 'high' ? 1 : quality === 'medium' ? .86 : .68;
    this.renderScale = baseScale;

    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.toneMappingExposure = quality === 'low' ? 1.12 : 1.04;

    if (this.bloom) {
      this.bloom.enabled = quality !== 'low';
      this.bloom.strength = quality === 'high' ? .42 : .27;
    }

    this.resize();
  }

  adaptiveQuality(dt) {
    this.frameCount++;
    this.frameTime += dt;
    this.perfCooldown -= dt;

    if (this.frameTime < 1) return;

    this.fps = this.frameCount / this.frameTime;
    this.frameCount = 0;
    this.frameTime = 0;

    if (this.perfCooldown > 0 || this.state !== 'playing') return;

    if (this.fps < 42 && this.renderScale > .56) {
      this.renderScale = Math.max(.56, this.renderScale - .08);
      this.perfCooldown = 4;
      this.resize();
    } else if (this.fps > 57) {
      const ceiling = this.settings.quality === 'high' ? 1 : this.settings.quality === 'medium' ? .86 : .68;
      if (this.renderScale < ceiling) {
        this.renderScale = Math.min(ceiling, this.renderScale + .04);
        this.perfCooldown = 5;
        this.resize();
      }
    }
  }

  render() {
    if (!this.scene || !this.camera) return;

    if (this.settings.quality !== 'low' && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  loop() {
    let dt = 0;

    if (this.state === 'playing') {
      dt = Math.min(.05, this.clock.getDelta());
      this.update(dt);
      this.adaptiveQuality(dt);
    }

    if (this.scene) this.render();
  }

  resize() {
    if (!this.renderer) return;

    const width = innerWidth;
    const height = innerHeight;
    const maxDpr = this.settings.quality === 'high' ? 1.7 : this.settings.quality === 'medium' ? 1.35 : 1;
    const dpr = Math.min(devicePixelRatio || 1, maxDpr) * this.renderScale;

    this.renderer.setPixelRatio(Math.max(.55, dpr));
    this.renderer.setSize(width, height, false);

    if (this.camera) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }

    if (this.composer) {
      this.composer.setPixelRatio(Math.max(.55, dpr));
      this.composer.setSize(width, height);
    }
  }

  saveSettings() {
    localStorage.setItem('nf-quality', this.settings.quality);
    localStorage.setItem('nf-assist', String(this.settings.aimAssist));
    localStorage.setItem('nf-sens', String(this.settings.sensitivity));
  }

  bindMenus() {
    document.querySelector('#btn-play').addEventListener('click', () => this.start());
    document.querySelector('#btn-retry').addEventListener('click', () => this.start());
    document.querySelector('#btn-resume').addEventListener('click', () => this.resume());
    document.querySelector('#btn-quit').addEventListener('click', () => this.quit());

    const qualityGroups = [
      document.querySelector('#opt-quality'),
      document.querySelector('#opt-quality2')
    ];

    for (const group of qualityGroups) {
      group.addEventListener('click', e => {
        const button = e.target.closest('button');
        if (!button) return;

        this.settings.quality = button.dataset.v;
        this.syncSegments(qualityGroups, this.settings.quality);
        this.saveSettings();
        this.applyQuality();
      });
    }

    const assist = document.querySelector('#opt-assist');
    assist.addEventListener('click', e => {
      const button = e.target.closest('button');
      if (!button) return;

      this.settings.aimAssist = Number(button.dataset.v);
      for (const b of assist.querySelectorAll('button')) {
        b.classList.toggle('sel', Number(b.dataset.v) === this.settings.aimAssist);
      }
      this.saveSettings();
    });

    const sens1 = document.querySelector('#opt-sens');
    const sens2 = document.querySelector('#opt-sens2');

    const setSensitivity = value => {
      this.settings.sensitivity = Number(value);
      sens1.value = value;
      sens2.value = value;
      this.saveSettings();
    };

    sens1.addEventListener('input', () => setSensitivity(sens1.value));
    sens2.addEventListener('input', () => setSensitivity(sens2.value));

    let debugTaps = 0;
    document.querySelector('.logo').addEventListener('click', () => {
      debugTaps++;
      if (debugTaps >= 5) {
        this.hud.showStats(this.hud.stats.classList.contains('hide'));
        debugTaps = 0;
      }
      setTimeout(() => { debugTaps = 0; }, 1600);
    });
  }

  syncSegments(groups, value) {
    for (const group of groups) {
      for (const button of group.querySelectorAll('button')) {
        button.classList.toggle('sel', button.dataset.v === value);
      }
    }
  }

  applyMenuValues() {
    const qualityGroups = [
      document.querySelector('#opt-quality'),
      document.querySelector('#opt-quality2')
    ];
    this.syncSegments(qualityGroups, this.settings.quality);

    const assist = document.querySelector('#opt-assist');
    for (const button of assist.querySelectorAll('button')) {
      button.classList.toggle('sel', Number(button.dataset.v) === this.settings.aimAssist);
    }

    document.querySelector('#opt-sens').value = this.settings.sensitivity;
    document.querySelector('#opt-sens2').value = this.settings.sensitivity;

    if (!this.input.touch) {
      document.querySelector('#menu-hint').textContent =
        'WASD to move · mouse to aim · click to fire · R reload · F melee';
      document.querySelector('#touch').classList.add('hide');
    }
  }

  async tryLandscape() {
    try {
      if (screen.orientation?.lock) await screen.orientation.lock('landscape');
    } catch {
      // Android manifest still locks the installed APK to landscape.
    }

    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    } catch {
      // Fullscreen requires user/browser permission; APK uses immersive mode natively.
    }
  }
}
