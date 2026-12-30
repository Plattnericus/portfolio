"use client";

import type { World } from "./world";

/** what the sections ask of the world; the loop eases towards it */
export const worldState = {
  morph: 0,
  /** set once the loader has handed over to the scroll path */
  flying: false,
  /** fullscreen overlays open on top; the world skips rendering while > 0 */
  covered: 0,
  /** extra camera roll in radians on top of the path (the `roll` secret) */
  roll: 0,
  /** how far the @ has built up as contact comes in, 0..1 (Contact); none of it before */
  atIn: 0,
  /** how far the @ has dissolved as the footer comes in, 0..1 (Contact) */
  atGone: 0,
  /** extra hyperspace push (the shell's `warp`), decays by itself */
  boost: 0,
  /** bursts requested by sections, x/y in 0..1 (y down) */
  pulses: [] as { x: number; y: number; strength: number }[],
};

export function pulse(x: number, y: number, strength = 1) {
  worldState.pulses.push({ x, y, strength });
}

/*
 * The world of the page now, if there is one. It comes and goes with the
 * home page (a visit to another page and back makes a new one), so ask for
 * it each time rather than keeping the first.
 */
let current: World | null = null;
let waiting: ((w: World) => void)[] = [];
/** this browser cannot draw the world (no WebGL, or building it threw) */
let failed = false;
let failing: (() => void)[] = [];

/*
 * The name printed in the hero (Hero.tsx) stands in for the wordmark
 * whenever the world cannot show it: no WebGL, a world that is late, a
 * graphics context the browser has taken away.
 */
let printed = false;
const printing = new Set<(on: boolean) => void>();

export function printName(on: boolean) {
  if (on === printed) return;
  printed = on;
  printing.forEach((f) => f(on));
}

/** calls back now and on every change */
export function onPrintName(fn: (on: boolean) => void): () => void {
  printing.add(fn);
  fn(printed);
  return () => {
    printing.delete(fn);
  };
}

/*
 * The world's very first frame makes the GPU build its pipelines, which
 * holds up everything on screen for a moment. It is drawn while nothing
 * moves: once the loader's letters have landed.
 */
let calm = false;
let calming: (() => void)[] = [];

export function setCalm(on: boolean) {
  calm = on;
  if (!on) return;
  const ready = calming;
  calming = [];
  ready.forEach((f) => f());
}

export function whenCalm(): Promise<void> {
  return calm ? Promise.resolve() : new Promise((res) => calming.push(res));
}

/** resolves with the world as soon as there is one */
export function whenWorld(): Promise<World> {
  return current ? Promise.resolve(current) : new Promise((res) => waiting.push(res));
}

/** the world once there is one, or null as soon as it is known there will be none */
export function worldOrNone(): Promise<World | null> {
  if (current) return Promise.resolve(current);
  if (failed) return Promise.resolve(null);
  return new Promise((res) => {
    waiting.push(res);
    failing.push(() => res(null));
  });
}

/** the world being shown, or null */
export function getWorld() {
  return current;
}

export function setWorld(w: World | null) {
  current = w;
  if (!w) return;
  failed = false;
  failing = [];
  printName(false);
  const ready = waiting;
  waiting = [];
  ready.forEach((res) => res(w));
}

/** there will be no world on this page: whoever waits for one goes on without */
export function failWorld() {
  if (current) return;
  failed = true;
  printName(true);
  const gone = failing;
  failing = [];
  gone.forEach((f) => f());
}

export function worldFailed() {
  return failed;
}
