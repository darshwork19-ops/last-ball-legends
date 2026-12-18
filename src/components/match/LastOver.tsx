"use client";
// Last Over mode on screen: the rival captain (portrait, what they just said, the chase) and the
// "Read the bowler" card you answer before every ball.
import { READS, READ_NAME, READ_TIP, type Read, type Rival, type Tell } from "@/lib/game/lastOver";
import styles from "./lastover.module.css";

export function RivalFace({ rival, size = 56 }: { rival: Rival; size?: number }) {
  // A simple drawn portrait: face, hair, cap in the rival's team colour
  const long = rival.id === "khan";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={styles.face}>
      <circle cx="32" cy="32" r="32" fill={rival.kit} />
      {long ? <path d="M14 34c0-14 8-22 18-22s18 8 18 22v18H14z" fill={rival.hair} /> : null}
      <rect x="27" y="44" width="10" height="10" fill={rival.skin} />
      <path d="M12 64c2-10 10-14 20-14s18 4 20 14z" fill="#f4f6fb" />
      <ellipse cx="32" cy="34" rx="13" ry="15" fill={rival.skin} />
      {!long ? <path d="M18 28c0-10 6-15 14-15s14 5 14 15c-3-4-8-6-14-6s-11 2-14 6z" fill={rival.hair} /> : <path d="M19 30c2-9 7-13 13-13s11 4 13 13c-4-5-8-7-13-7s-9 2-13 7z" fill={rival.hair} />}
      {rival.id === "singh" ? <path d="M17 24c2-9 8-13 15-13s13 4 15 13H17z M44 22h10v4H44z" fill="#0b3d36" /> : null}
      <ellipse cx="27" cy="34" rx="1.8" ry="2" fill="#1b1b1b" />
      <ellipse cx="37" cy="34" rx="1.8" ry="2" fill="#1b1b1b" />
      {rival.id === "rao" ? <g fill="none" stroke="#1b1b1b" strokeWidth="1.2"><circle cx="27" cy="34" r="4" /><circle cx="37" cy="34" r="4" /><path d="M31 34h2" /></g> : null}
      <path d={rival.id === "singh" ? "M26 42q6 4 12 0" : "M27 42q5 2 10-1"} fill="none" stroke="#5a2a1a" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function RivalStrip({
  rival,
  line,
  need,
  ballsLeft,
  wickets,
  level,
  read,
}: {
  rival: Rival;
  line: { text: string; key: number } | null;
  need: number | null;
  ballsLeft: number;
  wickets: number;
  level: number;
  read: { right: boolean; pick: Read | null; was: Read; key: number } | null;
}) {
  return (
    <div className={styles.strip}>
      <div className={styles.chase}>
        <span className={styles.level}>Level {level}</span>
        <b>
          {need !== null && need > 0 ? `${need} off ${ballsLeft}` : "Won!"}
        </b>
        <span className={styles.hearts} aria-label={`${wickets} wickets left`}>
          {Array.from({ length: wickets }, (_, i) => (
            <i key={i}>♥</i>
          ))}
        </span>
      </div>
      <div className={styles.rival}>
        <RivalFace rival={rival} size={52} />
        <div className={styles.who}>
          <b>{rival.name}</b>
          <small>&ldquo;{rival.nickname}&rdquo; · rival captain</small>
        </div>
      </div>
      {line ? (
        <p key={line.key} className={styles.bubble}>
          {line.text}
        </p>
      ) : null}
      {read && read.pick ? (
        <p key={read.key} className={`${styles.readBadge} ${read.right ? styles.right : styles.wrong}`}>
          {read.right ? `READ IT! ${READ_NAME[read.was]}: slower ball, bigger timing window` : `FOOLED! It's ${READ_NAME[read.was].toLowerCase()}, not ${READ_NAME[read.pick].toLowerCase()}`}
        </p>
      ) : null}
    </div>
  );
}

export function ReadCard({ rival, tell, first, onPick }: { rival: Rival; tell: Tell; first: boolean; onPick: (r: Read | null) => void }) {
  return (
    <div className={styles.readWrap} role="dialog" aria-label="Read the bowler">
      <div className={styles.readCard}>
        <div className={styles.readHead}>
          <RivalFace rival={rival} size={44} />
          <div>
            <span className={styles.kicker}>Read the bowler</span>
            <p className={styles.quote}>
              {rival.name.split(" ")[0]}: &ldquo;{tell.line}&rdquo;
            </p>
          </div>
        </div>
        <p className={styles.ask}>{first ? "Guess where the ball will land. Guess right and it comes slower, with a bigger timing window. Careful: rivals bluff." : "Where will it land? Truth or bluff?"}</p>
        <div className={styles.choices}>
          {READS.map((r, i) => (
            <button key={r} className={styles.choice} onClick={() => onPick(r)}>
              <kbd>{i + 1}</kbd>
              <b>{READ_NAME[r]}</b>
              <small>{READ_TIP[r]}</small>
            </button>
          ))}
        </div>
        <button className={styles.skip} onClick={() => onPick(null)}>
          No guess, just bowl <kbd>Enter</kbd>
        </button>
      </div>
    </div>
  );
}
