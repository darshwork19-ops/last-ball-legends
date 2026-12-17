"use client";

import { useState } from "react";
import { KITS, SHOTS_CONFIG } from "@/lib/game/config";
import { userTeam } from "@/lib/game/teams";
import { Icon, Screen, Segmented, TopBar } from "./common";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

const SHOT_DIR: Record<string, string> = {
  defend: "Dead bat. Rarely out, rarely scores.",
  straight: "Back past the bowler, along the ground.",
  cover: "Through the off side, along the ground.",
  flick: "Wristy, through mid-wicket.",
  pull: "Square on the leg side, in the air: risky, rewarding.",
  hook: "Fine leg, high in the air: big risk, big reward.",
  sweep: "Down on one knee to square leg. Best against spin.",
  lofted: "Over the infield for six. Mistime it and it's a catch.",
};

export default function HowToPlay({ profile, go, onStart }: ScreenProps) {
  const [tab, setTab] = useState<"bat" | "bowl" | "field" | "controls">("bat");

  const tutorial = () => {
    const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
    const me = userTeam(profile.name, kit.primary, kit.secondary);
    onStart({
      mode: "tutorial", overs: 1, wickets: 10, difficulty: "rookie", groundId: "riverside", pitch: "flat", time: "day",
      teams: [me, { ...me, id: "nets", name: "Nets", short: "NET" }],
      control: [{ who: "human", label: profile.name || "You" }, { who: "ai", label: "Coach" }],
      battingFirst: 0, captainAI: false, seed: 7,
    });
  };

  return (
    <Screen>
      <TopBar title="How to play" onBack={() => go("menu")} profile={profile} right={<button className={styles.ghostBtn} onClick={tutorial}><Icon name="play" size={16} /> Tutorial</button>} />
      <div className={styles.howLayout}>
        <Segmented value={tab} onChange={setTab} options={[{ value: "bat", label: "Batting" }, { value: "bowl", label: "Bowling" }, { value: "field", label: "Runs & wickets" }, { value: "controls", label: "Controls" }]} />

        {tab === "bat" ? (
          <div className={styles.howGrid}>
            <div className={styles.panel}>
              <h3>1. Read the ball</h3>
              <p>As the bowler lets go you see the delivery, its speed, and on easier levels a marker where it will pitch. Full balls are for driving, short balls for pulling and hooking, spinners for sweeping.</p>
              <h3>2. Pick your shot</h3>
              <p>Choose the shot that suits the length and line. The wrong shot gets edged, missed or caught. <b>HIT</b> plays the safest good shot for you, but never goes aerial.</p>
              <h3>3. Time it</h3>
              <p>Watch the <b>timing bar</b> under the pitch: the white ball slides along as the real ball comes at you. Hit when it is in the <b>gold zone</b>. <b>Perfect</b> timing hits hardest; <b>Early</b> sends it squarer to leg, <b>Late</b> finer on the off side.</p>
              <p>Shots you choose yourself and time well fill the <b>Legend meter</b>. When it&apos;s full, your next good-or-better shot becomes a perfect <b>Legend shot</b>. Edges and wickets drain it, and the SAFE button never fills it.</p>
            </div>
            <div className={`${styles.panel} ${styles.shotTable}`}>
              <h3>Shot guide</h3>
              <ul>
                {SHOTS_CONFIG.map((s) => (
                  <li key={s.id}>
                    <kbd>{s.key}</kbd>
                    <span>
                      <b>{s.name}</b> <span className={s.aerial ? styles.riskTag : styles.safeTag}>{s.aerial ? "Aerial" : "Ground"}</span>
                      <small>{s.hint}. {SHOT_DIR[s.id]}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}

        {tab === "bowl" ? (
          <div className={styles.howGrid}>
            <div className={styles.panel}>
              <h3>Choose the delivery</h3>
              <p>Fast bowlers have yorkers, bouncers and slower balls; swing bowlers move it in the air; spinners turn it off the pitch. Dry pitches help spin, green pitches and cloud help seam and swing.</p>
              <h3>Aim</h3>
              <p>Tap the pitch where you want the ball to land. Close to the batter is a yorker or full ball; further back is good length; near your end is short.</p>
              <h3>Release</h3>
              <p>Tap when the moving marker is in the green zone. A poor release drifts off target and can become a wide, a full toss or a no-ball (next ball is a free hit).</p>
            </div>
            <div className={styles.panel}>
              <h3>Bowling plans</h3>
              <ul className={styles.tips}>
                <li>Mix your pace: the AI batter reads repeated balls.</li>
                <li>Yorkers are hardest to hit in the last over.</li>
                <li>Bouncers bring the hook and pull into play: catches at fine leg.</li>
                <li>Spinners: pitch it up on a dry track and let it turn.</li>
              </ul>
            </div>
          </div>
        ) : null}

        {tab === "field" ? (
          <div className={styles.howGrid}>
            <div className={styles.panel}>
              <h3>Running</h3>
              <p>Batters run automatically. <b>Safe</b> running takes only clear runs. <b>Aggressive</b> running pushes for tight twos and threes and can get you run out. Switch any time during a match.</p>
              <h3>Fielding</h3>
              <p>Every fielder chases the ball, dives, catches and throws. Hit the gaps for runs; hitting it in the air near a fielder is a catch chance. Clear the rope on the full for six.</p>
            </div>
            <div className={styles.panel}>
              <h3>Ways to get out</h3>
              <ul className={styles.tips}>
                <li><b>Bowled:</b> miss a ball that hits the stumps.</li>
                <li><b>LBW:</b> the ball hits your pad in line with the stumps. The umpire decides.</li>
                <li><b>Caught:</b> a fielder takes it on the full. Edges fly to the keeper and slips.</li>
                <li><b>Stumped:</b> charge a spinner, miss it, and the keeper whips the bails off.</li>
                <li><b>Run out:</b> the throw beats you to the crease.</li>
              </ul>
            </div>
          </div>
        ) : null}

        {tab === "controls" ? (
          <div className={styles.howGrid}>
            <div className={styles.panel}>
              <h3>Keyboard</h3>
              <ul className={styles.keys}>
                <li><kbd>↑</kbd> Straight, <kbd>←</kbd> Leg side, <kbd>→</kbd> Off side, <kbd>↓</kbd> Block (or <kbd>W</kbd> <kbd>A</kbd> <kbd>D</kbd> <kbd>S</kbd>). The game plays the right shot for the ball.</li>
                <li><kbd>Shift</kbd> + arrow: loft it in the air, for six. Tap <kbd>Shift</kbd> or <kbd>L</kbd> on its own to switch Loft on for the next ball.</li>
                <li><kbd>Space</kbd> SAFE shot: the game picks a grounded shot for you, with no timing help and no Legend meter</li>
                <li>Pro shots: <kbd>1</kbd>–<kbd>9</kbd> pick any shot by name: <kbd>7</kbd> Flick, <kbd>8</kbd> Loft, <kbd>9</kbd> Cover, <kbd>4</kbd> Pull/Hook, <kbd>5</kbd> Drive, <kbd>6</kbd> Cut, <kbd>1</kbd> Sweep, <kbd>2</kbd> Block, <kbd>3</kbd> Reverse sweep</li>
                <li>Bowling: arrows move your aim, <kbd>Space</kbd> bowls</li>
                <li><kbd>C</kbd> Change camera</li>
                <li><kbd>G</kbd> Open the AI Dugout: see what the Captain, Commentator and Coach agents are doing</li>
                <li>Any key or tap skips an action replay (sixes and big wickets get one; turn them off in Settings)</li>
                <li><kbd>R</kbd> Safe / Aggressive running</li>
                <li><kbd>P</kbd> or <kbd>Esc</kbd> Pause</li>
                <li><kbd>M</kbd> Mute</li>
                <li><kbd>F</kbd> Full screen</li>
              </ul>
            </div>
            <div className={styles.panel}>
              <h3>Phone and tablet</h3>
              <p>Turn your phone sideways for the best view: shots sit under your thumbs. Buttons fire as soon as you touch them. Tap the replay to skip it. Add the game to your home screen for true full screen on iPhone.</p>
            </div>
          </div>
        ) : null}
      </div>
    </Screen>
  );
}
