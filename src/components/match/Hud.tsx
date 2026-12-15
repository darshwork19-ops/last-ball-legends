// Broadcast-style match graphics: scorebar, speed gun, pitch map, ball tracking, timing meter, shot icons,
// and lower-third event cards. Pure presentational pieces; MatchView owns all state.

import { STYLE_NAME } from "@/lib/game/config";
import { ballAt, lengthCat, stumpsCheck, timeAtY } from "@/lib/game/delivery";
import type { BallEvent, BatterCard, BowlerCard, Delivery, Innings, Timing } from "@/lib/game/types";
import styles from "./hud.module.css";

const ov = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;

// ---------- scorebar ----------

export interface ScorebarProps {
  team: { short: string; name: string; primary: string; secondary: string };
  opp: { short: string };
  inn: Innings;
  overs: number;
  need: number | null;
  ballsLeft: number;
  practice: boolean;
  diffName: string;
}

export function Scorebar({ team, opp, inn, overs, need, ballsLeft, practice, diffName }: ScorebarProps) {
  const striker: BatterCard | undefined = inn.batters[inn.striker];
  const non: BatterCard | undefined = inn.batters[inn.nonStriker];
  const bowler: BowlerCard | undefined = inn.bowlers[inn.bowler];
  const crr = inn.balls > 0 ? (inn.runs * 6) / inn.balls : 0;
  const legal = inn.thisOver.filter((b) => b.legal).length;
  const empties = Math.max(0, 6 - legal);

  let sub: React.ReactNode;
  if (practice) sub = <span>Practice nets · {diffName}</span>;
  else if (need !== null) {
    const rrr = ballsLeft > 0 ? (need * 6) / ballsLeft : 0;
    sub = (
      <>
        <span className={styles.subKey}>
          {team.short} need <b>{need}</b> from <b>{ballsLeft}</b> ball{ballsLeft === 1 ? "" : "s"}
        </span>
        <span>RRR {rrr.toFixed(2)}</span>
        <span>CRR {crr.toFixed(2)}</span>
      </>
    );
  } else {
    const projected = Math.round(inn.runs + crr * Math.max(0, overs - inn.balls / 6));
    sub = (
      <>
        <span>CRR {crr.toFixed(2)}</span>
        {inn.balls >= 6 && <span>Projected {projected}</span>}
        <span>
          Partnership {inn.partnership.runs} ({inn.partnership.balls})
        </span>
        <span className={styles.subDim}>v {opp.short}</span>
      </>
    );
  }

  return (
    <div className={styles.scorebar} aria-live="polite">
      <div className={styles.barMain}>
        <div className={styles.barTeam} style={{ background: team.primary, color: team.secondary }}>
          {team.short}
        </div>
        <div className={styles.barScore}>
          <span className={styles.runs}>
            {inn.runs}
            <i>-</i>
            {inn.wickets}
          </span>
          <span className={styles.ov}>
            {practice ? "NETS" : ov(inn.balls)}
            {!practice && <small> / {overs}</small>}
          </span>
        </div>
        <div className={styles.barBatters}>
          <div className={styles.batter}>
            <i className={styles.onStrike} aria-label="on strike" />
            <span className={styles.name}>{striker?.name}</span>
            <b>{striker?.runs ?? 0}</b>
            <small>{striker?.balls ?? 0}</small>
          </div>
          {non && (
            <div className={`${styles.batter} ${styles.batterOff}`}>
              <i />
              <span className={styles.name}>{non.name}</span>
              <b>{non.runs}</b>
              <small>{non.balls}</small>
            </div>
          )}
        </div>
        <div className={styles.barBowler}>
          <span className={styles.name}>{bowler?.name}</span>
          <span className={styles.fig}>
            {bowler?.wickets ?? 0}-{bowler?.runs ?? 0} <small>{ov(bowler?.balls ?? 0)}</small>
          </span>
        </div>
        <div className={styles.barOver} aria-label="This over">
          {inn.thisOver.map((b, k) => (
            <Pip key={k} b={b} />
          ))}
          {Array.from({ length: empties }, (_, k) => (
            <i key={`e${k}`} className={styles.pipEmpty} />
          ))}
        </div>
      </div>
      <div className={styles.barSub}>
        {inn.freeHit && <span className={styles.freeHit}>FREE HIT</span>}
        {sub}
      </div>
    </div>
  );
}

function Pip({ b }: { b: BallEvent }) {
  const cls = b.wicket ? styles.pipW : b.label === "6" ? styles.pip6 : b.label === "4" ? styles.pip4 : !b.legal ? styles.pipX : b.runs === 0 ? styles.pipDot : styles.pip;
  return <i className={cls}>{b.wicket ? "W" : b.label === "0" ? "" : b.label}</i>;
}

// ---------- speed gun ----------

