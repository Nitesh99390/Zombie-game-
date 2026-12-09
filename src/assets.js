import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

const BASE = import.meta.env.BASE_URL || './';

export const CLIP_KEYS = {
  idle: ['idle', 'tpose', 'stand'],
  walk: ['walk', 'zombiewalk', 'shamble'],
  run: ['run', 'sprint', 'jog'],
  attack: ['attack', 'punch', 'bite', 'swipe', 'hit'],
  death: ['death', 'die', 'dead', 'fall']
};

export function findClip(clips, keys) {
  for (const key of keys) {
    const c = clips.find(c => c.name.toLowerCase().replace(/[\s_|]/g, '').includes(key));
    if (c) return c;
  }
  return null;
}

export function resolveClips(clips) {
  const out = {};
  for (const [role, keys] of Object.entries(CLIP_KEYS)) out[role] = findClip(clips, keys);
  if (!out.walk) out.walk = out.run || out.idle || clips[0] || null;
  if (!out.run) out.run = out.walk;
  if (!out.idle) out.idle = out.walk;
  return out;
}

export async function loadAssets(onProgress) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_u, loaded, total) => onProgress(total ? loaded / total : 0);

  const loader = new GLTFLoader(manager);
  const draco = new DRACOLoader();
  draco.setDecoderPath(BASE + 'draco/');
  loader.setDRACOLoader(draco);

  const wanted = [
    { key: 'zombie', file: 'models/zombie.glb' },
    { key: 'runner', file: 'models/runner.glb' },
    { key: 'weapon', file: 'models/weapon.glb' }
  ];

  const out = { zombie: null, runner: null, weapon: null, failed: [] };

  await Promise.all(wanted.map(w => new Promise(resolve => {
    loader.load(
      BASE + w.file,
      gltf => {
        gltf.scene.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = false;
          o.frustumCulled = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(m => {
            if (!m) return;
            m.roughness = Math.min(1, (m.roughness ?? 0.8) + 0.18);
            m.metalness = Math.min(1, m.metalness ?? 0.05);
            if (m.map) m.map.anisotropy = 4;
          });
        });
        out[w.key] = { scene: gltf.scene, clips: gltf.animations || [] };
        resolve();
      },
      undefined,
      () => { out.failed.push(w.file); resolve(); }
    );
  })));

  draco.dispose();
  return out;
}
