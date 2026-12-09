import * as THREE from 'three';
import { clamp, damp, shortestAngle } from './mathx.js';

export class Player {
  constructor(camera, scene, input, world, hud, sfx, settings, callbacks, weaponAsset = null) {
    this.camera = camera;
    this.scene = scene;
    this.input = input;
    this.world = world;
    this.hud = hud;
    this.sfx = sfx;
    this.settings = settings;
    this.callbacks = callbacks;
    this.weaponAsset = weaponAsset;

    this.position = new THREE.Vector3(0, 1.72, 0);
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI;
    this.pitch = 0;

    this.maxHealth = 120;
    this.health = this.maxHealth;
    this.elapsed = 0;
    this.lastHurt = -100;

    this.magSize = 30;
    this.ammo = 30;
    this.reserve = 180;
    this.damage = 37;
    this.fireInterval = 60 / 690;
    this.fireCooldown = 0;
    this.reloadDuration = 1.55;
    this.reloadTime = 0;
    this.reloading = false;
    this.meleeCooldown = 0;

    this.recoil = 0;
    this.recoilTarget = 0;
    this.bob = 0;
    this.moving = false;
    this.disposables = [];

    this.buildWeapon();
    this.syncHUD();
  }

  buildWeapon() {
    this.weapon = new THREE.Group();
    this.camera.add(this.weapon);

    if (this.weaponAsset?.scene) {
      const model = this.weaponAsset.scene.clone(true);
      model.traverse(o => { if (o.isMesh) o.renderOrder = 2; });
      this.weapon.add(model);
    } else {
      const metal = new THREE.MeshStandardMaterial({
        color: 0x15191f,
        roughness: .32,
        metalness: .86
      });
      const dark = new THREE.MeshStandardMaterial({
        color: 0x25231f,
        roughness: .78,
        metalness: .15
      });
      this.disposables.push(metal, dark);

      const part = (geometry, material, x, y, z, rx = 0) => {
        this.disposables.push(geometry);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.rotation.x = rx;
        mesh.renderOrder = 2;
        this.weapon.add(mesh);
        return mesh;
      };

      part(new THREE.BoxGeometry(.12, .14, .9), metal, 0, 0, -.32);
      part(new THREE.BoxGeometry(.1, .08, .62), metal, 0, .09, -.31);
      part(new THREE.CylinderGeometry(.025, .025, .72, 10), metal, 0, .015, -.93, Math.PI / 2);
      part(new THREE.BoxGeometry(.09, .25, .15), dark, 0, -.16, -.2, .13);
      part(new THREE.BoxGeometry(.08, .22, .12), dark, 0, -.14, .06, -.28);
      part(new THREE.BoxGeometry(.045, .075, .075), metal, 0, .145, -.48);
      part(new THREE.BoxGeometry(.04, .055, .04), metal, 0, .13, -.9);
    }

    this.weapon.position.set(.24, -.25, -.48);
    this.weapon.rotation.set(-.02, -.025, 0);

    this.muzzle = new THREE.Group();
    this.muzzle.position.set(0, .015, -1.31);
    this.weapon.add(this.muzzle);

    this.muzzleLight = new THREE.PointLight(0xffc06d, 0, 8, 2);
    this.muzzle.add(this.muzzleLight);

    const flashMaterial = new THREE.SpriteMaterial({
      color: 0xffd08a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.disposables.push(flashMaterial);
    this.muzzleSprite = new THREE.Sprite(flashMaterial);
    this.muzzleSprite.scale.set(.55, .55, .55);
    this.muzzle.add(this.muzzleSprite);
  }

  update(dt, elapsed) {
    this.elapsed = elapsed;

    const look = this.input.consumeLook();
    const sensitivity = this.settings.sensitivity / 100;
    const touchMultiplier = this.input.touch ? .00175 : .00155;

    this.yaw -= look.x * touchMultiplier * sensitivity;
    this.pitch -= look.y * touchMultiplier * sensitivity;
    this.pitch = clamp(this.pitch, -1.12, 1.08);

    const aim = this.callbacks.getAimAssist?.();
    if (aim && this.settings.aimAssist > 0) {
      const firingIntent = this.input.firing || (this.input.autoFire && aim.autoEligible);
      const strength = this.settings.aimAssist === 2 ? 10 : 5.5;
      const factor = firingIntent ? 1 : .34;
      const alpha = 1 - Math.exp(-strength * factor * dt);

      // Use shortestAngle to prevent 360-degree camera snap across +-PI boundary
      this.yaw += shortestAngle(this.yaw, aim.yaw) * alpha;
      this.pitch = damp(this.pitch, aim.pitch, strength * factor, dt);
    }

    const move = this.input.movement();
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const targetSpeed = move.sprint ? 8.8 : 5.9;
    const targetX = (forwardX * move.y + rightX * move.x) * targetSpeed;
    const targetZ = (forwardZ * move.y + rightZ * move.x) * targetSpeed;

    this.velocity.x = damp(this.velocity.x, targetX, 10, dt);
    this.velocity.z = damp(this.velocity.z, targetZ, 10, dt);

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.world.resolve(this.position, .48);

    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.moving = horizontalSpeed > .35;
    this.bob += dt * horizontalSpeed * 1.75;

    this.fireCooldown -= dt;
    this.meleeCooldown -= dt;

    if (this.reloading) {
      this.reloadTime -= dt;
      const progress = 1 - Math.max(0, this.reloadTime) / this.reloadDuration;
      this.hud.setReloading(true, progress);

      if (this.reloadTime <= 0) this.finishReload();
    }

    if (this.input.consumeReload()) this.startReload();
    if (this.input.consumeMelee() && this.meleeCooldown <= 0) {
      this.meleeCooldown = .72;
      this.callbacks.melee?.();
    }

    const autoIntent = this.input.autoFire && aim?.autoEligible;
    if ((this.input.firing || autoIntent) && this.fireCooldown <= 0) {
      this.tryFire();
    }

    if (this.ammo <= 0 && this.reserve > 0 && !this.reloading) {
      this.startReload();
    }

    if (elapsed - this.lastHurt > 5 && this.health < this.maxHealth) {
      this.health = Math.min(this.maxHealth, this.health + dt * 5);
      this.hud.setHealth(this.health, this.maxHealth);
    }

    this.recoilTarget = damp(this.recoilTarget, 0, 18, dt);
    this.recoil = damp(this.recoil, this.recoilTarget, 28, dt);

    const bobScale = Math.min(1, horizontalSpeed / 6);
    const bobX = Math.sin(this.bob * .5) * .018 * bobScale;
    const bobY = Math.abs(Math.sin(this.bob)) * .025 * bobScale;

    this.camera.position.set(
      this.position.x,
      this.position.y + bobY - this.recoil * .33,
      this.position.z
    );
    this.camera.rotation.set(
      this.pitch + this.recoil,
      this.yaw,
      0,
      'YXZ'
    );

    this.weapon.position.x = .24 + bobX;
    this.weapon.position.y = -.25 - bobY - this.recoil * .85;
    this.weapon.position.z = -.48 + this.recoil * 1.2;
    this.weapon.rotation.z = -bobX * .9;

    this.muzzleLight.intensity *= Math.exp(-dt * 34);
    this.muzzleSprite.material.opacity *= Math.exp(-dt * 34);
    this.hud.setSpread(this.recoil > .025);
  }

  tryFire() {
    if (this.reloading) return;

    if (this.ammo <= 0) {
      this.sfx.empty();
      this.fireCooldown = .2;
      return;
    }

    this.ammo--;
    this.fireCooldown = this.fireInterval;
    this.recoilTarget = Math.min(.075, this.recoilTarget + .016);
    this.pitch += .004 + Math.random() * .006;
    this.yaw += (Math.random() - .5) * .0025;

    this.muzzleLight.intensity = 7;
    this.muzzleSprite.material.opacity = .95;
    this.muzzleSprite.material.rotation = Math.random() * Math.PI;

    this.sfx.shot();
    this.input.vibrate(7);
    this.syncHUD();
    this.callbacks.fire?.();
  }

  startReload() {
    if (this.reloading || this.ammo >= this.magSize || this.reserve <= 0) return;

    this.reloading = true;
    this.reloadTime = this.reloadDuration;
    this.hud.setReloading(true, 0);
    this.sfx.reload();
  }

  finishReload() {
    const required = this.magSize - this.ammo;
    const amount = Math.min(required, this.reserve);

    this.ammo += amount;
    this.reserve -= amount;
    this.reloading = false;
    this.reloadTime = 0;

    this.hud.setReloading(false);
    this.syncHUD();
  }

  hurt(amount) {
    if (this.health <= 0) return;

    this.health = Math.max(0, this.health - amount);
    // Sync with match elapsed clock so health regen always triggers reliably after 5s
    this.lastHurt = this.elapsed;
    this.hud.setHealth(this.health, this.maxHealth);
    this.hud.hurt(amount);
    this.sfx.hurt();
    this.input.vibrate([25, 35, 35]);

    if (this.health <= 0) this.callbacks.died?.();
  }

  shotRay() {
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3(0, 0, -1);

    this.camera.getWorldPosition(origin);
    direction.applyQuaternion(this.camera.quaternion);

    const spread = .0025 + this.recoil * .045;
    direction.x += (Math.random() - .5) * spread;
    direction.y += (Math.random() - .5) * spread;
    direction.z += (Math.random() - .5) * spread;
    direction.normalize();

    return { origin, direction };
  }

  syncHUD() {
    this.hud.setHealth(this.health, this.maxHealth);
    this.hud.setAmmo(this.ammo, this.reserve);
  }

  dispose() {
    for (const d of this.disposables) {
      try { d.dispose?.(); } catch (_) {}
    }
    this.disposables.length = 0;
    this.weapon.removeFromParent();
  }
}
