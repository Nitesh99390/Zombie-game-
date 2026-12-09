import { clamp } from './mathx.js';

export class Input {
  constructor() {
    this.touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;

    this.moveX = 0;
    this.moveY = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.firing = false;
    this.autoFire = true;
    this.reloadPressed = false;
    this.meleePressed = false;
    this.pausePressed = false;

    this.keys = new Set();
    this.movePointer = null;
    this.lookPointer = null;
    this.lookLastX = 0;
    this.lookLastY = 0;
    this.stickOriginX = 0;
    this.stickOriginY = 0;

    this.stick = document.querySelector('#stick');
    this.stickNub = document.querySelector('#stick-nub');
    this.stickZone = document.querySelector('#stick-zone');
    this.lookZone = document.querySelector('#look-zone');
    this.fireButton = document.querySelector('#btn-fire');

    this.bind();
  }

  bind() {
    window.addEventListener('keydown', e => {
      this.keys.add(e.key.toLowerCase());
      if (e.key.toLowerCase() === 'r') this.reloadPressed = true;
      if (e.key.toLowerCase() === 'f') this.meleePressed = true;
      if (e.key === 'Escape') this.pausePressed = true;
    });

    window.addEventListener('keyup', e => {
      this.keys.delete(e.key.toLowerCase());
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.firing = false;
      this.resetStick();
    });

    this.stickZone.addEventListener('pointerdown', e => {
      if (this.movePointer !== null) return;
      e.preventDefault();

      this.movePointer = e.pointerId;
      this.stickOriginX = e.clientX;
      this.stickOriginY = e.clientY;

      this.stick.style.left = `${e.clientX}px`;
      this.stick.style.top = `${e.clientY}px`;
      this.stick.classList.remove('hide');
      this.stickZone.setPointerCapture(e.pointerId);
      this.updateStick(e.clientX, e.clientY);
    });

    this.stickZone.addEventListener('pointermove', e => {
      if (e.pointerId !== this.movePointer) return;
      e.preventDefault();
      this.updateStick(e.clientX, e.clientY);
    });

    const releaseStick = e => {
      if (e.pointerId !== this.movePointer) return;
      this.resetStick();
    };

    this.stickZone.addEventListener('pointerup', releaseStick);
    this.stickZone.addEventListener('pointercancel', releaseStick);
    this.stickZone.addEventListener('lostpointercapture', releaseStick);

    this.lookZone.addEventListener('pointerdown', e => {
      if (this.lookPointer !== null) return;
      e.preventDefault();

      this.lookPointer = e.pointerId;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.lookZone.setPointerCapture(e.pointerId);
    });

    this.lookZone.addEventListener('pointermove', e => {
      if (e.pointerId !== this.lookPointer) return;
      e.preventDefault();

      const dx = clamp(e.clientX - this.lookLastX, -55, 55);
      const dy = clamp(e.clientY - this.lookLastY, -55, 55);

      this.lookX += dx;
      this.lookY += dy;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
    });

    const releaseLook = e => {
      if (e.pointerId !== this.lookPointer) return;
      this.lookPointer = null;
    };

    this.lookZone.addEventListener('pointerup', releaseLook);
    this.lookZone.addEventListener('pointercancel', releaseLook);
    this.lookZone.addEventListener('lostpointercapture', releaseLook);

    this.fireButton.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.fireButton.setPointerCapture(e.pointerId);
      this.fireButton.classList.add('down');
      this.firing = true;
    });

    const releaseFire = () => {
      this.fireButton.classList.remove('down');
      this.firing = false;
    };

    this.fireButton.addEventListener('pointerup', releaseFire);
    this.fireButton.addEventListener('pointercancel', releaseFire);
    this.fireButton.addEventListener('lostpointercapture', releaseFire);

    document.querySelector('#btn-reload').addEventListener('pointerdown', e => {
      e.preventDefault();
      this.reloadPressed = true;
    });

    document.querySelector('#btn-melee').addEventListener('pointerdown', e => {
      e.preventDefault();
      this.meleePressed = true;
    });

    const auto = document.querySelector('#btn-auto');
    auto.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.autoFire = !this.autoFire;
      auto.classList.toggle('on', this.autoFire);
      auto.textContent = this.autoFire ? 'AUTO' : 'MAN';
      this.vibrate(16);
    });

    document.querySelector('#btn-pause').addEventListener('click', () => {
      this.pausePressed = true;
    });

    if (!this.touch) {
      const canvasHost = document.querySelector('#app');

      canvasHost.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        if (document.pointerLockElement !== canvasHost) {
          canvasHost.requestPointerLock?.();
          return;
        }
        this.firing = true;
      });

      window.addEventListener('mouseup', e => {
        if (e.button === 0) this.firing = false;
      });

      window.addEventListener('mousemove', e => {
        if (document.pointerLockElement !== canvasHost) return;
        this.lookX += e.movementX;
        this.lookY += e.movementY;
      });

      window.addEventListener('contextmenu', e => e.preventDefault());
    }
  }

  updateStick(x, y) {
    const max = 48;
    let dx = x - this.stickOriginX;
    let dy = y - this.stickOriginY;
    const distance = Math.hypot(dx, dy);

    if (distance > max) {
      dx = dx / distance * max;
      dy = dy / distance * max;
    }

    const dead = .12;
    let nx = dx / max;
    let ny = dy / max;
    const magnitude = Math.hypot(nx, ny);

    if (magnitude < dead) {
      nx = 0;
      ny = 0;
    } else {
      const scaled = (magnitude - dead) / (1 - dead);
      nx = nx / magnitude * scaled;
      ny = ny / magnitude * scaled;
    }

    this.moveX = nx;
    this.moveY = -ny;
    this.stickNub.style.transform = `translate(${dx}px,${dy}px)`;
    this.stick.classList.toggle('sprint', magnitude > .88);
  }

  resetStick() {
    this.movePointer = null;
    this.moveX = 0;
    this.moveY = 0;
    this.stick.classList.add('hide');
    this.stick.classList.remove('sprint');
    this.stickNub.style.transform = 'translate(0,0)';
  }

  movement() {
    let x = this.moveX;
    let y = this.moveY;

    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y -= 1;

    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }

    return {
      x,
      y,
      sprint: this.keys.has('shift') || Math.hypot(this.moveX, this.moveY) > .88
    };
  }

  consumeLook() {
    const value = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return value;
  }

  consumeReload() {
    const pressed = this.reloadPressed;
    this.reloadPressed = false;
    return pressed;
  }

  consumeMelee() {
    const pressed = this.meleePressed;
    this.meleePressed = false;
    return pressed;
  }

  consumePause() {
    const pressed = this.pausePressed;
    this.pausePressed = false;
    return pressed;
  }

  vibrate(pattern) {
    if (this.touch && navigator.vibrate) navigator.vibrate(pattern);
  }
}
