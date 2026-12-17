"use client";
// The AI Dugout: what the game's AI agents are doing, step by step.
// The agents run on this device (no API key). The Captain learns where you're weak, and its
// scouting report on you is drawn here as a heat map that changes after every ball.
import { useState } from "react";
import type { AgentName, DugoutEntry } from "@/lib/ai/agentTypes";
import type { heatMap } from "@/lib/ai/captainAgent";
import styles from "./dugout.module.css";

const ROLE: Record<AgentName, string> = {
  Captain: "Learns your weak spots and plans every ball",
  Commentator: "Calls the big moments",
  Coach: "Reviews your batting after the match",
};
const SOURCE: Record<DugoutEntry["source"], string> = { device: "On-device", claude: "Claude", rules: "Rules" };
const LEN: Record<string, string> = { yorker: "Yorker", full: "Full", good: "Good", short: "Short", bouncer: "Bouncer" };
const LINE: Record<string, string> = { wide: "Wide", off: "Off", stumps: "Stumps", leg: "Pads" };

/** Green where you score freely, red where the Captain beats you. */
const heat = (p: number) => {
  const k = Math.max(0, Math.min(1, (p - 0.3) / 0.5));
  const h = 140 - 140 * k;
  return `hsl(${h} 70% 42%)`;
};

export default function Dugout({
  entries,
  brain,
  brainBalls,
  onForget,
  open,
  onClose,
}: {
  entries: DugoutEntry[];
  brain: ReturnType<typeof heatMap> | null;
  brainBalls: number;
  onForget: () => void;
  open: boolean;
  onClose: () => void;
}) {
  const [expanded, setExpanded] = useState<number | null>(null);
  if (!open) return null;
  return (
    <aside className={styles.dugout} aria-label="AI Dugout">
      <header className={styles.head}>
        <div>
          <span className={styles.kicker}>AI Dugout</span>
          <p className={styles.status}>
            <span className={`${styles.dot} ${styles.dotOn}`} aria-hidden />
            On-device AI · no API key needed
          </p>
        </div>
        <button className={styles.close} onClick={onClose} aria-label="Close the AI Dugout (G)">
          ✕
        </button>
      </header>

      {brain && (
        <section className={styles.brain} aria-label="The Captain's scouting report on you">
          <div className={styles.brainHead}>
            <b>Captain&apos;s scouting report on you</b>
            <span>
              {brainBalls ? `Learned from ${brainBalls} ball${brainBalls === 1 ? "" : "s"}` : "Nothing learned yet"} ·{" "}
              <button className={styles.forget} onClick={onForget}>
                Forget me
              </button>
            </span>
          </div>
          <table className={styles.grid}>
            <thead>
              <tr>
                <th />
                {brain[0].cells.map((c) => (
                  <th key={c.line}>{LINE[c.line]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {brain.map((row) => (
                <tr key={row.length}>
                  <th>{LEN[row.length]}</th>
                  {row.cells.map((c) => (
                    <td key={c.line} style={{ background: heat(c.p), opacity: c.n > 0 ? 1 : 0.38 }} title={`${LEN[row.length]}, ${LINE[c.line]}: beats you ${Math.round(c.p * 100)}% · ${c.n.toFixed(0)} balls`}>
                      {Math.round(c.p * 100)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.legend}>
            <i style={{ background: heat(0.3) }} /> you score here <i style={{ background: heat(0.8) }} /> it beats you here · faded = not tried yet
          </p>
        </section>
      )}

      <ul className={styles.roster}>
        {(Object.keys(ROLE) as AgentName[]).map((a) => (
          <li key={a}>
            <b>{a}</b> {ROLE[a]}
          </li>
        ))}
      </ul>
      <ol className={styles.feed}>
        {entries.length === 0 ? <li className={styles.empty}>Each ball, the Captain shows how it thought: observe, recall, think, decide, learn.</li> : null}
        {entries.map((e) => {
          const isOpen = expanded === e.id || (expanded === null && e.id === entries[0].id);
          return (
            <li key={e.id} className={styles.entry} data-agent={e.agent}>
              <button className={styles.entryHead} onClick={() => setExpanded(isOpen ? -1 : e.id)} aria-expanded={isOpen}>
                <span className={styles.agent}>{e.agent}</span>
                <span className={`${styles.source} ${e.source !== "rules" ? styles.sourceAi : ""}`}>{SOURCE[e.source]}</span>
                <span className={styles.when}>{e.when}</span>
              </button>
              <p className={styles.title}>{e.title}</p>
              {isOpen && e.steps.length ? (
                <ol className={styles.steps}>
                  {e.steps.map((s, i) => (
                    <li key={i} className={styles[`step_${s.kind}`]}>
                      <code>{s.kind === "tool" ? `${s.name}` : s.name}</code>
                      <span>{s.detail}</span>
                    </li>
                  ))}
                  {e.ms ? <li className={styles.ms}>{(e.ms / 1000).toFixed(1)} s</li> : null}
                </ol>
              ) : null}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
