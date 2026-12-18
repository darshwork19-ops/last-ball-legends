"use client";
// Phones held upright: suggest turning sideways. Only shows on touch phones in portrait, hides itself
// the moment the phone is turned, and "Play upright" dismisses it for this visit.
import { useEffect, useState } from "react";
import styles from "./rotate.module.css";

const KEY = "lbl-rotate-dismissed";

export default function RotateHint({ inMatch = false }: { inMatch?: boolean }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(orientation: portrait) and (max-width: 760px) and (pointer: coarse)");
    const update = () => {
      let dismissed = false;
      try {
        dismissed = sessionStorage.getItem(KEY) === (inMatch ? "match" : "menu") || sessionStorage.getItem(KEY) === "match";
      } catch {
        /* private mode */
      }
      setShow(mq.matches && !dismissed);
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [inMatch]);

  if (!show) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(KEY, inMatch ? "match" : "menu");
    } catch {
      /* private mode */
    }
    setShow(false);
  };

  if (inMatch) {
    // In a match the ball is already coming, so don't block: a small banner that fades on its own
    return (
      <button className={styles.pill} onClick={dismiss} onAnimationEnd={(e) => e.animationName.includes("pillOut") && setShow(false)} aria-label="Turn your phone sideways for a better view. Tap to hide.">
        <span className={styles.pillPhone} aria-hidden />
        Turn sideways for a better view
        <span aria-hidden>✕</span>
      </button>
    );
  }

  return (
    <div className={styles.wrap} role="dialog" aria-label="Turn your phone sideways">
      <div className={styles.card}>
        <div className={styles.phone} aria-hidden>
          <span className={styles.screen} />
        </div>
        <h2>Turn your phone sideways</h2>
        <p>Find the Fixer plays best in landscape: a wider view of the pitch, and a thumb on each side for the controls.</p>
        <button className={styles.btn} onClick={dismiss}>
          Play upright anyway
        </button>
      </div>
    </div>
  );
}
