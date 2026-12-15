"use client";

import { useEffect, useState } from "react";
import { STYLE_NAME } from "@/lib/game/config";
import { oversText } from "@/lib/game/match";
import { levelInfo } from "@/lib/game/progress";
import type { Innings, Match } from "@/lib/game/types";
import { Icon, Screen, Stars, econ, sr, useCountUp } from "./common";
import type { ResultProps } from "./types";
import styles from "./screens.module.css";

function Scorecard({ match, inn }: { match: Match; inn: Innings }) {
  const bat = match.config.teams[inn.team];
  const bowl = match.config.teams[1 - inn.team];
  const batted = inn.batters.filter((b, i) => b.balls > 0 || b.out || i === inn.striker || i === inn.nonStriker);
  const extras = inn.extras.wd + inn.extras.nb + inn.extras.b + inn.extras.lb;
  return (
    <div className={`${styles.panel} ${styles.scorecard}`} style={{ ["--team" as string]: bat.primary }}>
      <div className={styles.cardHead}>
        <span className={styles.teamCrest}>{bat.short}</span>
        <b>{bat.name}</b>
        <span className={styles.cardScore}>
          {inn.runs}/{inn.wickets} <small>({oversText(inn.balls)} ov)</small>
        </span>
      </div>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.left}>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {batted.map((b) => (
            <tr key={b.idx}>
              <td className={styles.left}>
                {b.name}
                <small className={styles.howOut}>{b.out ?? "not out"}</small>
              </td>
              <td><b>{b.runs}</b></td>
              <td>{b.balls}</td>
              <td>{b.fours}</td>
              <td>{b.sixes}</td>
              <td>{sr(b.runs, b.balls)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.extras}>
        Extras {extras} (wd {inn.extras.wd}, nb {inn.extras.nb}, b {inn.extras.b}, lb {inn.extras.lb})
      </p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.left}>{bowl.short} bowling</th>
            <th>O</th>
            <th>M</th>
            <th>R</th>
            <th>W</th>
            <th>Econ</th>
          </tr>
        </thead>
        <tbody>
          {inn.bowlers.filter((b) => b.balls > 0).map((b) => (
            <tr key={b.idx}>
              <td className={styles.left}>
                {b.name} <small className={styles.howOut}>{STYLE_NAME[b.style]}</small>
              </td>
              <td>{oversText(b.balls)}</td>
              <td>{b.maidens}</td>
              <td>{b.runs}</td>
              <td><b>{b.wickets}</b></td>
              <td>{econ(b.runs, b.balls)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RewardPanel({ reward }: Pick<ResultProps, "reward">) {
  const xp = useCountUp(reward?.xp ?? 0, 1100, 300);
  const coins = useCountUp(reward?.coins ?? 0, 1100, 300);
  const [fill, setFill] = useState<{ level: number; pct: number }>(() => {
    const li = levelInfo(reward?.xpBefore ?? 0);
    return { level: li.level, pct: (li.into / li.need) * 100 };
  });
  useEffect(() => {
    if (!reward) return;
    const t = window.setTimeout(() => {
      const li = levelInfo(reward.profile.xp);
      setFill({ level: li.level, pct: (li.into / li.need) * 100 });
    }, 500);
    return () => window.clearTimeout(t);
  }, [reward]);
  if (!reward) return null;
  return (
    <div className={`${styles.panel} ${styles.rewards}`}>
      <span className={styles.kicker}>Rewards</span>
      <div className={styles.rewardNums}>
        <div>
          <b>+{xp}</b>
          <small>XP</small>
        </div>
        <div>
          <b>
            <Icon name="coin" size={18} /> +{coins}
          </b>
          <small>coins</small>
        </div>
      </div>
      <div className={styles.xpRow}>
        <span className={styles.levelNum}>{fill.level}</span>
        <div className={styles.xpTrack}>
          <div className={`${styles.xpFill} ${styles.xpAnim}`} style={{ width: `${fill.pct}%` }} />
        </div>
      </div>
      {reward.levelUps.length ? (
        <div className={styles.levelUp}>
          <Icon name="star" size={22} />
          Level up! You reached level {reward.levelUps[reward.levelUps.length - 1]} <small>+{reward.levelUps.length * 50} coins</small>
        </div>
      ) : null}
      {reward.achievements.length ? (
        <div className={styles.newBadges}>
          {reward.achievements.map((a, i) => (
            <div key={a.id} className={styles.newBadge} style={{ animationDelay: `${0.9 + i * 0.35}s` }}>
              <span className={styles.badgeIcon}>
                <Icon name={a.icon} size={22} />
              </span>
              <span>
                <b>{a.name}</b>
                <small>{a.desc}</small>
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {reward.missions.length ? (
        <ul className={styles.missionsDone}>
          {reward.missions.map((m) => (
            <li key={m.id}>
              <Icon name="check" size={14} /> {m.text} <small>+{m.reward.coins} coins</small>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default function ResultScreen({ match, summary, reward, onReplay, onNext, nextLabel, go }: ResultProps) {
  const res = match.result;
  const won = summary.won === true;
  const lost = summary.won === false;
  const practice = match.config.mode === "practice" || match.config.mode === "tutorial";
  const twoP = match.config.mode === "twoplayer";
  const headline = practice ? "Session over" : twoP ? (res?.winner === null ? "It's a tie!" : `${match.config.teams[res?.winner ?? 0].name} win!`) : won ? "Victory" : lost ? "Defeat" : "Tied";

  return (
    <Screen className={won ? styles.resultWin : lost ? styles.resultLoss : ""}>
      <div className={styles.resultLayout}>
        <header className={styles.resultBanner}>
          <span className={styles.kicker}>{practice ? "Practice" : res?.margin ? "Result" : "Match over"}</span>
          <h1 className={styles.resultTitle}>{headline}</h1>
          {res ? <p className={styles.resultText}>{res.text}</p> : null}
          {summary.challengeStars !== undefined ? (
            <div className={styles.resultStars}>
              <Stars n={summary.challengeStars} size={30} />
            </div>
          ) : null}
          {res?.playerOfMatch ? (
            <p className={styles.pom}>
              <Icon name="medal" size={16} /> Player of the match: <b>{res.playerOfMatch}</b>
            </p>
          ) : null}
          {summary.tournamentWin ? (
            <p className={styles.levelUp}>
              <Icon name="trophy" size={22} /> Legends Premier League champions!
            </p>
          ) : null}
        </header>

        <div className={styles.resultBody}>
          <div className={styles.cards}>
            {match.innings.map((inn, i) => (
              <Scorecard key={i} match={match} inn={inn} />
            ))}
          </div>
          <div className={styles.resultSide}>
            <RewardPanel reward={reward} />
            <div className={styles.resultActions}>
              {onNext ? (
                <button className={styles.primaryBtn} onClick={onNext}>
                  {nextLabel ?? "Next"}
                </button>
              ) : null}
              <button className={onNext ? styles.ghostBtn : styles.primaryBtn} onClick={onReplay}>
                Play again
              </button>
              <button className={styles.ghostBtn} onClick={() => go("menu")}>
                Main menu
              </button>
            </div>
          </div>
        </div>
      </div>
    </Screen>
  );
}
