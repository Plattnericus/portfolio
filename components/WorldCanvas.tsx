"use client";

import { useEffect, useRef } from "react";
import { bindPointer, prefersReducedMotion } from "@/lib/loop";
import { startLenis } from "@/lib/motion";
import { failWorld } from "@/lib/world/state";

/*
 * three.js and everything drawn with it come in a chunk of their own, asked
 * for as soon as this module runs: it downloads while the page starts, and
 * is evaluated in a task of its own instead of in the one that brings the
 * whole page to life.
 */
const loading = typeof window === "undefined" ? null : import("@/lib/world/run");

/**
 * The fixed canvas behind the page. The world on it (lib/world/run.ts)
 * comes as soon as its code is there; until then the loader covers it.
 */
export default function WorldCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    bindPointer();
    const reduced = prefersReducedMotion();
    const lenis = reduced ? null : startLenis();
    lenis?.stop();

    let stop: (() => void) | null = null;
    let disposed = false;
    (loading ?? import("@/lib/world/run"))
      .then(({ runWorld }) => {
        if (!disposed) stop = runWorld(canvas, reduced);
      })
      // the code could not be loaded (offline, a failed deploy): no world
      .catch(() => {
        if (!disposed) failWorld();
      });
    return () => {
      disposed = true;
      stop?.();
    };
  }, []);

  return <canvas ref={ref} className="world" aria-hidden="true" />;
}
