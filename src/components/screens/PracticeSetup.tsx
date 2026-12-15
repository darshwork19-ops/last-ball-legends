"use client";

import { useState } from "react";
import { DIFFICULTIES, GROUNDS, KITS, STYLE_NAME } from "@/lib/game/config";
import { TEAMS, userTeam } from "@/lib/game/teams";
import type { BowlStyle, DifficultyId, MatchConfig, PitchType } from "@/lib/game/types";
import { Icon, Screen, Section, Segmented, TopBar } from "./common";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

export default function PracticeSetup({ profile, go, onStart }: ScreenProps) {
  const [role, setRole] = useState<"bat" | "bowl">("bat");
  const [style, setStyle] = useState<BowlStyle | "random">("random");
  const [diff, setDiff] = useState<DifficultyId>(profile.settings.defaultDifficulty);
  const [pitch, setPitch] = useState<PitchType>("flat");

  const start = () => {
    const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
    const me = userTeam(profile.name, kit.primary, kit.secondary);
    const nets = TEAMS[Math.floor(Math.random() * TEAMS.length)];
    const config: MatchConfig = {
      mode: "practice",
      overs: 20,
      wickets: 10,
      difficulty: diff,
      groundId: "riverside",
      pitch,
      time: "day",
      teams: [me, nets],
      control: [{ who: "human", label: profile.name || "You" }, { who: "ai", label: "Nets" }],
      battingFirst: role === "bat" ? 0 : 1,
      captainAI: false,
      seed: Math.floor(Math.random() * 1e9),
      preset: style === "random" ? undefined : { bowlerStyle: style },
    };
    onStart(config);
  };

  return (
    <Screen>
      <TopBar title="Practice Nets" kicker="No pressure, no scoreboard" onBack={() => go("menu")} profile={profile} />
      <div className={styles.setupGrid}>
        <div className={styles.setupMain}>
          <Section title="What do you want to work on?">
            <div className={styles.roleGrid}>
              <button className={`${styles.roleCard} ${role === "bat" ? styles.selected : ""}`} onClick={() => setRole("bat")}>
                <Icon name="bat" size={30} />
                <b>Batting nets</b>
                <small>Face as many balls as you like. Every shot shows how early or late you were, in milliseconds.</small>
              </button>
              <button className={`${styles.roleCard} ${role === "bowl" ? styles.selected : ""}`} onClick={() => setRole("bowl")}>
                <Icon name="ball" size={30} />
                <b>Bowling nets</b>
                <small>Bowl at an AI batter. Practise your lines, lengths and release timing.</small>
              </button>
            </div>
          </Section>
          <Section title={role === "bat" ? "Bowler to face" : "Your bowling style"}>
            <Segmented wrap value={style} onChange={setStyle} options={[{ value: "random", label: "Mixed" }, ...(Object.keys(STYLE_NAME) as BowlStyle[]).map((s) => ({ value: s, label: STYLE_NAME[s] }))]} />
          </Section>
          <Section title="Pitch">
            <Segmented value={pitch} onChange={setPitch} options={[{ value: "flat", label: "Flat" }, { value: "green", label: "Green" }, { value: "dry", label: "Dry" }]} />
          </Section>
          <Section title="Difficulty">
            <Segmented wrap value={diff} onChange={setDiff} options={DIFFICULTIES.map((d) => ({ value: d.id, label: d.name }))} />
            <p className={styles.hint}>{DIFFICULTIES.find((d) => d.id === diff)?.blurb}</p>
          </Section>
        </div>
        <aside className={`${styles.panel} ${styles.setupSummary}`}>
          <span className={styles.kicker}>Nets at {GROUNDS[0].name}</span>
          <p className={styles.muted}>Practice earns a little XP but never counts towards your career record. Leave any time from the pause menu.</p>
          <button className={styles.primaryBtn} onClick={start}>Start nets</button>
        </aside>
      </div>
    </Screen>
  );
}
