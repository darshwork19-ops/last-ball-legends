"use client";
// Last Over: pick a level. Ten one-over chases against three rival AI captains.
import { useState } from "react";
import { RivalFace } from "@/components/match/LastOver";
import { difficulty, ground } from "@/lib/game/config";
import { LEVELS, RIVALS, STAR_TEXT, levelConfig, levelId, levelUnlocked, rival, totalStars, type Level } from "@/lib/game/lastOver";
import { Icon, Screen, Stars, TopBar } from "./common";
import type { ScreenProps } from "./types";
import styles from "./lastover.module.css";

export default function LastOverScreen({ profile, go, onStart, arg }: ScreenProps) {
  const firstOpen = LEVELS.find((l) => levelUnlocked(profile, l.n) && !profile.challengeStars[levelId(l.n)]) ?? LEVELS[0];
  const start = typeof arg === "number" ? (LEVELS.find((l) => l.n === arg && levelUnlocked(profile, l.n)) ?? firstOpen) : firstOpen;
  const [sel, setSel] = useState<Level>(start);
  const rv = rival(sel.rivalId);
  const best = profile.challengeStars[levelId(sel.n)] ?? 0;
  const g = ground(sel.groundId);

  return (
    <Screen>
      <TopBar title="Last Over" kicker={`${totalStars(profile)} of ${LEVELS.length * 3} stars`} onBack={() => go("menu")} profile={profile} />
      <div className={styles.layout}>
        <div className={styles.rivals}>
          {RIVALS.map((r) => {
            const lv = LEVELS.filter((l) => l.rivalId === r.id);
            return (
              <section key={r.id} className={styles.rivalBlock}>
                <header className={styles.rivalHead}>
                  <RivalFace rival={r} size={40} />
                  <div>
                    <b>{r.name}</b>
                    <small>
                      &ldquo;{r.nickname}&rdquo; · {r.style === "legspin" ? "leg-spinner" : "fast bowler"}
                    </small>
                  </div>
                </header>
                <div className={styles.levelRow}>
                  {lv.map((l) => {
                    const open = levelUnlocked(profile, l.n);
                    const stars = profile.challengeStars[levelId(l.n)] ?? 0;
                    return (
                      <button key={l.n} disabled={!open} className={`${styles.levelBtn} ${sel.n === l.n ? styles.levelSel : ""}`} onClick={() => setSel(l)} aria-label={`Level ${l.n}${open ? "" : ", locked"}`}>
                        <span className={styles.levelNum}>{open ? l.n : <Icon name="lock" size={14} />}</span>
                        <Stars n={stars} size={10} />
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <aside className={styles.detail}>
          <div className={styles.detailHead}>
            <RivalFace rival={rv} size={72} />
            <div>
              <span className={styles.kicker}>
                Level {sel.n} · {difficulty(sel.difficulty).name}
              </span>
              <h2 className={styles.detailTitle}>{sel.title}</h2>
            </div>
          </div>
          <p className={styles.need}>
            <b>{sel.need}</b> to win off the last over
            <span className={styles.hearts}>{"♥".repeat(sel.wickets)}</span>
          </p>
          <p className={styles.rivalQuote}>
            {rv.name.split(" ")[0]}: &ldquo;{rv.intro}&rdquo;
          </p>
          <p className={styles.where}>
            {g.name} · {sel.time === "night" ? "under lights" : sel.time} · {sel.pitch === "dry" ? "dry, turning pitch" : sel.pitch === "green" ? "green, seaming pitch" : "flat pitch"}
          </p>
          <ul className={styles.starList}>
            {STAR_TEXT.map((t, i) => (
              <li key={t} className={i < best ? styles.starDone : ""}>
                <Stars n={i + 1} size={12} />
                <span>{t}</span>
              </li>
            ))}
          </ul>
          <button className={styles.playBtn} onClick={() => onStart(levelConfig(sel, profile))}>
            <Icon name="play" /> {best ? "Play again" : "Face the over"}
          </button>
          <p className={styles.how}>
            Before each ball, {rv.name.split(" ")[0]} says what&apos;s coming. Guess the length: right, and the ball comes slower with a bigger timing window. But rivals bluff, and they learn how much you believe them.
          </p>
        </aside>
      </div>
    </Screen>
  );
}
