"use client";

import { useState } from "react";
import { CHALLENGES, challengeUnlocked, dailyChallenge, type ChallengeDef } from "@/lib/game/challenges";
import { difficulty } from "@/lib/game/config";
import { Icon, Screen, Stars, TopBar } from "./common";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

export default function ChallengesScreen({ profile, go, onStart, arg }: ScreenProps) {
  const daily = dailyChallenge();
  const [sel, setSel] = useState<ChallengeDef>(arg === "daily" ? daily : (CHALLENGES.find((c, i) => challengeUnlocked(profile, i) && !profile.challengeStars[c.id]) ?? CHALLENGES[0]));
  const isDaily = sel.id === daily.id;
  const best = profile.challengeStars[sel.id] ?? 0;

  return (
    <Screen>
      <TopBar title="Challenges" kicker={`${profile.stats.challengeStars} of 36 stars`} onBack={() => go("menu")} profile={profile} />
      <div className={styles.challengeLayout}>
        <div className={styles.challengeList}>
          <button className={`${styles.challengeCard} ${styles.dailyCard} ${isDaily ? styles.selected : ""}`} onClick={() => setSel(daily)}>
            <span className={styles.challengeNum}>
              <Icon name="calendar" />
            </span>
            <span className={styles.challengeText}>
              <b>Daily: {daily.name}</b>
              <small>{profile.daily.challengeDone ? "Completed today. Back tomorrow." : "Same for every player today · bonus 150 XP"}</small>
            </span>
            <Stars n={profile.challengeStars[daily.id] ?? 0} />
          </button>
          {CHALLENGES.map((c, i) => {
            const open = challengeUnlocked(profile, i);
            return (
              <button key={c.id} disabled={!open} className={`${styles.challengeCard} ${sel.id === c.id ? styles.selected : ""}`} onClick={() => setSel(c)}>
                <span className={styles.challengeNum}>{open ? i + 1 : <Icon name="lock" size={16} />}</span>
                <span className={styles.challengeText}>
                  <b>{c.name}</b>
                  <small>
                    {c.role === "bat" ? "Batting" : "Bowling"} · {difficulty(c.difficulty).name}
                  </small>
                </span>
                <Stars n={profile.challengeStars[c.id] ?? 0} />
              </button>
            );
          })}
        </div>

        <aside className={`${styles.panel} ${styles.challengeDetail}`}>
          <span className={styles.kicker}>
            {isDaily ? "Daily challenge" : `Challenge ${CHALLENGES.indexOf(sel) + 1}`} · {sel.role === "bat" ? "You bat" : "You bowl"} · {difficulty(sel.difficulty).name}
          </span>
          <h2 className={styles.detailTitle}>{sel.name}</h2>
          <p className={styles.brief}>{sel.brief}</p>
          <ul className={styles.starList}>
            {sel.starText.map((t, i) => (
              <li key={t} className={i < best ? styles.starDone : ""}>
                <Stars n={i + 1} size={14} />
                <span>{t}</span>
              </li>
            ))}
          </ul>
          {isDaily && profile.daily.challengeDone ? <p className={styles.hint}>You can replay it, but the daily bonus is paid once a day.</p> : null}
          <button className={styles.primaryBtn} onClick={() => onStart(sel.build(profile))}>
            <Icon name="play" /> {best ? "Try again" : "Play challenge"}
          </button>
          <p className={styles.hint}>Earn at least one star to unlock the next challenge.</p>
        </aside>
      </div>
    </Screen>
  );
}
