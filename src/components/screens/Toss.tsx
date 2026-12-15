"use client";

import { useEffect, useState } from "react";
import { Icon } from "./common";
import styles from "./screens.module.css";

/**
 * Coin toss. `callerLabel` calls heads or tails; the winner picks bat or bowl.
 * If the AI side wins (aiChoosesIfWin), it decides by itself. Returns which side bats first.
 */
export default function Toss({
  sides,
  caller,
  aiSide,
  onDone,
  onCancel,
}: {
  sides: [string, string]; // display names, index 0 / 1
  caller: 0 | 1; // which side calls
  aiSide: 0 | 1 | null; // side controlled by the AI (it chooses if it wins)
  onDone: (battingFirst: 0 | 1) => void;
  onCancel: () => void;
}) {
  const [call, setCall] = useState<"heads" | "tails" | null>(null);
  const [face, setFace] = useState<"heads" | "tails" | null>(null);
  const [winner, setWinner] = useState<0 | 1 | null>(null);
  const [aiChoice, setAiChoice] = useState<"bat" | "bowl" | null>(null);

  const flip = (c: "heads" | "tails") => {
    if (call) return;
    setCall(c);
    const f = Math.random() < 0.5 ? "heads" : "tails";
    window.setTimeout(() => {
      setFace(f);
      const w = (f === c ? caller : 1 - caller) as 0 | 1;
      setWinner(w);
      if (w === aiSide) setAiChoice(Math.random() < 0.6 ? "bowl" : "bat");
    }, 1400);
  };

  useEffect(() => {
    if (winner === null || winner !== aiSide || !aiChoice) return;
    const t = window.setTimeout(() => onDone((aiChoice === "bat" ? winner : 1 - winner) as 0 | 1), 1800);
    return () => window.clearTimeout(t);
  }, [winner, aiSide, aiChoice, onDone]);

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Toss">
      <div className={`${styles.panel} ${styles.tossPanel}`}>
        <span className={styles.kicker}>The toss</span>
        <div className={`${styles.coin} ${call && !face ? styles.coinSpin : ""} ${face === "tails" ? styles.coinTails : ""}`} aria-hidden="true">
          <div className={styles.coinFace}>H</div>
          <div className={`${styles.coinFace} ${styles.coinBack}`}>T</div>
        </div>
        {!call ? (
          <>
            <p className={styles.tossText}>{sides[caller]}, call it.</p>
            <div className={styles.row}>
              <button className={styles.primaryBtn} onClick={() => flip("heads")}>Heads</button>
              <button className={styles.primaryBtn} onClick={() => flip("tails")}>Tails</button>
            </div>
            <button className={styles.linkBtn} onClick={onCancel}>Cancel</button>
          </>
        ) : !face ? (
          <p className={styles.tossText}>{sides[caller]} calls {call}…</p>
        ) : winner !== null && winner === aiSide ? (
          <p className={styles.tossText}>
            It&apos;s {face}. <b>{sides[winner]}</b> won the toss{aiChoice ? ` and chose to ${aiChoice} first.` : "."}
          </p>
        ) : winner !== null ? (
          <>
            <p className={styles.tossText}>
              It&apos;s {face}. <b>{sides[winner]}</b> won the toss. Bat or bowl?
            </p>
            <div className={styles.row}>
              <button className={styles.primaryBtn} onClick={() => onDone(winner)}>
                <Icon name="bat" /> Bat first
              </button>
              <button className={styles.primaryBtn} onClick={() => onDone((1 - winner) as 0 | 1)}>
                <Icon name="ball" /> Bowl first
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
