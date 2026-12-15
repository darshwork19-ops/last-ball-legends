"use client";

import { useEffect, useRef } from "react";
import { createRenderer } from "@/components/render";
import { demoScene } from "@/components/render/demo";
import type { TimeOfDay } from "@/lib/game/types";
import styles from "./screens.module.css";

/**
 * Live stadium behind the menus: the match renderer drawing an idle scene.
 * Runs at ~30 fps, pauses when the tab is hidden, and draws one still frame with reduced motion.
 */
export default function Backdrop({ groundId = "harbour", time = "night", still = false, dim = 0.55 }: { groundId?: string; time?: TimeOfDay; still?: boolean; dim?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let renderer: ReturnType<typeof createRenderer> | null = null;
    try {
      renderer = createRenderer(canvas);
    } catch {
      return; // gradient fallback stays visible
    }
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      if (now - last >= 33) {
        last = now;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        try {
          renderer?.draw(demoScene(now, groundId, time), w, h, dpr);
        } catch {
          /* keep the menu usable even if a frame fails */
        }
      }
      if (!still && !document.hidden) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => {
      if (!document.hidden && !still) {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    const onResize = () => {
      if (still) requestAnimationFrame(frame);
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", onResize);
      renderer?.dispose();
    };
  }, [groundId, time, still]);

  return (
    <div className={styles.backdrop} aria-hidden="true">
      <canvas ref={ref} className={styles.backdropCanvas} />
      <div className={styles.backdropShade} style={{ opacity: dim }} />
    </div>
  );
}