export function SpeedGun({ kmh, name, style }: { kmh: number; name: string; style: keyof typeof STYLE_NAME }) {
  return (
    <div className={styles.speed}>
      <span className={styles.speedLabel}>SPEED</span>
      <span className={styles.speedVal}>
        {kmh.toFixed(1)}
        <small>km/h</small>
      </span>
      <span className={styles.speedType}>
        {name} · {STYLE_NAME[style]}
      </span>
    </div>
  );
}

// ---------- pitch map ----------

const ZONES = [
  { name: "Yorker", from: 0, to: 1.35 },
  { name: "Full", from: 1.35, to: 3.9 },
  { name: "Good", from: 3.9, to: 7 },
  { name: "Short", from: 7, to: 9.4 },
  { name: "Bouncer", from: 9.4, to: 12.5 },
];

const LENGTH_WORD: Record<string, string> = { yorker: "Yorker", full: "Full", good: "Good length", short: "Short", bouncer: "Bouncer" };

export function PitchMap({ d }: { d: Delivery }) {
  // Seen from behind the bowler like the main camera: striker's stumps at the top, off side on the left.
  const W = 96;
  const H = 176;
  const X = (x: number) => W / 2 + (x / 1.65) * (W / 2 - 6);
  const Y = (y: number) => 16 + (y / 12.5) * (H - 24);
  const b = d.bounce;
  return (
    <div className={styles.pitchMap}>
      <span className={styles.panelTitle}>PITCH MAP</span>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-label={`Pitched ${d.lengthCat}, ${d.lineCat} line`}>
        <rect x={X(-1.525)} y={Y(0) - 6} width={X(1.525) - X(-1.525)} height={H - Y(0) + 4} fill="#c8a777" rx="2" />
        {ZONES.map((z, k) => (
          <g key={z.name}>
            <rect x={X(-1.525)} y={Y(z.from)} width={X(1.525) - X(-1.525)} height={Y(z.to) - Y(z.from)} fill={k % 2 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.06)"} />
            <text x={X(-1.525) + 3} y={Y(z.from) + 10} fontSize="7" fill="rgba(40,28,10,0.7)" fontWeight="700">
              {z.name.toUpperCase()}
            </text>
          </g>
        ))}
        <line x1={X(-1.32)} x2={X(1.32)} y1={Y(1.22)} y2={Y(1.22)} stroke="#fff" strokeWidth="1" opacity="0.9" />
        {[-0.114, 0, 0.114].map((sx) => (
          <rect key={sx} x={X(sx) - 1.2} y={Y(0) - 4} width="2.4" height="5" fill="#fff" />
        ))}
        {b ? (
          <g>
            <circle cx={X(b.x)} cy={Y(b.y)} r="9" fill="rgba(255,77,77,0.25)" />
            <circle cx={X(b.x)} cy={Y(b.y)} r="4.2" fill="#ff4d4d" stroke="#fff" strokeWidth="1.4" />
          </g>
        ) : (
          <text x={W / 2} y={Y(1.6)} fontSize="9" textAnchor="middle" fill="#7a1010" fontWeight="800">
            FULL TOSS
          </text>
        )}
      </svg>
      <span className={styles.pitchFoot}>
        {d.bounce ? LENGTH_WORD[lengthCat(d.bounce.y)] : "Full toss"} · {d.lineCat === "stumps" ? "on the stumps" : d.lineCat === "wide" ? "wide outside off" : `${d.lineCat} side`}
      </span>
    </div>
  );
}

// ---------- ball tracking (LBW review) ----------

