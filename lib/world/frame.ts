/*
 * How the camera frames the page on screens of any shape. Plain numbers,
 * no three.js: the loader needs these before the world (and three.js) has
 * loaded.
 */

const degToRad = (d: number) => (d * Math.PI) / 180;

/** on narrow screens the view widens up to this much, then the camera backs off */
export const MAX_FOV_FIT = 1.9;

export function fovFit(aspect: number) {
  return Math.min(Math.max(1, 1.5 / aspect), MAX_FOV_FIT);
}

/** how much further away framing shots sit on narrow screens (1 on desktop) */
export function frameScale(aspect = window.innerWidth / window.innerHeight) {
  return Math.max(1, 1.5 / aspect) / fovFit(aspect);
}

/**
 * How far the start camera stands from the wordmark. On wide screens the
 * framing of the desktop layout; on narrow ones as close as lets the word
 * fill about 92 % of the width, so it is never a thin strip on a phone.
 * `span` is the wordmark's width in world units (from its letter centres).
 */
export function heroDistance(span: number, aspect = window.innerWidth / window.innerHeight) {
  const k = frameScale(aspect);
  const wide = 8.4 * k * (k > 1.01 ? 1.15 : 1);
  if (aspect >= 1) return wide;
  const tan = Math.tan(degToRad(25)) * fovFit(aspect);
  const fill = span / 0.92 / (2 * tan * aspect);
  return Math.min(wide, Math.max(6, fill));
}

/** the wordmark's width in world units, from its letter centres */
export function wordSpan(centers: number[]) {
  if (centers.length < 2) return 10;
  const step = (centers[centers.length - 1] - centers[0]) / (centers.length - 1);
  return centers[centers.length - 1] - centers[0] + step * 0.9;
}

