"use client";

import { heatMap, loadMemory, zoneName } from "@/lib/ai/captainAgent";
import { useEffect, useState } from "react";
import { STYLE_NAME } from "@/lib/game/config";
import { oversText } from "@/lib/game/match";
import { levelInfo } from "@/lib/game/progress";
import type { Innings, Match } from "@/lib/game/types";
import { Icon, Screen, Stars, econ, sr, useCountUp } from "./common";
import type { ResultProps } from "./types";
import type { TraceStep } from "@/lib/ai/agentTypes";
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

interface CoachReport {
  grade: string;
  headline: string;
  strengths: string[];
  tips: { focus: string; tip: string }[];
  drill: string;
}

/** Coach agent: reviews the player's batting with tools and writes a report card. */
function CoachCard({ match }: { match: Match }) {
  const [data, setData] = useState<{ source: "claude" | "rules"; report: CoachReport; trace: TraceStep[]; ms: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const humanTeam = match.config.control.findIndex((c) => c.who === "human");
  const inns = match.innings.filter((i) => i.team === humanTeam);
  const history = inns.flatMap((i) => [...i.overs.flat(), ...i.thisOver]);
  const runs = inns.reduce((a, i) => a + i.runs, 0);
  const wkts = inns.reduce((a, i) => a + i.wickets, 0);
  const balls = inns.reduce((a, i) => a + i.balls, 0);
  const summary = `${runs}/${wkts} in ${oversText(balls)} overs${match.result ? `, ${match.result.text}` : ""}`.slice(0, 120);

  // what the learning Captain now knows about you (from its scouting report on this device)
  const [scout, setScout] = useState<string | null>(null);
  useEffect(() => {
    const mem = loadMemory();
    if (mem.balls < 6) return;
    let best: { k: string; p: number } | null = null;
    let worst: { k: string; p: number } | null = null;
    for (const row of heatMap(mem))
      for (const c of row.cells) {
        if (c.n < 1) continue;
        const k = zoneName(row.length, c.line);
        if (!best || c.p > best.p) best = { k, p: c.p };
        if (!worst || c.p < worst.p) worst = { k, p: c.p };
      }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (best && worst) setScout(`you struggle most against ${best.k} and score freely off ${worst.k}. Expect more ${best.k} next match.`);
  }, []);

  useEffect(() => {
    if (!history.length) return;
    let live = true;
    fetch("/api/agents/coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ history: history.slice(-160), summary }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!history.length || failed) return null;
  return (
    <section className={styles.coachCard} aria-live="polite">
      <div className={styles.coachHead}>
        <span className={styles.kicker}>Coach agent</span>
        {data ? <span className={`${styles.coachSource} ${data.source === "claude" ? styles.coachSourceAi : ""}`}>{data.source === "claude" ? "Claude" : "On-device"}</span> : null}
      </div>
      {!data ? (
        <p className={styles.coachWait}>Reviewing your innings…</p>
      ) : (
        <>
          <div className={styles.coachTop}>
            <span className={styles.coachGrade}>{data.report.grade}</span>
            <p className={styles.coachHeadline}>{data.report.headline}</p>
          </div>
          {data.report.strengths.length ? (
            <ul className={styles.coachGood}>
              {data.report.strengths.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          ) : null}
          <ol className={styles.coachTips}>
            {data.report.tips.map((t, i) => (
              <li key={i}>
                <b>{t.focus}</b> {t.tip}
              </li>
            ))}
          </ol>
          <p className={styles.coachDrill}>
            <b>Drill</b> {data.report.drill}
          </p>
          {scout ? (
            <p className={styles.coachDrill}>
              <b>The Captain has learned</b> {scout}
            </p>
          ) : null}
          <button className={styles.coachSteps} onClick={() => setShowSteps((v) => !v)} aria-expanded={showSteps}>
            {showSteps ? "Hide" : "Show"} how the agent worked ({data.trace.length} steps)
          </button>
          {showSteps ? (
            <ol className={styles.coachTrace}>
              {data.trace.map((s, i) => (
                <li key={i}>
                  <code>{s.kind === "tool" ? `${s.name}()` : s.name}</code> {s.detail}
                </li>
              ))}
            </ol>
          ) : null}
        </>
      )}
    </section>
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
            {!twoP ? <CoachCard match={match} /> : null}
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