export function BallTracking({ d, out }: { d: Delivery; out: boolean }) {
  const s = stumpsCheck(d);
  const at = ballAt(d, timeAtY(d, 0));
  const red = "#e23b3b";
  const green = "#1fae5b";
  const amber = "#f1a33a";
  const rows = [
    { k: "PITCHING", v: s.pitchedOutsideLeg ? "OUTSIDE LEG" : d.bounce && d.bounce.x < -0.14 ? "OUTSIDE OFF" : "IN LINE", c: s.pitchedOutsideLeg ? green : red },
    { k: "IMPACT", v: s.padInLine ? "IN LINE" : "OUTSIDE", c: s.padInLine ? red : green },
    { k: "WICKETS", v: !s.hitting ? "MISSING" : s.umpiresCall ? "UMPIRE'S CALL" : "HITTING", c: !s.hitting ? green : s.umpiresCall ? amber : red },
  ];
  // Stumps front-on: 22.8 cm wide, 71 cm tall
  const SX = (x: number) => 60 + (x / 0.3) * 50;
  const SZ = (z: number) => 96 - (z / 0.9) * 84;
  return (
    <div className={styles.tracking}>
      <span className={styles.panelTitle}>BALL TRACKING</span>
      <div className={styles.trackBody}>
        <svg viewBox="0 0 120 104" width="104" height="90" aria-hidden>
          <rect x="0" y="96" width="120" height="8" fill="#2d6b36" />
          {[-0.114, 0, 0.114].map((x) => (
            <rect key={x} x={SX(x) - 2.5} y={SZ(0.71)} width="5" height={SZ(0) - SZ(0.71)} fill="#f3ead2" rx="1.5" />
          ))}
          <rect x={SX(-0.13)} y={SZ(0.73)} width={SX(0.13) - SX(-0.13)} height="3" fill="#e4d4a8" rx="1.5" />
          <circle cx={SX(Math.max(-0.33, Math.min(0.33, at.x)))} cy={SZ(Math.max(0.02, Math.min(1, at.z)))} r="7" fill={rows[2].c} opacity="0.9" stroke="#fff" strokeWidth="1.5" />
        </svg>
        <div className={styles.trackRows}>
          {rows.map((r) => (
            <div key={r.k} className={styles.trackRow}>
              <span>{r.k}</span>
              <b style={{ background: r.c }}>{r.v}</b>
            </div>
          ))}
        </div>
      </div>
      <span className={styles.trackVerdict} style={{ color: out ? "#ff7a7a" : "#7cf0a8" }}>
        {out ? "OUT · LBW" : "NOT OUT"}
      </span>
    </div>
  );
}

// ---------- timing meter ----------

export function TimingMeter({ timing, ms, win }: { timing: Timing; ms: number; win: { perfect: number; good: number; early: number; late: number } }) {
  const span = Math.max(win.early, win.late) * 1.1;
  const pos = (v: number) => 50 + Math.max(-1, Math.min(1, v / span)) * 50;
  const label = timing === "miss" ? "MISSED" : timing.toUpperCase();
  return (
    <div className={`${styles.timing} ${styles["t_" + timing]}`}>
      <div className={styles.timingHead}>
        <b>{label}</b>
        <small>
          {ms > 0 ? "+" : ""}
          {ms} ms {Math.abs(ms) < 3 ? "" : ms < 0 ? "early" : "late"}
        </small>
      </div>
      <div className={styles.timingTrack}>
        <i className={styles.zoneGood} style={{ left: `${pos(-win.good)}%`, right: `${100 - pos(win.good)}%` }} />
        <i className={styles.zonePerfect} style={{ left: `${pos(-win.perfect)}%`, right: `${100 - pos(win.perfect)}%` }} />
        <i className={styles.timingMark} style={{ left: `${pos(ms)}%` }} />
      </div>
      <div className={styles.timingEnds}>
        <span>EARLY</span>
        <span>LATE</span>
      </div>
    </div>
  );
}

// ---------- shot direction icon ----------

/** Where the shot goes, drawn as the main camera sees it: batter at the top, straight back down, off side left. */
export function ShotIcon({ angle, aerial }: { angle: number; aerial: boolean }) {
  const a = (angle * Math.PI) / 180;
  const cx = 14;
  const cy = 9;
  const len = angle === 0 && !aerial ? 0 : 11;
  const x2 = cx + Math.sin(a) * len;
  const y2 = cy + Math.cos(a) * len;
  return (
    <svg className={styles.shotIcon} viewBox="0 0 28 28" width="26" height="26" aria-hidden>
      <circle cx="14" cy="14" r="12.5" fill="rgba(46,140,70,0.35)" stroke="rgba(255,255,255,0.35)" />
      <rect x="12.6" y="5" width="2.8" height="10" rx="1" fill="rgba(222,196,150,0.8)" />
      {len === 0 ? (
        <rect x="9" y="7.5" width="10" height="3" rx="1.5" fill="currentColor" />
      ) : (
        <>
          <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeDasharray={aerial ? "2.4 2.2" : undefined} />
          <circle cx={x2} cy={y2} r="2.3" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

// ---------- lower-third event card ----------

export interface EventCardData {
  kind: "four" | "six" | "wicket" | "over" | "batter" | "milestone";
  title: string;
  name?: string;
  detail?: string;
  stat?: string;
  color: string;
  ink: string;
  key: number;
}

export function EventCard({ c, onDone }: { c: EventCardData; onDone: () => void }) {
  return (
    <div key={c.key} className={`${styles.card} ${styles["card_" + c.kind]}`} onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}>
      <div className={styles.cardTag} style={{ background: c.color, color: c.ink }}>
        {c.title}
      </div>
      {(c.name || c.detail) && (
        <div className={styles.cardBody}>
          {c.name && <b>{c.name}</b>}
          {c.detail && <span>{c.detail}</span>}
        </div>
      )}
      {c.stat && <div className={styles.cardStat}>{c.stat}</div>}
    </div>
  );
}
