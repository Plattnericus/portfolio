"use client";

import { gsap } from "gsap";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { prefersReducedMotion } from "@/lib/loop";
import { getLenis } from "@/lib/motion";
import { store } from "@/lib/store";
import { heroDistance, wordSpan } from "@/lib/world/frame";
import { Z } from "@/lib/world/shaders";
import { printName, setCalm, worldFailed, worldOrNone, worldState } from "@/lib/world/state";
import type { Letter, World } from "@/lib/world/world";

/** the start camera, the same as the first key of the camera path (lib/world/path.ts) */
const heroZ = (world: World) => heroDistance(wordSpan(world.text?.centers ?? []));

/** a letter's art has two rows more than the letter itself fills */
const PAD_ROWS = 2;

/*
 * Timing, as on lenis.dev (keep in step with .loader in globals.css): the
 * letters rise from the first paint (100 ms delay, 35 ms stagger, 850 ms),
 * the last lands at about 1.13 s. The way out takes 0.72 s on an expo out
 * curve; the lower letters start 45 ms after the curtain. FLIGHT_MS is the
 * .loader-slot transition.
 */
const EXIT_EARLIEST_MS = 1130;
const MERGE_DELAY_MS = 45;
const FLIGHT_MS = 720;
const EXIT_MS = MERGE_DELAY_MS + FLIGHT_MS + 40;
/** the page's own load event is waited for this long after the first paint at most */
const PAGE_WAIT_MS = 3000;
/**
 * The world gets this long, counted from when this script runs (on a slow
 * line that is many seconds after the first paint, so it must not count
 * from there). A phone compiling the shaders may need a few seconds. Past
 * this the page opens with the name printed in the hero, and the world's
 * builds up in its place as soon as it is there.
 */
const WORLD_WAIT_MS = 4000;
/** how long the name takes to build up when the world only comes after the curtain */
const LATE_MS = 900;
/** the front face of the wordmark (it is extruded 0.34 either side of Z.text) */
const FRONT = Z.text + 0.34;

/** lenis' curve, cubic-bezier(0.19, 1, 0.22, 1), the same the CSS uses */
function expoOut(x: number) {
  const [x1, y1, x2, y2] = [0.19, 1, 0.22, 1];
  let lo = 0;
  let hi = 1;
  let t = x;
  for (let k = 0; k < 24; k++) {
    t = (lo + hi) / 2;
    const bx = 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
    if (bx < x) lo = t;
    else hi = t;
  }
  return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
}

/** a letter on screen: its middle and the height of the letter itself, css px */
type Spot = { x: number; y: number; h: number };

/** where a printed letter (its <pre>, `rows` lines of art) stands */
function spotOf(pre: Element | null | undefined, rows: number): Spot | null {
  const r = pre?.getBoundingClientRect();
  if (!r || !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: (r.height * (rows - PAD_ROWS)) / rows };
}

const moveTo = (from: Spot, to: Spot) =>
  `translate3d(${(to.x - from.x).toFixed(1)}px, ${(to.y - from.y).toFixed(1)}px, 0) scale(${(to.h / from.h).toFixed(3)})`;

function Stage({ art: letters }: { art: string[] }) {
  return (
    <div className="loader-stage" style={{ "--n": letters.length } as CSSProperties}>
      {letters.map((art, i) => (
        <span
          key={i}
          className={`loader-slot${i % 2 ? " is-low" : ""}`}
          style={{ "--col": i + 1, "--row": i % 2 ? 2 : 1 } as CSSProperties}
        >
          <pre className="loader-glyph" style={{ "--i": i + 1 } as CSSProperties}>
            {art}
          </pre>
        </span>
      ))}
    </div>
  );
}

/**
 * The way in, as on the very first plattnericus.dev and on lenis.dev, drawn
 * in characters. On a black curtain the letters of the name rise out of
 * their slots one after another in a zigzag over two rows, in orange. Under
 * the curtain the real 3D wordmark waits with its letters in exactly those
 * places. The curtain shoots up, and as its edge passes each letter turns
 * from the orange print into the 3D one, while every letter, on both, flies
 * into line in the same motion, the lower two rising. What lands is simply
 * the wordmark: nothing to hand over, nothing to fade.
 *
 * It waits for the fonts and the world, never for the project films, and
 * it never leaves the name behind: while a world is late, and in a browser
 * without one, the printed name stands in the hero, and a world that comes
 * after all builds the name up cell by cell in its place. A tab opened in the background plays the way
 * in when it is first looked at.
 */
