export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = arr => arr[(Math.random() * arr.length) | 0];
// frame-rate independent smoothing
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export function shortestAngle(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Ray vs vertical capsule-ish cylinder. Returns t or -1. rd must be normalized. */
export function rayCylinder(ro, rd, cx, cz, baseY, height, radius) {
  const ox = ro.x - cx, oz = ro.z - cz;
  const a = rd.x * rd.x + rd.z * rd.z;
  if (a < 1e-7) return -1;
  const b = 2 * (ox * rd.x + oz * rd.z);
  const c = ox * ox + oz * oz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / (2 * a);
  if (t < 0) t = (-b + sq) / (2 * a);
  if (t < 0) return -1;
  const y = ro.y + rd.y * t;
  if (y < baseY || y > baseY + height) return -1;
  return t;
}

/** Ray vs sphere. rd must be normalized. Returns t or -1. */
export function raySphere(ro, rd, cx, cy, cz, radius) {
  const ox = ro.x - cx, oy = ro.y - cy, oz = ro.z - cz;
  const b = 2 * (ox * rd.x + oy * rd.y + oz * rd.z);
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / 2;
  if (t < 0) t = (-b + sq) / 2;
  return t < 0 ? -1 : t;
}

/** Ray vs axis-aligned bounding box. Returns entry t or -1. */
export function rayAABB(ro, rd, minX, maxX, minY, maxY, minZ, maxZ) {
  let tmin = -Infinity;
  let tmax = Infinity;

  if (Math.abs(rd.x) < 1e-8) {
    if (ro.x < minX || ro.x > maxX) return -1;
  } else {
    let t1 = (minX - ro.x) / rd.x;
    let t2 = (maxX - ro.x) / rd.x;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
  }

  if (Math.abs(rd.y) < 1e-8) {
    if (ro.y < minY || ro.y > maxY) return -1;
  } else {
    let t1 = (minY - ro.y) / rd.y;
    let t2 = (maxY - ro.y) / rd.y;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
  }

  if (Math.abs(rd.z) < 1e-8) {
    if (ro.z < minZ || ro.z > maxZ) return -1;
  } else {
    let t1 = (minZ - ro.z) / rd.z;
    let t2 = (maxZ - ro.z) / rd.z;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
  }

  if (tmax < 0 || tmin > tmax) return -1;
  return tmin >= 0 ? tmin : tmax;
}
