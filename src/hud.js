export class HUD {
  constructor() {
    this.hud = document.querySelector('#hud');
    this.touch = document.querySelector('#touch');
    this.bannerNode = document.querySelector('#banner');
    this.toastNode = document.querySelector('#toast');
    this.damageNode = document.querySelector('#fx-damage');

    this.wave = document.querySelector('#v-wave');
    this.enemies = document.querySelector('#v-enemies');
    this.score = document.querySelector('#v-score');
    this.comboWrap = document.querySelector('#v-combo-wrap');
    this.combo = document.querySelector('#v-combo');

    this.health = document.querySelector('#v-health');
    this.healthFill = document.querySelector('#health-fill');
    this.ammo = document.querySelector('#v-ammo');
    this.reserve = document.querySelector('#v-reserve');
    this.reload = document.querySelector('#v-reload');
    this.reloadFill = document.querySelector('#reload-fill');

    this.crosshair = document.querySelector('#crosshair');
    this.hitmarker = document.querySelector('#hitmarker');
    this.stats = document.querySelector('#stats');

    this.bannerTimer = 0;
    this.toastTimer = 0;
    this.damageTimer = 0;
  }

  show(touchEnabled) {
    this.hud.classList.remove('hide');
    this.touch.classList.toggle('hide', !touchEnabled);
  }

  hide() {
    this.hud.classList.add('hide');
    this.touch.classList.add('hide');
  }

  setHealth(value, max) {
    const percentage = Math.max(0, value / max);
    this.health.textContent = Math.ceil(value);
    this.healthFill.style.width = `${percentage * 100}%`;

    if (percentage < .3) {
      this.healthFill.style.background = 'linear-gradient(90deg,#5b0909,#c51f1f)';
    } else {
      this.healthFill.style.background = '';
    }
  }

  setAmmo(ammo, reserve) {
    this.ammo.textContent = ammo;
    this.reserve.textContent = reserve;
  }

  setWave(value) {
    this.wave.textContent = value;
  }

  setEnemies(value) {
    this.enemies.textContent = value;
  }

  setScore(value) {
    this.score.textContent = Math.round(value).toLocaleString('en-US');
  }

  setCombo(value) {
    this.comboWrap.classList.toggle('hide', value <= 1);
    this.combo.textContent = `x${value}`;
  }

  setReloading(active, progress = 0) {
    this.reload.classList.toggle('hide', !active);
    this.reloadFill.style.width = `${Math.max(0, Math.min(1, progress)) * 100}%`;
  }

  setLocked(active) {
    this.crosshair.classList.toggle('locked', active);
  }

  setSpread(active) {
    this.crosshair.classList.toggle('spread', active);
  }

  hit(kill = false) {
    this.hitmarker.classList.remove('show', 'kill');
    void this.hitmarker.offsetWidth;
    this.hitmarker.classList.toggle('kill', kill);
    this.hitmarker.classList.add('show');
  }

  hurt(amount) {
    this.damageTimer = .23;
    this.damageNode.style.opacity = String(Math.min(.9, .28 + amount / 45));
  }

  banner(big, sub = '', duration = 2.2) {
    document.querySelector('#banner-big').textContent = big;
    document.querySelector('#banner-sub').textContent = sub;
    this.bannerNode.style.opacity = '1';
    this.bannerTimer = duration;
  }

  toast(text, duration = 1.2) {
    this.toastNode.textContent = text;
    this.toastNode.style.opacity = '1';
    this.toastTimer = duration;
  }

  showStats(active) {
    this.stats.classList.toggle('hide', !active);
  }

  update(dt, perf = null) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerNode.style.opacity = '0';
    }

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastNode.style.opacity = '0';
    }

    if (this.damageTimer > 0) {
      this.damageTimer -= dt;
      if (this.damageTimer <= 0) this.damageNode.style.opacity = '0';
    }

    if (perf && !this.stats.classList.contains('hide')) {
      this.stats.textContent =
        `${perf.fps.toFixed(0)} FPS\n${perf.enemies} enemies\n${perf.scale.toFixed(2)} render scale`;
    }
  }
}
