"use client";
// The AI Dugout: a live feed of what the game's AI agents are doing, step by step.
// Each entry shows the agent, whether Claude or the rules engine answered, and every tool call it made.
import { useState } from "react";
import type { AgentName, DugoutEntry } from "@/lib/ai/agentTypes";
import styles from "./dugout.module.css";

const ROLE: Record<AgentName, string> = {
  Captain: "Plans each over with the bowler",
  Commentator: "Calls the big moments",
  Coach: "Reviews your batting after the match",
};

export default function Dugout({
  entries,
  claude,
  open,
  onClose,
}: {
  entries: DugoutEntry[];
  claude: boolean | null;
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
            <span className={`${styles.dot} ${claude ? styles.dotOn : ""}`} aria-hidden />
            {claude === null ? "Checking…" : claude ? "Claude agents live" : "Rules engine (no Claude key)"}
          </p>
        </div>
        <button className={styles.close} onClick={onClose} aria-label="Close the AI Dugout (G)">
          ✕
        </button>
      </header>
      <ul className={styles.roster}>
        {(Object.keys(ROLE) as AgentName[]).map((a) => (
          <li key={a}>
            <b>{a}</b> {ROLE[a]}
          </li>
        ))}
      </ul>
      <ol className={styles.feed}>
        {entries.length === 0 ? <li className={styles.empty}>The agents report here as the match goes on.</li> : null}
        {entries.map((e) => {
          const isOpen = expanded === e.id || (expanded === null && e.id === entries[0].id);
          return (
            <li key={e.id} className={styles.entry} data-agent={e.agent}>
              <button className={styles.entryHead} onClick={() => setExpanded(isOpen ? -1 : e.id)} aria-expanded={isOpen}>
                <span className={styles.agent}>{e.agent}</span>
                <span className={`${styles.source} ${e.source === "claude" ? styles.sourceAi : ""}`}>{e.source === "claude" ? "Claude" : "Rules"}</span>
                <span className={styles.when}>{e.when}</span>
              </button>
              <p className={styles.title}>{e.title}</p>
              {isOpen && e.steps.length ? (
                <ol className={styles.steps}>
                  {e.steps.map((s, i) => (
                    <li key={i} className={styles[`step_${s.kind}`]}>
                      <code>{s.kind === "tool" ? `${s.name}()` : s.name}</code>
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
