"use client";
// FIND THE FIXER: the cold open, then the case files (levels 1-10 and the boss case).
// Made by Darsh Shah and Vion Dsouza.
import { useEffect, useState } from "react";
import { SuspectFace } from "@/components/match/Mystery";
import { BOSS_LEVEL, CASE_LEVELS, SUSPECTS, SUSPECT_ORDER, caseLevel, caseRecord, levelOpen, mysteryConfig, totalCaseStars, type CaseRecord } from "@/lib/game/mystery";
import { sfx, unlockAudio } from "@/lib/game/sound";
import type { ScreenProps } from "./types";
import styles from "./mystery.module.css";

const COLD_OPEN = [
  "Legends Premier League final. Harbour Lights Stadium. 9:47 pm.",
  "Forty thousand people. One trophy.",
  "And somebody in this stadium has fixed the match.",
  "You're the star batter. You're the only one who's noticed.",
];

const SEEN_KEY = "lbl-coldopen-seen";

export default function MysteryScreen({ profile, go, onStart, arg }: ScreenProps) {
  const [line, setLine] = useState(0);
  const [chars, setChars] = useState(0);
  const [brief, setBrief] = useState(false);
  const [rec, setRec] = useState<CaseRecord>({ played: 0, solved: 0, best: 0, levels: {} });
  const [sel, setSel] = useState(1);

  useEffect(() => {
    const r = caseRecord();
    const highest = CASE_LEVELS.filter((l) => levelOpen(r, l.n)).at(-1)?.n ?? 1;
    const asked = typeof arg === "number" && levelOpen(r, arg) ? arg : null;
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === "1";
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode */
    }
    /* eslint-disable react-hooks/set-state-in-effect */
    setRec(r);
    setSel(asked ?? highest);
    // the cold open plays once a visit; coming back from a case goes straight to the files
    if (seen || asked) setBrief(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [arg]);

  // typewriter cold open
  useEffect(() => {
    if (brief) return;
    const text = COLD_OPEN[line];
    if (chars < text.length) {
      const t = window.setTimeout(() => {
        setChars((c) => c + 1);
        if (chars % 3 === 0) sfx.typeTick();
      }, 34);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => {
      if (line + 1 < COLD_OPEN.length) {
        setLine(line + 1);
        setChars(0);
      } else {
        setBrief(true);
        sfx.sting();
      }
    }, line === COLD_OPEN.length - 1 ? 1400 : 900);
    return () => window.clearTimeout(t);
  }, [line, chars, brief]);

  const skip = () => {
    unlockAudio();
    if (!brief) {
      setBrief(true);
      sfx.sting();
    }
  };

  const L = caseLevel(sel);
  const stars = totalCaseStars(rec);
  const start = () => {
    unlockAudio();
    onStart(mysteryConfig(profile, sel));
  };
  const pickCase = (n: number) => {
    if (!levelOpen(rec, n)) {
      sfx.buzz();
      return;
    }
    sfx.click();
    setSel(n);
  };

  if (!brief) {
    return (
      <div className={styles.cold} onClick={skip} role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " " || e.key === "Escape") && skip()} aria-label="Skip the intro">
        <div className={styles.grain} aria-hidden />
        <div className={styles.coldLines}>
          {COLD_OPEN.slice(0, line + 1).map((t, i) => (
            <p key={i} className={i === COLD_OPEN.length - 1 ? styles.coldLast : ""}>
              {i < line ? t : t.slice(0, chars)}
              {i === line ? <i className={styles.caret} aria-hidden /> : null}
            </p>
          ))}
        </div>
        <span className={styles.skip}>Tap or press Enter to skip</span>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.grain} aria-hidden />
      <header className={styles.top}>
        <button className={styles.back} onClick={() => go("menu")} aria-label="Back to the title screen">
          ← Title
        </button>
        <span className={styles.record}>
          <b>{stars}</b> / {CASE_LEVELS.length * 3} stars · {Object.keys(rec.levels).length} of {CASE_LEVELS.length} cases closed
        </span>
      </header>

      <section className={styles.hero}>
        <span className={styles.kicker}>A cricket mystery</span>
        <h1 className={styles.title}>
          Find the <span>Fixer</span>
        </h1>
        <p className={styles.lede}>Every case is a final someone has fixed. Bat, spot the signals, catch the lie, and name the fixer before the last ball.</p>
      </section>

      <section aria-label="Case files">
        <h2 className={styles.h2}>Case files</h2>
        <div className={styles.cases}>
          {CASE_LEVELS.map((c) => {
            const open = levelOpen(rec, c.n);
            const got = rec.levels[c.n] ?? 0;
            return (
              <button
                key={c.n}
                className={`${styles.caseCard} ${sel === c.n ? styles.caseOn : ""} ${open ? "" : styles.caseLocked} ${c.boss ? styles.caseBoss : ""}`}
                onClick={() => pickCase(c.n)}
                aria-pressed={sel === c.n}
                aria-label={`${c.boss ? "Boss case" : `Case ${c.n}`}: ${c.title}. ${open ? `${got} of 3 stars` : `Locked: close case ${c.n - 1} first`}`}
              >
                <span className={styles.caseNum}>{c.boss ? "BOSS" : String(c.n).padStart(2, "0")}</span>
                <b>{c.title}</b>
                <span className={styles.caseStars} aria-hidden>
                  {open ? [0, 1, 2].map((i) => <i key={i} className={i < got ? styles.starOn : ""}>★</i>) : <span className={styles.lock}>🔒 Locked</span>}
                </span>
                {got > 0 ? <span className={styles.closedStamp}>CLOSED</span> : null}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label="The suspects">
        <h2 className={styles.h2}>The suspects</h2>
        <div className={styles.lineup}>
          {SUSPECT_ORDER.map((id, i) => {
            const s = SUSPECTS[id];
            return (
              <article key={id} className={styles.card} style={{ ["--d" as string]: `${i * 90}ms`, ["--tilt" as string]: `${[-2.5, 1.5, -1, 2.5, -1.8][i]}deg` }}>
                <SuspectFace s={s} size={120} />
                <b>{s.name}</b>
                <small>{s.role}</small>
                <p>{s.motive}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className={styles.how} aria-label="How it works">
        <div>
          <span className={styles.step}>01</span>
          <h3>Bat, and watch</h3>
          <p>Chase the target in 3 overs. The fixer signals a bookie&apos;s runner during play. When a camera cuts to something strange, tap Flag (or press <kbd>F</kbd> on a keyboard). Flags are limited.</p>
        </div>
        <div>
          <span className={styles.step}>02</span>
          <h3>Question them</h3>
          <p>Between overs, question the suspects. Flagged moments and intercepted texts unlock sharper questions.</p>
        </div>
        <div>
          <span className={styles.step}>03</span>
          <h3>Catch the lie</h3>
          <p>Tap two pieces of evidence that clash. The guilty one keeps their story straight, but it can&apos;t match the facts.</p>
        </div>
        <div>
          <span className={styles.step}>04</span>
          <h3>Name the fixer</h3>
          <p>At full time, accuse one suspect. The culprit changes every time, so replaying a case is a new mystery. Close a case to unlock the next.</p>
        </div>
      </section>

      <footer className={`${styles.go} ${L.boss ? styles.goBoss : ""}`}>
        <div className={styles.goInfo}>
          <span className={styles.goKicker}>{L.boss ? "Boss case" : `Case ${L.n} of ${BOSS_LEVEL - 1}`}</span>
          <b>{L.title}</b>
          <p>{L.blurb}</p>
          <ul className={styles.goFacts}>
            <li>
              Chase <b>{L.target}</b> in 3 overs
            </li>
            <li>
              <b>{L.wickets}</b> wickets
            </li>
            <li>
              <b>{L.flags}</b> flags
            </li>
            <li>
              <b>{L.questions}</b> questions a break
            </li>
          </ul>
        </div>
        <button className={styles.cta} onClick={start}>
          {L.boss ? "Face the Syndicate ▶" : "Open the case ▶"}
        </button>
      </footer>
    </div>
  );
}
