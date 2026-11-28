"use client";

/*
 * The window's size, read again only after a resize. Reading innerWidth or
 * innerHeight makes the browser bring style and layout up to date on the
 * spot, so a read in every frame costs a style pass (often a whole layout)
 * per frame on top of the one the frame does anyway.
 */
let w = 0;
let h = 0;
let stale = true;
let bound = false;

function read() {
  if (!bound && typeof window !== "undefined") {
    bound = true;
    window.addEventListener("resize", () => (stale = true), { passive: true, capture: true });
  }
  if (!stale) return;
  stale = false;
  w = window.innerWidth;
  h = window.innerHeight;
}

/** the window's inner width in css px */
export function viewW() {
  read();
  return w;
}

/** the window's inner height in css px */
export function viewH() {
  read();
  return h;
}