export default function Loader({ art }: { art: string[] }) {
  const root = useRef<HTMLDivElement>(null);
  const rows = art[0]?.split("\n").length ?? 23;
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduced = prefersReducedMotion();
    const skip = new URLSearchParams(window.location.search).has("skip");
    /** no way in at all: the page is simply there */
    const instant = reduced || skip;
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => {
      const t = window.setTimeout(fn, Math.max(0, ms));
      timers.push(t);
      return t;
    };
    /** the world, once it is there */
    let world: World | null = null;
    // the letters rise first; the world draws its first frame after that
    setCalm(instant);
    if (!worldFailed()) printName(false);
    let exiting = false;
    let disposed = false;
    const ready = { world: false, page: document.readyState === "complete", early: false, waited: false };
    /** something moving on the clock of the frames (the flight, the late build) */
    let step: (() => void) | null = null;
    const stopStep = () => {
      if (step) gsap.ticker.remove(step);
      step = null;
    };
    const run = (fn: () => void) => {
      stopStep();
      step = fn;
      // first thing in the frame, before the world draws
      gsap.ticker.add(fn, false, true);
    };

    const fly = () => {
      worldState.flying = true;
      getLenis()?.start();
    };

    // behind the closed curtain the world has nothing to show: once it has
    // drawn a couple of frames (so everything is compiled), it rests
    let resting = false;
    const rest = (on: boolean) => {
      if (on === resting) return;
      resting = on;
      worldState.covered = Math.max(0, worldState.covered + (on ? 1 : -1));
    };

    /** the world at the start of the flight: hero camera, nothing left over */
    const pose = (w: World) => {
      w.digits = null;
      w.fx.implode = 0;
      if (worldState.flying) return;
      w.pose.pos.set(0, 0.1, heroZ(w));
      w.pose.target.set(0, 0, 0);
      w.pose.fov = 50;
      w.pose.roll = 0;
    };

    /*
     * Where every printed letter flies to, and, with a world, where each
     * letter of the wordmark has to start so it sits exactly behind its
     * printed letter on the curtain (world offset and scale). Without a
     * world the letters fly onto the printed name in the hero.
     */
    const plan = () => {
      const slots = Array.from(el.querySelectorAll<HTMLElement>(".loader-slot"));
      const from = slots.map((slot) => spotOf(slot.querySelector("pre"), rows));
      const moves: (string | null)[] = slots.map(() => null);
      const start: Letter[] = [];
      const w = world;
      const text = w?.text;
      if (w && text) {
        from.forEach((at, i) => {
          const cx = text.centers[i];
          if (!at || cx === undefined) return;
          const mid = w.project(cx, 0, FRONT);
          const top = w.project(cx, text.height / 2, FRONT);
          const bottom = w.project(cx, -text.height / 2, FRONT);
          const to = w.unproject(at.x, at.y, FRONT);
          if (!mid || !top || !bottom || !to) return;
          const h = bottom.y - top.y;
          if (!(h > 0)) return;
          start[i] = { x: to.x - cx, y: to.y, s: at.h / h };
          moves[i] = moveTo(at, { x: mid.x, y: mid.y, h });
        });
      } else {
        const print = document.querySelectorAll(".hero-word pre");
        from.forEach((at, i) => {
          const to = spotOf(print[i], rows);
          if (at && to) moves[i] = moveTo(at, to);
        });
      }
      return { slots, start, moves };
    };

    /*
     * The wordmark's letters, from where they start to their own place. The
     * printed letters move on the compositor; these follow the clock of that
     * very transition, so the two can never drift apart.
     */
    const fly3d = (w: World, start: Letter[], slot: HTMLElement | undefined) => {
      const css = slot?.getAnimations().find((a) => a.effect?.getTiming().duration === FLIGHT_MS);
      const t0 = performance.now();
      run(() => {
        const t = typeof css?.currentTime === "number" ? css.currentTime : performance.now() - t0;
        const k = expoOut(Math.min(1, Math.max(0, t / FLIGHT_MS)));
        w.letters = start.map((l) => ({ x: l.x * (1 - k), y: l.y * (1 - k), s: l.s + (1 - l.s) * k }));
        // (a transition cut short, its element removed, falls back on the clock)
        if (k >= 1 || css?.playState === "finished") {
          w.letters = null;
          stopStep();
        }
      });
    };

    /*
     * The world came after the curtain had gone (a slow phone, a slow line):
     * the name builds up where it stands, cell by cell, the lower ones
     * first, as the @ does. Off the top of the page it is simply there.
     */
    const arrive = (w: World) => {
      w.letters = null;
      w.hideText = false;
      const y = getLenis()?.scroll ?? window.scrollY;
      // without a GPU every frame of it would cost the main thread
      if (reduced || w.software || document.hidden || y > window.innerHeight * 0.3) {
        w.textIn = 1;
        return;
      }
      w.textIn = 0;
      const t0 = performance.now();
      run(() => {
        const k = Math.min(1, (performance.now() - t0) / LATE_MS);
        w.textIn = 1 - Math.pow(1 - k, 3);
        if (k >= 1) {
          w.textIn = 1;
          stopStep();
        }
      });
    };

    const exit = () => {
      if (exiting || disposed) return;
      exiting = true;
      // whatever moved behind the curtain, the flight starts at the top
      if (window.scrollY) window.scrollTo(0, 0);
      getLenis()?.scrollTo(0, { immediate: true, force: true });
      const w = world;
      if (w) pose(w);
      const p = plan();
      if (w) {
        // the wordmark appears behind the printed letters, in their places;
        // without a GPU every frame of that flight would cost the page its
        // main thread, so there it simply waits in its own place
        w.letters = !w.software && p.start.length ? p.start : null;
        w.textIn = 1;
        w.hideText = false;
      }
      rest(false);
      el.classList.add("is-out");
      later(() => {
        p.slots.forEach((slot, i) => {
          const m = p.moves[i];
          if (m) slot.style.transform = m;
        });
        if (w && w.letters) fly3d(w, p.start, p.slots[0]);
      }, MERGE_DELAY_MS);
      // the copy of the page comes in while the name settles
      later(() => store.set({ intro: true }), 300);
      later(() => {
        fly();
        setGone(true);
        store.set({ settled: true });
      }, EXIT_MS);
    };

    /** the curtain lifts once the letters have landed, the tab is seen, the page has loaded and the world is there (or has had its time) */
    const maybe = () => {
      if (instant || exiting || disposed || document.hidden) return;
      if (ready.early && ready.page && (ready.world || ready.waited)) exit();
    };

    /** the page without a way in, once the world is there or has had its time */
    let opened = false;
    const open = () => {
      if (opened || disposed) return;
      opened = true;
      fly();
      store.set({ intro: true, settled: true });
      setGone(true);
    };

    (async () => {
      const w = await worldOrNone();
      if (disposed) return;
      if (!w) {
        // no world in this browser: the hero prints the name instead
        ready.world = true;
        if (instant) return open();
        // the printed name has to be laid out before the letters can fly onto it
        requestAnimationFrame(() => requestAnimationFrame(maybe));
        return;
      }
      world = w;
      pose(w);
      if (instant) {
        w.hideText = false;
        w.textIn = 1;
        open();
        return;
      }
      if (exiting) {
        // the curtain went without it
        arrive(w);
        return;
      }
      // the wordmark waits out of sight until the curtain lifts
      w.hideText = true;
      ready.world = true;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!exiting && !disposed) rest(true);
        }),
      );
      maybe();
    })();

    const cleanup = () => {
      disposed = true;
      stopStep();
      rest(false);
      setCalm(true);
      if (world) {
        world.hideText = false;
        world.letters = null;
        world.textIn = 1;
      }
      timers.forEach((t) => window.clearTimeout(t));
    };
    if (instant) {
      later(() => {
        if (!world) printName(true);
        open();
      }, WORLD_WAIT_MS);
      return cleanup;
    }

    // anchor on the rise itself: on a fresh load that is the first paint
    const glyphs = () => Array.from(el.querySelectorAll<HTMLElement>(".loader-curtain .loader-glyph"));
    const rise = glyphs()[0]?.getAnimations?.()[0];
    const anchor = rise && typeof rise.startTime === "number" ? rise.startTime : performance.now();
    const since = Math.max(0, performance.now() - anchor);
    const landed = () => {
      ready.early = true;
      setCalm(true);
      maybe();
    };
    let early = later(landed, EXIT_EARLIEST_MS - since);

    // a tab opened in the background has shown nothing yet: the way in
    // plays from the start the first time it is looked at
    let unseen = document.hidden;
    const onVisibility = () => {
      if (exiting) return;
      if (document.hidden) {
        unseen = true;
        return;
      }
      if (!unseen) return maybe();
      unseen = false;
      glyphs().forEach((g) =>
        g.getAnimations().forEach((a) => {
          a.currentTime = 0;
          a.play();
        }),
      );
      ready.early = false;
      window.clearTimeout(early);
      early = later(landed, EXIT_EARLIEST_MS);
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onLoad = () => {
      ready.page = true;
      maybe();
    };
    if (!ready.page) window.addEventListener("load", onLoad, { once: true });
    later(onLoad, PAGE_WAIT_MS - since);
    later(() => {
      ready.waited = true;
      if (world || exiting) return maybe();
      // the printed name has to be laid out before the letters can fly onto it
      printName(true);
      requestAnimationFrame(() => requestAnimationFrame(maybe));
    }, WORLD_WAIT_MS);

    return () => {
      cleanup();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("load", onLoad);
    };
  }, [rows]);

  if (gone) return null;

  return (
    <div ref={root} className="loader" aria-hidden="true">
      <div className="loader-curtain">
        <Stage art={art} />
      </div>
    </div>
  );
}
