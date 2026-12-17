"use client";

import { DIFFICULTIES } from "@/lib/game/config";
import { defaultProfile, type Settings, type ViewMode } from "@/lib/game/progress";
import type { RunningMode } from "@/lib/game/types";
import { ConfirmButton, Screen, Section, Segmented, TopBar } from "./common";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

function Slider({ label, value, onChange, disabled }: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <label className={styles.sliderRow}>
      <span>{label}</span>
      <input type="range" min={0} max={100} value={Math.round(value * 100)} disabled={disabled} onChange={(e) => onChange(Number(e.target.value) / 100)} />
      <output>{Math.round(value * 100)}</output>
    </label>
  );
}

function Toggle({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className={styles.toggleRow} role="switch" aria-checked={value} onClick={() => onChange(!value)}>
      <span>
        {label}
        {sub ? <small>{sub}</small> : null}
      </span>
      <i className={`${styles.switch} ${value ? styles.switchOn : ""}`} />
    </button>
  );
}

export default function SettingsScreen({ profile, setProfile, go }: ScreenProps) {
  const s = profile.settings;
  const set = (patch: Partial<Settings>) => setProfile({ ...profile, settings: { ...s, ...patch } });

  return (
    <Screen>
      <TopBar title="Settings" onBack={() => go("menu")} profile={profile} />
      <div className={styles.settingsGrid}>
        <div className={styles.panel}>
          <Section title="Sound">
            <Toggle label="Mute everything" sub="Shortcut in a match: M" value={s.muted} onChange={(v) => set({ muted: v })} />
            <Slider label="Master" value={s.master} onChange={(v) => set({ master: v })} disabled={s.muted} />
            <Slider label="Effects" value={s.sfx} onChange={(v) => set({ sfx: v })} disabled={s.muted} />
            <Slider label="Crowd" value={s.crowd} onChange={(v) => set({ crowd: v })} disabled={s.muted} />
            <Toggle label="Umpire and announcer voice" sub="Uses your browser's speech voice" value={s.voice} onChange={(v) => set({ voice: v })} />
          </Section>
        </div>
        <div className={styles.panel}>
          <Section title="Gameplay">
            <span className={styles.fieldLabel}>Default difficulty</span>
            <Segmented wrap value={s.defaultDifficulty} onChange={(v) => set({ defaultDifficulty: v })} options={DIFFICULTIES.map((d) => ({ value: d.id, label: d.name }))} />
            <span className={styles.fieldLabel}>Running between wickets</span>
            <Segmented<RunningMode>
              value={s.running}
              onChange={(v) => set({ running: v })}
              options={[
                { value: "safe", label: "Safe", sub: "Only clear runs" },
                { value: "aggressive", label: "Aggressive", sub: "Push for tight runs, risk run-outs" },
              ]}
            />
            <span className={styles.fieldLabel}>Match camera</span>
            <Segmented<ViewMode>
              value={s.view}
              onChange={(v) => set({ view: v })}
              options={[
                { value: "behind", label: "Broadcast", sub: "3D, behind the batter (best)" },
                { value: "pov", label: "Batter's eye", sub: "3D, through the helmet" },
                { value: "tv", label: "TV camera", sub: "3D, behind the bowler" },
                { value: "classic", label: "Classic 2D", sub: "Lightest on old phones" },
              ]}
            />
            <Toggle label="Action replays" sub="Slow-motion replay of every six and big wicket (any key skips)" value={s.replays !== false} onChange={(v) => set({ replays: v })} />
            <Toggle label="Reduce motion" sub="Calmer menus, less camera shake" value={s.reduceMotion} onChange={(v) => set({ reduceMotion: v })} />
          </Section>
        </div>
        <div className={styles.panel}>
          <Section title="Data">
            <p className={styles.hint}>Progress is saved in this browser only. Clearing site data removes it.</p>
            <button className={styles.ghostBtn} onClick={() => setProfile({ ...profile, tutorialDone: false })}>Show the tutorial prompt again</button>
            <ConfirmButton
              label="Reset all progress"
              confirmLabel="Tap again: this deletes everything"
              onConfirm={() => setProfile({ ...defaultProfile(), settings: s })}
            />
          </Section>
        </div>
      </div>
    </Screen>
  );
}
