"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { levelInfo, type IconName, type Profile } from "@/lib/game/progress";
import styles from "./screens.module.css";

// ---------- icons (inline SVG, currentColor) ----------

const PATHS: Record<IconName | "back" | "coin" | "lock" | "play" | "check" | "gear" | "book" | "users" | "net" | "cup" | "chart" | "shirt", ReactNode> = {
  bat: <path d="M14.5 3.5l6 6-9.8 9.8a2 2 0 01-2.8 0l-3.2-3.2a2 2 0 010-2.8zM3 21l3-3" />,
  ball: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M7 6.5c2.5 3 2.5 8 0 11M17 6.5c-2.5 3-2.5 8 0 11" />
    </>
  ),
  trophy: <path d="M7 4h10v4a5 5 0 01-10 0zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4M12 13v4M8 21h8M9 17h6v4H9z" />,
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  flame: <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 01-10 0c0-2.5 1.5-4 2.5-5 0 2 1 3 2 3 0-3-1.5-5 .5-8z" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.6" />
    </>
  ),
  shield: <path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z" />,
  crown: <path d="M4 18h16M5 16l-1-9 5 4 3-6 3 6 5-4-1 9z" />,
  bolt: <path d="M13 3L5 13h6l-1 8 8-10h-6z" />,
  medal: (
    <>
      <circle cx="12" cy="15" r="5" />
      <path d="M8 3l4 7 4-7M10 15l1.5 1.5L14 13" />
    </>
  ),
  stumps: <path d="M7 6v14M12 6v14M17 6v14M6 5h5M13 5h5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  heart: <path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z" />,
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  coin: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v8M9.5 10c0-1 1-1.5 2.5-1.5s2.5.5 2.5 1.5-1 1.5-2.5 1.8S9.5 13 9.5 14s1 1.5 2.5 1.5 2.5-.5 2.5-1.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>
  ),
  play: <path d="M8 5l11 7-11 7z" />,
  check: <path d="M5 12l5 5 9-10" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
    </>
  ),
  book: <path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5M8 7h7" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15 14.5c3 0 6 1.8 6 5" />
    </>
  ),
  net: <path d="M4 4h16v16H4zM4 9h16M4 14h16M9 4v16M14 4v16" />,
  cup: <path d="M7 4h10v4a5 5 0 01-10 0zM12 13v5M8 21h8" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  shirt: <path d="M8 3l4 2 4-2 5 4-3 3-2-1v12H8V9l-2 1-3-3z" />,
};

export type AnyIcon = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: AnyIcon; size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

// ---------- layout ----------

export function Screen({ children, backdrop, className }: { children: ReactNode; backdrop?: ReactNode; className?: string }) {
  return (
    <div className={`${styles.screen} ${className ?? ""}`}>
      {backdrop}
      <div className={styles.screenInner}>{children}</div>
    </div>
  );
}

export function TopBar({ title, kicker, onBack, profile, right }: { title: string; kicker?: string; onBack?: () => void; profile?: Profile; right?: ReactNode }) {
  return (
    <header className={styles.topbar}>
      {onBack ? (
        <button className={styles.iconBtn} onClick={onBack} aria-label="Back">
          <Icon name="back" />
        </button>
      ) : null}
      <div className={styles.topTitle}>
        {kicker ? <span className={styles.kicker}>{kicker}</span> : null}
        <h1>{title}</h1>
      </div>
      <div className={styles.topRight}>
        {right}
        {profile ? <CoinPill coins={profile.coins} /> : null}
      </div>
    </header>
  );
}

export function CoinPill({ coins }: { coins: number }) {
  return (
    <span className={styles.coinPill} title="Coins: unlock kits, bats and grounds">
      <Icon name="coin" size={16} />
      {coins.toLocaleString()}
    </span>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  wrap,
}: {
  options: { value: T; label: string; sub?: string; disabled?: boolean }[];
  value: T;
  onChange: (v: T) => void;
  wrap?: boolean;
}) {
  return (
    <div className={`${styles.seg} ${wrap ? styles.segWrap : ""}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          disabled={o.disabled}
          className={`${styles.segBtn} ${o.value === value ? styles.segOn : ""}`}
          onClick={() => onChange(o.value)}
        >
          <span>{o.label}</span>
          {o.sub ? <small>{o.sub}</small> : null}
        </button>
      ))}
    </div>
  );
}

export function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <span className={styles.stars} aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" className={i < n ? styles.starOn : styles.starOff} aria-hidden="true">
          <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="currentColor" />
        </svg>
      ))}
    </span>
  );
}

export function LevelBadge({ xp, compact }: { xp: number; compact?: boolean }) {
  const li = levelInfo(xp);
  return (
    <div className={`${styles.levelBadge} ${compact ? styles.levelCompact : ""}`}>
      <span className={styles.levelNum}>{li.level}</span>
      <div className={styles.levelBarWrap}>
        <span className={styles.levelLabel}>
          Level {li.level} <small>{li.into}/{li.need} XP</small>
        </span>
        <div className={styles.xpTrack}>
          <div className={styles.xpFill} style={{ width: `${(li.into / li.need) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}

/** Two-step button for anything that spends coins or deletes things. */
export function ConfirmButton({ label, confirmLabel, onConfirm, className, disabled }: { label: ReactNode; confirmLabel: ReactNode; onConfirm: () => void; className?: string; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      className={`${className ?? styles.ghostBtn} ${armed ? styles.armed : ""}`}
      disabled={disabled}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

/** Counts up to a value once, for reward screens. */
export function useCountUp(target: number, ms = 900, delay = 0): number {
  const [v, setV] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now + delay;
      const t = Math.max(0, Math.min(1, (now - start) / ms));
      setV(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, ms, delay]);
  return v;
}

export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const sr = (runs: number, balls: number) => (balls ? ((runs / balls) * 100).toFixed(1) : "–");
export const econ = (runs: number, balls: number) => (balls ? ((runs / balls) * 6).toFixed(2) : "–");
