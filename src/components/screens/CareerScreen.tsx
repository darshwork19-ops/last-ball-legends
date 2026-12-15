"use client";

import { useState } from "react";
import { DIFFICULTIES } from "@/lib/game/config";
import { ACHIEVEMENTS } from "@/lib/game/progress";
import { Icon, LevelBadge, Screen, Segmented, TopBar, econ, sr } from "./common";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

const MODE_NAME: Record<string, string> = { quick: "Quick", tournament: "Cup", challenge: "Challenge", daily: "Daily", twoplayer: "2P", practice: "Nets", tutorial: "Tutorial" };

export default function CareerScreen({ profile, go }: ScreenProps) {
  const [tab, setTab] = useState<"stats" | "badges" | "fame" | "recent">("stats");
  const s = profile.stats;
  const avg = s.outs ? (s.runs / s.outs).toFixed(1) : s.runs ? `${s.runs}*` : "–";
  const unlocked = Object.keys(profile.achievements).length;

  const tiles: [string, string | number][] = [
    ["Matches", s.matches],
    ["Won", s.wins],
    ["Win %", s.matches ? `${Math.round((s.wins / s.matches) * 100)}%` : "–"],
    ["Runs", s.runs.toLocaleString()],
    ["High score", s.highScore],
    ["Average", avg],
    ["Strike rate", sr(s.runs, s.balls)],
    ["Fours", s.fours],
    ["Sixes", s.sixes],
    ["Fifties", s.fifties],
    ["Perfect shots", s.perfects],
    ["Ducks", s.ducks],
    ["Wickets", s.wickets],
    ["Best bowling", s.bestBowling.w ? `${s.bestBowling.w}/${s.bestBowling.r}` : "–"],
    ["Economy", econ(s.runsConceded, s.ballsBowled)],
    ["Hat-tricks", s.hatTricks],
    ["Cups won", s.tournamentsWon],
    ["Challenge stars", `${s.challengeStars}/36`],
  ];

  return (
    <Screen>
      <TopBar title="Career" kicker={profile.name || "You"} onBack={() => go("menu")} profile={profile} />
      <div className={styles.careerHead}>
        <LevelBadge xp={profile.xp} />
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "stats", label: "Stats" },
            { value: "badges", label: `Badges ${unlocked}/${ACHIEVEMENTS.length}` },
            { value: "fame", label: "Hall of Fame" },
            { value: "recent", label: "Recent" },
          ]}
        />
      </div>

      {tab === "stats" ? (
        <div className={styles.statGrid}>
          {tiles.map(([k, v]) => (
            <div key={k} className={styles.statTile}>
              <b>{v}</b>
              <small>{k}</small>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "badges" ? (
        <div className={styles.badgeGrid}>
          {ACHIEVEMENTS.map((a) => {
            const got = profile.achievements[a.id];
            return (
              <div key={a.id} className={`${styles.badge} ${got ? styles.badgeOn : ""}`}>
                <span className={styles.badgeIcon}>
                  <Icon name={got ? a.icon : "lock"} size={24} />
                </span>
                <b>{a.name}</b>
                <small>{a.desc}</small>
                {got ? <small className={styles.badgeDate}>{got}</small> : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {tab === "fame" ? (
        <div className={`${styles.panel} ${styles.tablePanel}`}>
          <p className={styles.hint}>Your top 10 innings on this device. Online leaderboards need a server and aren&apos;t available yet.</p>
          {profile.hallOfFame.length ? (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Runs</th>
                  <th>Balls</th>
                  <th>SR</th>
                  <th className={styles.left}>Mode</th>
                  <th className={styles.left}>Level</th>
                  <th className={styles.left}>Date</th>
                </tr>
              </thead>
              <tbody>
                {profile.hallOfFame.map((h, i) => (
                  <tr key={`${h.date}-${i}`}>
                    <td>{i + 1}</td>
                    <td><b>{h.score}</b></td>
                    <td>{h.balls}</td>
                    <td>{sr(h.score, h.balls)}</td>
                    <td className={styles.left}>{MODE_NAME[h.mode] ?? h.mode}</td>
                    <td className={styles.left}>{DIFFICULTIES.find((d) => d.id === h.difficulty)?.name}</td>
                    <td className={styles.left}>{h.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className={styles.empty}>Play a match to get on the board.</p>
          )}
        </div>
      ) : null}

      {tab === "recent" ? (
        <div className={`${styles.panel} ${styles.tablePanel}`}>
          {profile.history.length ? (
            <ul className={styles.recent}>
              {profile.history.map((h, i) => (
                <li key={`${h.date}-${i}`}>
                  <span className={`${styles.resultDot} ${h.won === true ? styles.dotWin : h.won === false ? styles.dotLoss : ""}`}>{h.won === true ? "W" : h.won === false ? "L" : "–"}</span>
                  <span className={styles.recentMain}>
                    <b>{h.resultText || MODE_NAME[h.mode]}</b>
                    <small>
                      {MODE_NAME[h.mode]} · {DIFFICULTIES.find((d) => d.id === h.difficulty)?.name} · {h.teamScore} v {h.oppScore}
                    </small>
                  </span>
                  <small className={styles.muted}>
                    {h.runs}({h.balls}){h.wickets ? ` · ${h.wickets}/${h.runsConceded}` : ""}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>No matches yet.</p>
          )}
        </div>
      ) : null}
    </Screen>
  );
}
