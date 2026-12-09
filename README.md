# Nightfall — Mobile Zombie Survival (Fixed Edition)

Mobile-first Three.js zombie survival shooter packaged for Android with Capacitor 6 and automated GitHub Actions APK builds.

## Fixes Included
- Fixed GitHub Actions CI (`npm install` without missing lockfile + automatic upload to GitHub Releases to bypass 500 MB artifact quota).
- Fixed health regeneration clock mismatch (`elapsed` vs `performance.now()`).
- Fixed aim-assist 360-degree camera snap across `+-PI` using `shortestAngle()`.
- Added world wall/building/car raycast blocking so bullets and aim-assist cannot go through solid cover.
- Fixed replay memory leaks (`World.dispose()`, `Enemy.dispose()`, `Player.dispose()`, `EffectComposer.dispose()`).
- Wired optional `public/models/weapon.glb` support into `Player`.

## Download APK
Push to `main` and download `Nightfall-debug.apk` directly from **Releases -> Nightfall Latest APK**.
