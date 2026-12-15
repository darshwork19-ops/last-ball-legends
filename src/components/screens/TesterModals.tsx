"use client";
// Play-testing: a one-time tester sign-in, and a short feedback form.

import { useState } from "react";
import type { Profile } from "@/lib/game/progress";
import { newTesterId, track } from "@/lib/telemetry";
import styles from "./screens.module.css";

const PLAYS = ["Never", "Sometimes", "Often"];

export function SignInModal({ profile, setProfile }: { profile: Profile; setProfile: (p: Profile) => void }) {
  const [name, setName] = useState(profile.name !== "You" ? profile.name : "");
  const [plays, setPlays] = useState("");
  const ok = name.trim().length >= 2 && plays;
  const submit = () => {
    if (!ok) return;
    const tester = { id: newTesterId(), name: name.trim().slice(0, 30), plays, signedInAt: new Date().toISOString() };
    const next = { ...profile, name: tester.name, tester };
    setProfile(next);
    track(next, "signin", { playsCricketGames: plays });
  };
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="signin-title">
      <form
        className={`${styles.panel} ${styles.testerPanel}`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <span className={styles.kicker}>Play-test sign in</span>
        <h2 id="signin-title">Welcome to Last Ball Legends</h2>
        <label className={styles.testerField}>
          <span>Your name</span>
          <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus placeholder="First name is fine" />
        </label>
        <div className={styles.testerField}>
          <span>How often do you play cricket games?</span>
          <div className={styles.choiceRow}>
            {PLAYS.map((p) => (
              <button type="button" key={p} className={`${styles.choice} ${plays === p ? styles.choiceOn : ""}`} aria-pressed={plays === p} onClick={() => setPlays(p)}>
                {p}
              </button>
            ))}
          </div>
        </div>
        <p className={styles.hint}>
          We&apos;re testing the game. We save your name, your device type, your match scores and any feedback you send, so we can improve it. Nothing else.
        </p>
        <button className={styles.primaryBtn} type="submit" disabled={!ok}>
          Start playing
        </button>
      </form>
    </div>
  );
}

const CONTROLS = ["Easy", "OK", "Hard"];
const LEVEL = ["Too easy", "Just right", "Too hard"];

export function FeedbackModal({ profile, setProfile, onClose, after }: { profile: Profile; setProfile: (p: Profile) => void; onClose: () => void; after?: string }) {
  const [stars, setStars] = useState(0);
  const [controls, setControls] = useState("");
  const [level, setLevel] = useState("");
  const [liked, setLiked] = useState("");
  const [fix, setFix] = useState("");
  const [sent, setSent] = useState(false);
  const ok = stars > 0 && controls && level;
  const submit = () => {
    if (!ok) return;
    track(profile, "feedback", { stars, controls, difficulty: level, liked: liked.trim().slice(0, 500), fix: fix.trim().slice(0, 500), after: after ?? "menu" });
    setProfile({ ...profile, feedbackCount: (profile.feedbackCount ?? 0) + 1 });
    setSent(true);
    setTimeout(onClose, 1400);
  };
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="fb-title">
      <form
        className={`${styles.panel} ${styles.testerPanel}`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {sent ? (
          <>
            <h2 id="fb-title">Thank you!</h2>
            <p className={styles.muted}>Your feedback has been sent to Darsh &amp; Vion.</p>
          </>
        ) : (
          <>
            <span className={styles.kicker}>Quick feedback · 30 seconds</span>
            <h2 id="fb-title">How was it{profile.tester ? `, ${profile.tester.name}` : ""}?</h2>
            <div className={styles.testerField}>
              <span>Overall</span>
              <div className={styles.starRow} role="radiogroup" aria-label="Overall rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button type="button" key={n} role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={`${styles.star} ${n <= stars ? styles.starOn : ""}`} onClick={() => setStars(n)}>
                    ★
                  </button>
                ))}
              </div>
            </div>
            <Choice label="The batting controls were" options={CONTROLS} value={controls} onChange={setControls} />
            <Choice label="The difficulty was" options={LEVEL} value={level} onChange={setLevel} />
            <label className={styles.testerField}>
              <span>What did you like?</span>
              <textarea className={styles.input} rows={2} value={liked} onChange={(e) => setLiked(e.target.value)} maxLength={500} />
            </label>
            <label className={styles.testerField}>
              <span>What should we fix or add?</span>
              <textarea className={styles.input} rows={2} value={fix} onChange={(e) => setFix(e.target.value)} maxLength={500} />
            </label>
            <div className={styles.testerActions}>
              <button type="button" className={styles.ghostBtn} onClick={onClose}>
                Not now
              </button>
              <button className={styles.primaryBtn} type="submit" disabled={!ok}>
                Send feedback
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

function Choice({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className={styles.testerField}>
      <span>{label}</span>
      <div className={styles.choiceRow}>
        {options.map((o) => (
          <button type="button" key={o} className={`${styles.choice} ${value === o ? styles.choiceOn : ""}`} aria-pressed={value === o} onClick={() => onChange(o)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
