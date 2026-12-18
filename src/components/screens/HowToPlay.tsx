"use client";
// FIND THE FIXER: how to play, in six steps. Made by Darsh Shah and Vion Dsouza.
import type { ScreenProps } from "./types";
import styles from "./mystery.module.css";

const STEPS: { h: string; p: React.ReactNode }[] = [
  {
    h: "Read the intercepted text",
    p: "Each case starts with a text from the fixer to a bookie. It says which ball of an over the signal comes on. Remember that number.",
  },
  {
    h: "Bat to win the chase",
    p: (
      <>
        Hit as the ball reaches the gold ring. <b>Laptop:</b> arrow keys (↑ straight, ← leg side, → off side, ↓ block), hold <kbd>Shift</kbd> to loft it for six. <b>Phone:</b> tap the arrow buttons, and tap LOFT first to go for six.
      </>
    ),
  },
  {
    h: "Decide on each clue card",
    p: (
      <>
        After some balls the game stops and shows a camera clip of a suspect doing something odd, with the ball number. Does it match the text? Tap <b>Flag it</b> (<kbd>F</kbd>). Innocent? Tap <b>Nothing odd</b> (<kbd>N</kbd>). Flags are limited.
      </>
    ),
  },
  {
    h: "Question suspects between overs",
    p: "In the dressing room, tap a suspect and ask questions. Each answer becomes evidence. Flagged clips unlock sharper questions.",
  },
  {
    h: "Catch the lie",
    p: "Tap two pieces of evidence that disagree, like where someone says they were and what a witness saw. A match stamps LIED on the guilty suspect.",
  },
  {
    h: "Name the fixer",
    p: "At full time, accuse one suspect. You earn a star for naming the right one, a star for catching them lying, and a star for winning the chase.",
  },
];

export default function HowToPlay({ go }: ScreenProps) {
  return (
    <div className={styles.page}>
      <div className={styles.grain} aria-hidden />
      <header className={styles.top}>
        <button className={styles.back} onClick={() => go("menu")} aria-label="Back to the title screen">
          ← Title
        </button>
      </header>

      <section className={styles.hero}>
        <span className={styles.kicker}>How to play</span>
        <h1 className={styles.title}>
          Find the <span>Fixer</span>
        </h1>
        <p className={styles.lede}>Someone has fixed the final. You bat, and you investigate at the same time. Here&apos;s how a case works.</p>
      </section>

      <ol className={styles.rules}>
        {STEPS.map((s, i) => (
          <li key={s.h}>
            <span className={styles.step}>{String(i + 1).padStart(2, "0")}</span>
            <h3>{s.h}</h3>
            <p>{s.p}</p>
          </li>
        ))}
      </ol>

      <section className={styles.levelsNote}>
        <h2 className={styles.h2}>10 cases and a boss</h2>
        <p>
          Close a case to unlock the next. The early cases have a coach who explains each step. Later cases add more innocent suspects acting strangely, fewer flags and questions, a vaguer text, and a clock on each clue card. The boss case, <b>The Syndicate</b>, has all of it at once.
        </p>
      </section>

      <footer className={styles.go}>
        <div className={styles.goInfo}>
          <span className={styles.goKicker}>Ready?</span>
          <b>Case 1 · Opening Night</b>
        </div>
        <button className={styles.cta} onClick={() => go("mystery")}>
          To the case files ▶
        </button>
      </footer>
    </div>
  );
}
