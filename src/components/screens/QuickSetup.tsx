"use client";

import { useState } from "react";
import { DIFFICULTIES, FORMATS, GROUNDS, KITS, PITCH_INFO, PITCH_NAME, TIME_NAME } from "@/lib/game/config";
import { TEAMS, userTeam } from "@/lib/game/teams";
import type { DifficultyId, MatchConfig, PitchType, TimeOfDay } from "@/lib/game/types";
import { Icon, Screen, Section, Segmented, TopBar } from "./common";
import Toss from "./Toss";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

export default function QuickSetup({ profile, go, onStart }: ScreenProps) {
  const [opp, setOpp] = useState(TEAMS[0].id);
  const [overs, setOvers] = useState(2);
  const [diff, setDiff] = useState<DifficultyId>(profile.settings.defaultDifficulty);
  const [groundId, setGroundId] = useState(profile.unlocked.grounds[0] ?? GROUNDS[0].id);
  const [pitch, setPitch] = useState<PitchType | "auto">("auto");
  const [time, setTime] = useState<TimeOfDay | "auto">("auto");
  const [tossing, setTossing] = useState(false);

  const g = GROUNDS.find((x) => x.id === groundId) ?? GROUNDS[0];
  const fmt = FORMATS.find((f) => f.overs === overs) ?? FORMATS[1];
  const them = TEAMS.find((t) => t.id === opp) ?? TEAMS[0];
  const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];

  const start = (battingFirst: 0 | 1) => {
    const me = userTeam(profile.name, kit.primary, kit.secondary);
    const config: MatchConfig = {
      mode: "quick",
      overs: fmt.overs,
      wickets: fmt.wickets,
      difficulty: diff,
      groundId: g.id,
      pitch: pitch === "auto" ? g.pitchBias : pitch,
      time: time === "auto" ? g.defaultTime : time,
      teams: [me, them],
      control: [{ who: "human", label: profile.name || "You" }, { who: "ai", label: them.short }],
      battingFirst,
      captainAI: true,
      seed: Math.floor(Math.random() * 1e9),
    };
    onStart(config);
  };

  return (
    <Screen>
      <TopBar title="Quick Match" kicker="Match setup" onBack={() => go("menu")} profile={profile} />
      <div className={styles.setupGrid}>
        <div className={styles.setupMain}>
          <Section title="Opponent">
            <div className={styles.teamGrid}>
              {TEAMS.map((t) => (
                <button key={t.id} className={`${styles.teamCard} ${t.id === opp ? styles.selected : ""}`} onClick={() => setOpp(t.id)} style={{ ["--team" as string]: t.primary, ["--team2" as string]: t.secondary }}>
                  <span className={styles.teamCrest}>{t.short}</span>
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          </Section>

          <Section title="Format">
            <Segmented value={overs} onChange={setOvers} options={FORMATS.map((f) => ({ value: f.overs, label: f.name, sub: `${f.overs} over${f.overs > 1 ? "s" : ""} · ${f.wickets} wkts` }))} />
          </Section>

          <Section title="Difficulty">
            <div className={styles.diffGrid}>
              {DIFFICULTIES.map((d, i) => (
                <button key={d.id} className={`${styles.diffCard} ${d.id === diff ? styles.selected : ""}`} onClick={() => setDiff(d.id)}>
                  <span className={styles.diffPips} aria-hidden="true">
                    {DIFFICULTIES.map((_, j) => (
                      <i key={j} className={j <= i ? styles.pipOn : ""} />
                    ))}
                  </span>
                  <b>{d.name}</b>
                  <small>{d.blurb}</small>
                </button>
              ))}
            </div>
          </Section>

          <Section title="Ground">
            <div className={styles.groundGrid}>
              {GROUNDS.map((gr) => {
                const locked = !profile.unlocked.grounds.includes(gr.id);
                return (
                  <button
                    key={gr.id}
                    disabled={locked}
                    className={`${styles.groundCard} ${gr.id === groundId ? styles.selected : ""}`}
                    onClick={() => setGroundId(gr.id)}
                    style={{ ["--stand" as string]: gr.standColor, ["--grass" as string]: gr.outfield[0], ["--grass2" as string]: gr.outfield[1] }}
                  >
                    <span className={styles.groundArt} aria-hidden="true" />
                    <b>{gr.name}</b>
                    <small>{locked ? <><Icon name="lock" size={12} /> {gr.cost} coins in the Locker</> : `${gr.city} · ${gr.capacity}`}</small>
                  </button>
                );
              })}
            </div>
          </Section>

          <div className={styles.twoCol}>
            <Section title="Pitch">
              <Segmented wrap value={pitch} onChange={setPitch} options={[{ value: "auto", label: "Ground's own" }, ...(["flat", "green", "dry"] as PitchType[]).map((p) => ({ value: p, label: PITCH_NAME[p] }))]} />
              <p className={styles.hint}>{PITCH_INFO[pitch === "auto" ? g.pitchBias : pitch]}</p>
            </Section>
            <Section title="Conditions">
              <Segmented wrap value={time} onChange={setTime} options={[{ value: "auto", label: "Ground's own" }, ...(["day", "dusk", "night", "overcast"] as TimeOfDay[]).map((t) => ({ value: t, label: TIME_NAME[t] }))]} />
              <p className={styles.hint}>{(time === "auto" ? g.defaultTime : time) === "overcast" ? "Cloud cover: the ball swings more." : "Floodlights and twilight help swing a little."}</p>
            </Section>
          </div>
        </div>

        <aside className={`${styles.panel} ${styles.setupSummary}`}>
          <span className={styles.kicker}>Match card</span>
          <div className={styles.versus}>
            <span className={styles.vsTeam} style={{ ["--team" as string]: kit.primary }}>
              <i className={styles.teamCrest}>LEG</i>
              Legends XI
            </span>
            <span className={styles.vs}>vs</span>
            <span className={styles.vsTeam} style={{ ["--team" as string]: them.primary }}>
              <i className={styles.teamCrest}>{them.short}</i>
              {them.name}
            </span>
          </div>
          <dl className={styles.facts}>
            <div><dt>Format</dt><dd>{fmt.name}</dd></div>
            <div><dt>Difficulty</dt><dd>{DIFFICULTIES.find((d) => d.id === diff)?.name}</dd></div>
            <div><dt>Venue</dt><dd>{g.name}</dd></div>
            <div><dt>Pitch</dt><dd>{PITCH_NAME[pitch === "auto" ? g.pitchBias : pitch]}</dd></div>
            <div><dt>Conditions</dt><dd>{TIME_NAME[time === "auto" ? g.defaultTime : time]}</dd></div>
          </dl>
          <button className={styles.primaryBtn} onClick={() => setTossing(true)}>
            Go to the toss
          </button>
        </aside>
      </div>
      {tossing ? <Toss sides={["Legends XI", them.name]} caller={0} aiSide={1} onDone={start} onCancel={() => setTossing(false)} /> : null}
    </Screen>
  );
}
