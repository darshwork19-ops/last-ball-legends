"use client";

import { useState } from "react";
import { AVATAR_SKIN, BATS, GROUNDS, KITS, PITCH_NAME, TIME_NAME } from "@/lib/game/config";
import type { Profile } from "@/lib/game/progress";
import { ConfirmButton, Icon, Screen, Section, Segmented, TopBar } from "./common";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

type Tab = "player" | "kits" | "bats" | "grounds";

function BatArt({ sticker, grip }: { sticker: string; grip: string }) {
  return (
    <svg viewBox="0 0 40 120" className={styles.batArt} aria-hidden="true">
      <rect x="17" y="2" width="6" height="34" rx="3" fill={grip} />
      <path d="M10 36h20l-1 78a4 4 0 01-4 4h-10a4 4 0 01-4-4z" fill="#e9cf98" stroke="#b8975a" />
      <rect x="12" y="50" width="16" height="22" rx="2" fill={sticker} />
      <rect x="12" y="92" width="16" height="8" rx="2" fill={sticker} opacity="0.8" />
    </svg>
  );
}

function KitArt({ primary, secondary, skin }: { primary: string; secondary: string; skin: string }) {
  return (
    <svg viewBox="0 0 80 90" className={styles.kitArt} aria-hidden="true">
      <circle cx="40" cy="20" r="11" fill={skin} />
      <path d="M28 18a12 12 0 0124 0v-2H28z" fill={primary} />
      <rect x="27" y="17" width="26" height="3" fill={secondary} />
      <path d="M22 36l10-5h16l10 5 8 18-9 4-4-8v34H27V50l-4 8-9-4z" fill={primary} />
      <path d="M32 31h16l-8 9z" fill={secondary} />
      <rect x="27" y="56" width="26" height="4" fill={secondary} />
    </svg>
  );
}

export default function LockerScreen({ profile, setProfile, go }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("player");
  const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
  const skin = AVATAR_SKIN[profile.skin] ?? AVATAR_SKIN[1];

  const buy = (kind: keyof Profile["unlocked"], id: string, cost: number, equip?: Partial<Profile>) => {
    if (profile.coins < cost) return;
    setProfile({ ...profile, ...equip, coins: profile.coins - cost, unlocked: { ...profile.unlocked, [kind]: [...profile.unlocked[kind], id] } });
  };

  return (
    <Screen>
      <TopBar title="Locker" kicker="Customise your player" onBack={() => go("menu")} profile={profile} />
      <div className={styles.lockerLayout}>
        <aside className={`${styles.panel} ${styles.lockerPreview}`}>
          <KitArt primary={kit.primary} secondary={kit.secondary} skin={skin} />
          <b className={styles.previewName}>{profile.name || "You"}</b>
          <small className={styles.muted}>{kit.name} · {(BATS.find((b) => b.id === profile.bat) ?? BATS[0]).name}</small>
          <p className={styles.hint}>Everything here is cosmetic. Coins never make you play better, only look better.</p>
        </aside>
        <div className={styles.lockerMain}>
          <Segmented value={tab} onChange={setTab} options={[{ value: "player", label: "Player" }, { value: "kits", label: "Kits" }, { value: "bats", label: "Bats" }, { value: "grounds", label: "Grounds" }]} />

          {tab === "player" ? (
            <>
              <Section title="Name">
                <input className={styles.input} value={profile.name} maxLength={14} onChange={(e) => setProfile({ ...profile, name: e.target.value })} aria-label="Player name" />
                <p className={styles.hint}>Shown on the scoreboard as your opener.</p>
              </Section>
              <Section title="Skin tone">
                <div className={styles.swatches}>
                  {AVATAR_SKIN.map((c, i) => (
                    <button key={c} className={`${styles.swatch} ${i === profile.skin ? styles.selected : ""}`} style={{ background: c }} onClick={() => setProfile({ ...profile, skin: i })} aria-label={`Skin tone ${i + 1}`} />
                  ))}
                </div>
              </Section>
            </>
          ) : null}

          {tab === "kits" ? (
            <div className={styles.shopGrid}>
              {KITS.map((k) => {
                const own = profile.unlocked.kits.includes(k.id);
                const on = profile.kit === k.id;
                return (
                  <div key={k.id} className={`${styles.shopItem} ${on ? styles.selected : ""}`}>
                    <KitArt primary={k.primary} secondary={k.secondary} skin={skin} />
                    <b>{k.name}</b>
                    {own ? (
                      <button className={styles.ghostBtn} disabled={on} onClick={() => setProfile({ ...profile, kit: k.id })}>{on ? "Wearing" : "Wear"}</button>
                    ) : (
                      <ConfirmButton disabled={profile.coins < k.cost} label={<><Icon name="coin" size={14} /> {k.cost}</>} confirmLabel={`Buy for ${k.cost}?`} onConfirm={() => buy("kits", k.id, k.cost, { kit: k.id })} />
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          {tab === "bats" ? (
            <div className={styles.shopGrid}>
              {BATS.map((b) => {
                const own = profile.unlocked.bats.includes(b.id);
                const on = profile.bat === b.id;
                return (
                  <div key={b.id} className={`${styles.shopItem} ${on ? styles.selected : ""}`}>
                    <BatArt sticker={b.sticker} grip={b.grip} />
                    <b>{b.name}</b>
                    {own ? (
                      <button className={styles.ghostBtn} disabled={on} onClick={() => setProfile({ ...profile, bat: b.id })}>{on ? "In hand" : "Use"}</button>
                    ) : (
                      <ConfirmButton disabled={profile.coins < b.cost} label={<><Icon name="coin" size={14} /> {b.cost}</>} confirmLabel={`Buy for ${b.cost}?`} onConfirm={() => buy("bats", b.id, b.cost, { bat: b.id })} />
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          {tab === "grounds" ? (
            <div className={styles.groundGrid}>
              {GROUNDS.map((g) => {
                const own = profile.unlocked.grounds.includes(g.id);
                return (
                  <div key={g.id} className={styles.groundCard} style={{ ["--stand" as string]: g.standColor, ["--grass" as string]: g.outfield[0], ["--grass2" as string]: g.outfield[1] }}>
                    <span className={styles.groundArt} aria-hidden="true" />
                    <b>{g.name}</b>
                    <small>{g.city} · {TIME_NAME[g.defaultTime]} · {PITCH_NAME[g.pitchBias]}</small>
                    {own ? (
                      <small className={styles.owned}><Icon name="check" size={12} /> Unlocked</small>
                    ) : (
                      <ConfirmButton disabled={profile.coins < g.cost} label={<><Icon name="coin" size={14} /> {g.cost}</>} confirmLabel={`Unlock for ${g.cost}?`} onConfirm={() => buy("grounds", g.id, g.cost)} />
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </Screen>
  );
}
