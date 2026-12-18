"use client";
// FIND THE FIXER: the title screen. Made by Darsh Shah and Vion Dsouza.
import { useEffect, useState } from "react";
import { SuspectFace } from "@/components/match/Mystery";
import { BOSS_LEVEL, CASE_LEVELS, SUSPECTS, SUSPECT_ORDER, caseRecord, levelOpen, totalCaseStars, type CaseRecord } from "@/lib/game/mystery";
import { unlockAudio } from "@/lib/game/sound";
import type { ScreenProps } from "./types";
import styles from "./mystery.module.css";

export default function MainMenu({ go, onFeedback }: ScreenProps) {
  const [rec, setRec] = useState<CaseRecord | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRec(caseRecord());
  }, []);

  const highest = rec ? (CASE_LEVELS.filter((l) => levelOpen(rec, l.n)).at(-1)?.n ?? 1) : 1;
  const fresh = !rec || rec.played === 0;
  const stars = rec ? totalCaseStars(rec) : 0;
  const play = () => {
    unlockAudio();
    go("mystery", fresh ? undefined : highest);
  };

  return (
    <div className={`${styles.page} ${styles.title0}`}>
      <div className={styles.grain} aria-hidden />
      <div className={styles.spot} aria-hidden />

      <header className={styles.titleTop}>
        <span className={styles.record}>
          {fresh ? "No cases closed yet" : (
            <>
              <b>{stars}</b> / {CASE_LEVELS.length * 3} stars
            </>
          )}
        </span>
        <button className={styles.back} onClick={() => go("settings")} aria-label="Settings">
          Settings
        </button>
      </header>

      <main className={styles.titleMain}>
        <span className={styles.kicker}>A cricket mystery</span>
        <h1 className={styles.bigTitle}>
          Find the
          <span>Fixer</span>
        </h1>
        <p className={styles.titleLede}>Someone has fixed the final. You&apos;re the batter who noticed. Spot the signals, catch the lie, and name them before the last ball.</p>

        <div className={styles.lineupStrip} aria-hidden>
          {SUSPECT_ORDER.map((id, i) => (
            <span key={id} className={styles.stripFace} style={{ ["--i" as string]: i }}>
              <SuspectFace s={SUSPECTS[id]} size={84} />
            </span>
          ))}
          <span className={styles.scanner} />
        </div>

        <div className={styles.titleActions}>
          <button className={`${styles.cta} ${styles.playBtn}`} onClick={play}>
            {fresh ? "Start case 1 ▶" : highest === BOSS_LEVEL ? "Face the boss case ▶" : `Continue: case ${highest} ▶`}
          </button>
          <div className={styles.titleLinks}>
            <button onClick={() => go("mystery", fresh ? undefined : highest)}>Case files</button>
            <button onClick={() => go("howto")}>How to play</button>
            {onFeedback ? <button onClick={onFeedback}>Give feedback</button> : null}
          </div>
        </div>
      </main>

      <footer className={styles.titleFoot}>
        <span>10 cases and a boss · a new culprit every time</span>
        <span>Made by Darsh Shah &amp; Vion Dsouza</span>
      </footer>
    </div>
  );
}
