"use client";

import { nextFrame } from "./yield";

/** next/font exposes each family as a CSS variable on <html>; canvas and GL
    code need the resolved family string to draw with the same faces. */
export type FontRole = "mono" | "display";

const cache = new Map<FontRole, string>();

export function family(role: FontRole): string {
  const hit = cache.get(role);
  if (hit) return hit;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(`--font-${role}`)
    .trim();
  const resolved = value || "monospace";
  cache.set(role, resolved);
  return resolved;
}

/** a line that hangs must not keep the headlines away: past this they are drawn in the fallback, ms */
const FONT_WAIT_MS = 4000;

let loaded: Promise<void> | null = null;
let ready: Promise<void> | null = null;
let here = false;
let late = false;

/** resolves once the fonts are really there, or have failed for good */
export function fontsLoaded(): Promise<void> {
  if (loaded) return loaded;
  loaded = Promise.all([
    document.fonts.load(`400 16px ${family("mono")}`),
    document.fonts.load(`600 16px ${family("mono")}`),
    document.fonts.load(`900 100px ${family("display")}`),
    document.fonts.load(`700 100px ${family("display")}`),
  ])
    .then(() => document.fonts.ready)
    .then(() => undefined)
    .catch(() => undefined)
    .then(() => {
      here = true;
    });
  return loaded;
}

/** the last in line for its turn (see fontsReady) */
let turn: Promise<void> = Promise.resolve();

/**
 * Resolves once the fonts are there, or have had their time. Everybody who
 * asks gets a frame of their own, in the order they asked: a dozen headlines
 * all setting up in the moment the fonts arrive made the loader stutter.
 */
export function fontsReady(): Promise<void> {
  ready ??= Promise.race([
    fontsLoaded(),
    new Promise<void>((res) =>
      setTimeout(() => {
        late = !here;
        res();
      }, FONT_WAIT_MS),
    ),
  ]);
  turn = Promise.all([ready, turn]).then(nextFrame);
  return turn;
}

/** calls back when fonts that missed their time come after all, to draw again with them */
export function onLateFonts(fn: () => void): () => void {
  if (!late || here) return () => {};
  let on = true;
  void fontsLoaded().then(() => on && fn());
  return () => {
    on = false;
  };
}
