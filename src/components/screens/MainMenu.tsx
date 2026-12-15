"use client";

import { GAME_NAME, GAME_TAGLINE, KITS } from "@/lib/game/config";
import { dailyChallenge } from "@/lib/game/challenges";
import { userTeam } from "@/lib/game/teams";
import type { MatchConfig } from "@/lib/game/types";
import Backdrop from "./Backdrop";
import { CoinPill, Icon, LevelBadge, type AnyIcon } from "./common";
import type { ScreenId, ScreenProps } from "./types";
import styles from "./screens.module.css";

interface Tile {
  id: ScreenId;
  arg?: unknown;
  title: string;
  sub: string;
  icon: AnyIcon;
  accent: string;
}

export default function MainMenu({ profile, go, onStart, onFeedback }: ScreenProps) {
  const daily = dailyChallenge();
  const cup = profile.tournament;
  const tiles: Tile[] = [
    { id: "tournament", title: "Premier League", sub: cup && cup.stage !== "done" ? "Continue your season" : "10 teams. IPL-style season.", icon: "trophy", accent: "#f5c542" },
    { id: "challenges", title: "Challenges", sub: `${profile.stats.challengeStars}/36 stars`, icon: "target", accent: "#4fd1c5" },
    { id: "challenges", arg: "daily", title: "Daily Challenge", sub: profile.daily.challengeDone ? "Done today" : daily.name, icon: "calendar", accent: "#f08a5d" },
    { id: "practice", title: "Practice Nets", sub: "Batting and bowling", icon: "net", accent: "#8ab4f8" },
    { id: "twoplayer", title: "2 Players", sub: "Pass and play", icon: "users", accent: "#c792ea" },
  ];

  const startTutorial = () => {
    const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
    const me = userTeam(profile.name, kit.primary, kit.secondary);
    const config: MatchConfig = {
      mode: "tutorial",
      overs: 1,
      wickets: 10,
      difficulty: "rookie",
      groundId: "riverside",
      pitch: "flat",
      time: "day",
      teams: [me, { ...me, id: "nets", name: "Nets", short: "NET" }],
      control: [{ who: "human", label: profile.name || "You" }, { who: "ai", label: "Coach" }],
      battingFirst: 0,
      captainAI: false,
      seed: 7,
    };
    onStart(config);
  };

  return (
    <div className={`${styles.screen} ${styles.menuScreen}`}>
      <Backdrop groundId="harbour" time="night" still={profile.settings.reduceMotion} dim={0.35} />
      <div className={styles.menuLayout}>
        <header className={styles.menuHeader}>
          <button className={styles.profileChip} onClick={() => go("career")} aria-label="Career and profile">
            <span className={styles.avatarDot} style={{ background: (KITS.find((k) => k.id === profile.kit) ?? KITS[0]).primary }}>
              {(profile.name || "Y").slice(0, 1).toUpperCase()}
            </span>
            <span className={styles.profileName}>{profile.name || "You"}</span>
            <LevelBadge xp={profile.xp} compact />
          </button>
          <div className={styles.topRight}>
            <CoinPill coins={profile.coins} />
            <button className={styles.iconBtn} onClick={() => go("settings")} aria-label="Settings">
              <Icon name="gear" />
            </button>
          </div>
        </header>

        <div className={styles.menuMain}>
          <div className={styles.brand}>
            <span className={styles.kicker}>Floodlit cricket</span>
            <h1 className={styles.logo}>{GAME_NAME}</h1>
            <p className={styles.tagline}>{GAME_TAGLINE}</p>
            <button className={styles.heroBtn} onClick={() => go("quick")}>
              <Icon name="play" size={22} />
              <span>
                Quick Match
                <small>Pick a side, win the toss, play</small>
              </span>
            </button>
            {!profile.tutorialDone ? (
              <button className={styles.tutorialNudge} onClick={startTutorial}>
                New here? Play the 1-minute tutorial
              </button>
            ) : null}
          </div>

          <div className={styles.menuSide}>
            <nav className={styles.tileGrid} aria-label="Game modes">
              {tiles.map((t) => (
                <button key={t.title} className={styles.modeTile} style={{ ["--accent" as string]: t.accent }} onClick={() => go(t.id, t.arg)}>
                  <span className={styles.tileIcon}>
                    <Icon name={t.icon} size={22} />
                  </span>
                  <span className={styles.tileText}>
                    <b>{t.title}</b>
                    <small>{t.sub}</small>
                  </span>
                </button>
              ))}
            </nav>

            <div className={`${styles.panel} ${styles.missions}`}>
              <div className={styles.sectionHead}>
                <h2>Today&apos;s missions</h2>
                <small className={styles.muted}>Reset at midnight</small>
              </div>
              <ul>
                {profile.daily.missions.map((m) => (
                  <li key={m.id} className={m.done ? styles.missionDone : ""}>
                    <span className={styles.missionCheck}>{m.done ? <Icon name="check" size={14} /> : null}</span>
                    <span className={styles.missionText}>
                      {m.text}
                      <span className={styles.missionTrack}>
                        <span style={{ width: `${Math.min(100, (m.progress / m.target) * 100)}%` }} />
                      </span>
                    </span>
                    <small className={styles.missionReward}>
                      <Icon name="coin" size={12} /> {m.reward.coins}
                    </small>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <footer className={styles.menuFooter}>
          {([
            ["career", "Career", "chart"],
            ["locker", "Locker", "shirt"],
            ["howto", "How to play", "book"],
            ["settings", "Settings", "gear"],
          ] as [ScreenId, string, AnyIcon][]).map(([id, label, icon]) => (
            <button key={id} className={styles.footerBtn} onClick={() => go(id)}>
              <Icon name={icon} size={18} /> {label}
            </button>
          ))}
          {onFeedback ? (
            <button className={`${styles.footerBtn} ${styles.feedbackBtn}`} onClick={onFeedback}>
              <Icon name="heart" size={18} /> Give feedback
            </button>
          ) : null}
          <span className={styles.credit}>Made by Darsh Shah &amp; Vion Dsouza</span>
        </footer>
      </div>
    </div>
  );
}
