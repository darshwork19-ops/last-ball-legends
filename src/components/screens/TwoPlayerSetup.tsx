"use client";

import { useState } from "react";
import { DIFFICULTIES, FORMATS, GROUNDS, KITS } from "@/lib/game/config";
import { TEAMS, userTeam } from "@/lib/game/teams";
import type { DifficultyId, MatchConfig, TeamDef } from "@/lib/game/types";
import { Screen, Section, Segmented, TopBar } from "./common";
import Toss from "./Toss";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

export default function TwoPlayerSetup({ profile, go, onStart }: ScreenProps) {
  const [p1, setP1] = useState(profile.name || "Player 1");
  const [p2, setP2] = useState("Player 2");
  const [p2Team, setP2Team] = useState(TEAMS[1].id);
  const [overs, setOvers] = useState(1);
  const [diff, setDiff] = useState<DifficultyId>("semipro");
  const [groundId, setGroundId] = useState(profile.unlocked.grounds[0] ?? GROUNDS[0].id);
  const [tossing, setTossing] = useState(false);

  const fmt = FORMATS.find((f) => f.overs === overs) ?? FORMATS[0];
  const g = GROUNDS.find((x) => x.id === groundId) ?? GROUNDS[0];
  const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
  const t2 = TEAMS.find((t) => t.id === p2Team) ?? TEAMS[1];
  const n1 = p1.trim() || "Player 1";
  const n2 = p2.trim() || "Player 2";

  const start = (battingFirst: 0 | 1) => {
    const a = userTeam(n1, kit.primary, kit.secondary, `${n1}'s XI`, "P1");
    const b: TeamDef = { ...t2, id: "p2", name: `${n2}'s ${t2.name.split(" ").pop()}`, short: "P2", players: t2.players.map((pl, i) => (i === 0 ? { ...pl, name: n2 } : pl)) };
    const config: MatchConfig = {
      mode: "twoplayer",
      overs: fmt.overs,
      wickets: fmt.wickets,
      difficulty: diff,
      groundId: g.id,
      pitch: g.pitchBias,
      time: g.defaultTime,
      teams: [a, b],
      control: [{ who: "human", label: "P1" }, { who: "human", label: "P2" }],
      battingFirst,
      captainAI: false,
      seed: Math.floor(Math.random() * 1e9),
    };
    onStart(config);
  };

  return (
    <Screen>
      <TopBar title="2 Players" kicker="Pass and play on one device" onBack={() => go("menu")} profile={profile} />
      <div className={styles.setupGrid}>
        <div className={styles.setupMain}>
          <div className={styles.twoCol}>
            <Section title="Player 1">
              <input className={styles.input} value={p1} maxLength={14} onChange={(e) => setP1(e.target.value)} aria-label="Player 1 name" />
              <p className={styles.hint}>Plays in your Legends XI kit.</p>
            </Section>
            <Section title="Player 2">
              <input className={styles.input} value={p2} maxLength={14} onChange={(e) => setP2(e.target.value)} aria-label="Player 2 name" />
              <div className={styles.teamGrid}>
                {TEAMS.map((t) => (
                  <button key={t.id} className={`${styles.teamCard} ${styles.teamSmall} ${t.id === p2Team ? styles.selected : ""}`} onClick={() => setP2Team(t.id)} style={{ ["--team" as string]: t.primary, ["--team2" as string]: t.secondary }}>
                    <span className={styles.teamCrest}>{t.short}</span>
                  </button>
                ))}
              </div>
            </Section>
          </div>
          <Section title="Format">
            <Segmented value={overs} onChange={setOvers} options={FORMATS.slice(0, 3).map((f) => ({ value: f.overs, label: f.name, sub: `${f.wickets} wkts` }))} />
          </Section>
          <Section title="Ball speed and timing">
            <Segmented wrap value={diff} onChange={setDiff} options={DIFFICULTIES.map((d) => ({ value: d.id, label: d.name }))} />
            <p className={styles.hint}>Both players face the same conditions. One bats while the other bowls, then swap.</p>
          </Section>
          <Section title="Ground">
            <Segmented wrap value={groundId} onChange={setGroundId} options={GROUNDS.map((gr) => ({ value: gr.id, label: gr.name, disabled: !profile.unlocked.grounds.includes(gr.id) }))} />
          </Section>
        </div>
        <aside className={`${styles.panel} ${styles.setupSummary}`}>
          <span className={styles.kicker}>How it works</span>
          <ol className={styles.steps}>
            <li>Toss: Player 1 calls.</li>
            <li>The batter uses the shot buttons; the bowler picks a delivery, taps where to pitch it and times the release.</li>
            <li>Pass the device when the innings changes.</li>
          </ol>
          <button className={styles.primaryBtn} onClick={() => setTossing(true)}>Go to the toss</button>
        </aside>
      </div>
      {tossing ? <Toss sides={[n1, n2]} caller={0} aiSide={null} onDone={start} onCancel={() => setTossing(false)} /> : null}
    </Screen>
  );
}
