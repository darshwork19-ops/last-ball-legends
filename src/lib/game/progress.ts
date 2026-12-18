// Player profile, XP and levels, coins, career stats, achievements and daily missions.
// Coins only unlock cosmetics and grounds; nothing here changes how good the player is.
import { difficulty, GROUNDS, KITS, BATS } from "./config";
import { dateKey, daySeed, rng, pick } from "./random";
import { readJSON, readV1, writeJSON } from "./storage";
import { challengeById } from "./challenges";
import { isCurrent, recordResult, type TournamentState } from "./tournament";
import { summaryFor } from "./match";
import type { DifficultyId, Match, MatchSummary, ModeId, RunningMode } from "./types";

// ---------- types ----------

/** pov = 3D from the batter's eyes (behind the bowler's arm when you bowl), tv = 3D broadcast angle, classic = 2D */
export type ViewMode = "behind" | "pov" | "tv" | "classic";

export interface Settings {
  master: number; // 0-1
  sfx: number;
  crowd: number;
  voice: boolean;
  muted: boolean;
  defaultDifficulty: DifficultyId;
  running: RunningMode;
  /** slow-motion replays of sixes and big wickets (on unless turned off) */
  replays?: boolean;
  coach: boolean; // Coach mode: the AI captain suggests a plan when you bowl; you approve, edit or skip it
  view: ViewMode; // match camera: 3D broadcast (behind the batter), batter's eye, TV angle, or classic 2D
  /** camera settings version; saves from before 2 move to the broadcast camera once */
  camV?: number;
  reduceMotion: boolean;
}

export interface CareerStats {
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  highScore: number;
  fifties: number;
  ducks: number;
  outs: number;
  perfects: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  bestBowling: { w: number; r: number };
  hatTricks: number;
  challengeStars: number;
  tournamentsWon: number;
  dailyDone: number;
}

export type MissionKind = "sixes" | "runsMatch" | "wickets" | "winSemi" | "tournamentMatch" | "perfects" | "challenge" | "boundaries";

export interface Mission {
  id: string;
  kind: MissionKind;
  text: string;
  target: number;
  progress: number;
  done: boolean;
  reward: { coins: number; xp: number };
}

export type IconName = "bat" | "ball" | "trophy" | "star" | "flame" | "target" | "shield" | "crown" | "bolt" | "medal" | "stumps" | "clock" | "heart" | "calendar";

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  icon: IconName;
  test: (stats: CareerStats, s: MatchSummary, history: MatchSummary[]) => boolean;
}

export interface HallEntry {
  score: number;
  balls: number;
  mode: ModeId;
  difficulty: DifficultyId;
  date: string;
}

export interface Profile {
  v: 2;
  name: string;
  skin: number;
  kit: string;
  bat: string;
  xp: number;
  coins: number;
  unlocked: { grounds: string[]; kits: string[]; bats: string[] };
  settings: Settings;
  stats: CareerStats;
  achievements: Record<string, string>; // id -> date unlocked
  challengeStars: Record<string, number>;
  tournament: TournamentState | null;
  daily: { date: string; missions: Mission[]; challengeDone: boolean };
  history: MatchSummary[];
  hallOfFame: HallEntry[];
  tutorialDone: boolean;
  /** Play-tester sign-in (milestone user testing) */
  tester?: { id: string; name: string; plays: string; signedInAt: string };
  feedbackCount?: number;
}

export interface Reward {
  xp: number;
  coins: number;
  xpBefore: number;
  levelUps: number[];
  achievements: AchievementDef[];
  missions: Mission[]; // completed by this match
  profile: Profile;
}

// ---------- defaults ----------

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8,
  sfx: 0.9,
  crowd: 0.6,
  voice: true,
  muted: false,
  defaultDifficulty: "amateur",
  running: "safe",
  coach: true,
  view: "behind",
  camV: 2,
  reduceMotion: false,
};

const EMPTY_STATS: CareerStats = {
  matches: 0, wins: 0, losses: 0, ties: 0, runs: 0, balls: 0, fours: 0, sixes: 0, highScore: 0, fifties: 0, ducks: 0,
  outs: 0, perfects: 0, wickets: 0, ballsBowled: 0, runsConceded: 0, bestBowling: { w: 0, r: 0 }, hatTricks: 0,
  challengeStars: 0, tournamentsWon: 0, dailyDone: 0,
};

export function defaultProfile(): Profile {
  return {
    v: 2,
    name: "You",
    skin: 1,
    kit: KITS[0].id,
    bat: BATS[0].id,
    xp: 0,
    coins: 150,
    unlocked: {
      grounds: GROUNDS.filter((g) => g.cost === 0).map((g) => g.id),
      kits: KITS.filter((k) => k.cost === 0).map((k) => k.id),
      bats: BATS.filter((b) => b.cost === 0).map((b) => b.id),
    },
    settings: { ...DEFAULT_SETTINGS },
    stats: { ...EMPTY_STATS, bestBowling: { w: 0, r: 0 } },
    achievements: {},
    challengeStars: {},
    tournament: null,
    daily: { date: dateKey(), missions: dailyMissions(), challengeDone: false },
    history: [],
    hallOfFame: [],
    tutorialDone: false,
  };
}

// ---------- load / save ----------

export function loadProfile(): Profile {
  const base = defaultProfile();
  const saved = readJSON<Partial<Profile>>();
  let p: Profile;
  if (saved && saved.v === 2) {
    p = {
      ...base,
      ...saved,
      unlocked: {
        grounds: uniq([...base.unlocked.grounds, ...(saved.unlocked?.grounds ?? [])]),
        kits: uniq([...base.unlocked.kits, ...(saved.unlocked?.kits ?? [])]),
        bats: uniq([...base.unlocked.bats, ...(saved.unlocked?.bats ?? [])]),
      },
      settings: (() => {
        const st = { ...DEFAULT_SETTINGS, ...(saved.settings ?? {}) };
        // testers found the batter's-eye camera hard to play: move older saves to the broadcast camera once
        if ((saved.settings?.camV ?? 1) < 2) {
          st.view = st.view === "classic" ? "classic" : "behind";
          st.camV = 2;
        }
        return st;
      })(),
      // the 4-team cup from before the league can't carry over
      tournament: isCurrent(saved.tournament) ? saved.tournament : null,
      stats: { ...EMPTY_STATS, ...(saved.stats ?? {}), bestBowling: { ...EMPTY_STATS.bestBowling, ...(saved.stats?.bestBowling ?? {}) } },
      achievements: saved.achievements ?? {},
      challengeStars: saved.challengeStars ?? {},
      history: Array.isArray(saved.history) ? saved.history.slice(0, 20) : [],
      hallOfFame: Array.isArray(saved.hallOfFame) ? saved.hallOfFame.slice(0, 10) : [],
      daily: saved.daily ?? base.daily,
    } as Profile;
  } else {
    p = base;
    const v1 = readV1();
    if (v1?.bestOverall) {
      p.stats.highScore = v1.bestOverall;
      p.settings.muted = Boolean(v1.muted);
    }
  }
  return refreshDaily(p);
}

export function saveProfile(p: Profile): void {
  writeJSON(p);
}

const uniq = <T,>(xs: T[]) => [...new Set(xs)];

// ---------- levels ----------

/** XP to go from `level` to `level + 1`. Starts at 120 and grows gently. */
const xpForLevel = (level: number) => Math.round(120 * Math.pow(level, 1.35));

export function levelInfo(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (rest >= xpForLevel(level) && level < 200) {
    rest -= xpForLevel(level);
    level++;
  }
  return { level, into: rest, need: xpForLevel(level) };
}

// ---------- missions ----------

interface MissionTemplate {
  kind: MissionKind;
  targets: number[];
  text: (n: number) => string;
  coins: number;
  xp: number;
}

const MISSION_POOL: MissionTemplate[] = [
  { kind: "sixes", targets: [3, 5, 8], text: (n) => `Hit ${n} sixes`, coins: 60, xp: 60 },
  { kind: "boundaries", targets: [6, 10, 15], text: (n) => `Hit ${n} boundaries`, coins: 50, xp: 50 },
  { kind: "runsMatch", targets: [25, 40, 60], text: (n) => `Score ${n} runs in one match`, coins: 70, xp: 70 },
  { kind: "wickets", targets: [2, 3, 5], text: (n) => `Take ${n} wickets`, coins: 70, xp: 70 },
  { kind: "winSemi", targets: [1], text: () => "Win a match on Semi-Pro or harder", coins: 90, xp: 90 },
  { kind: "tournamentMatch", targets: [1, 2], text: (n) => (n === 1 ? "Play a Legends Premier League match" : `Play ${n} Legends Premier League matches`), coins: 50, xp: 60 },
  { kind: "perfects", targets: [8, 12, 20], text: (n) => `Time ${n} shots Perfectly`, coins: 50, xp: 50 },
  { kind: "challenge", targets: [1], text: () => "Earn a star in any challenge", coins: 60, xp: 60 },
];

export function dailyMissions(date: Date = new Date()): Mission[] {
  const r = rng(daySeed(date) * 7 + 13);
  const pool = [...MISSION_POOL];
  const out: Mission[] = [];
  for (let i = 0; i < 3; i++) {
    const t = pool.splice(Math.floor(r() * pool.length), 1)[0];
    const n = pick(t.targets, r);
    out.push({ id: `${dateKey(date)}-${t.kind}`, kind: t.kind, text: t.text(n), target: n, progress: 0, done: false, reward: { coins: t.coins, xp: t.xp } });
  }
  return out;
}

/** New day → new missions; the daily challenge resets too. */
export function refreshDaily(p: Profile): Profile {
  const today = dateKey();
  if (p.daily?.date === today && p.daily.missions?.length) return p;
  return { ...p, daily: { date: today, missions: dailyMissions(), challengeDone: false } };
}

function missionGain(m: Mission, s: MatchSummary): number {
  switch (m.kind) {
    case "sixes":
      return s.sixes;
    case "boundaries":
      return s.fours + s.sixes;
    case "wickets":
      return s.wickets;
    case "perfects":
      return s.perfects;
    case "runsMatch":
      return s.runs; // best single match, handled below
    case "winSemi":
      return s.won && ["semipro", "pro", "legend", "ultimate"].includes(s.difficulty) ? 1 : 0;
    case "tournamentMatch":
      return s.mode === "tournament" ? 1 : 0;
    case "challenge":
      return (s.mode === "challenge" || s.mode === "daily" || s.mode === "lastover") && (s.challengeStars ?? 0) > 0 ? 1 : 0;
  }
}

// ---------- achievements ----------

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "debut", name: "Debut", desc: "Play your first match.", icon: "bat", test: (st) => st.matches >= 1 },
  { id: "first-win", name: "First Win", desc: "Win a match.", icon: "trophy", test: (st) => st.wins >= 1 },
  { id: "on-a-roll", name: "On a Roll", desc: "Win 3 matches in a row.", icon: "flame", test: (_st, _s, h) => h.length >= 3 && h.slice(0, 3).every((x) => x.won === true) },
  { id: "fifty", name: "Half-Century", desc: "Score 50 in a match.", icon: "medal", test: (_st, s) => s.runs >= 50 },
  { id: "six-machine", name: "Six Machine", desc: "Hit 5 sixes in a match.", icon: "ball", test: (_st, s) => s.sixes >= 5 },
  { id: "maximum", name: "Six Sixes", desc: "Hit 6 sixes in a match.", icon: "crown", test: (_st, s) => s.sixes >= 6 },
  { id: "blitz", name: "Boundary Blitz", desc: "Hit 3 boundaries in a row.", icon: "bolt", test: (_st, s) => s.maxBoundaryStreak >= 3 },
  { id: "zone", name: "In the Zone", desc: "Time 6 shots Perfectly in a row.", icon: "target", test: (_st, s) => s.maxPerfectStreak >= 6 },
  { id: "last-ball", name: "Last Ball Legend", desc: "Win a match off the very last ball.", icon: "star", test: (_st, s) => s.wonOffLastBall },
  { id: "chase-master", name: "Chase Master", desc: "Chase down a target of 50 or more.", icon: "flame", test: (_st, s) => (s.chased ?? 0) >= 50 },
  { id: "nerves", name: "Nerves of Steel", desc: "Defend a target of 12 or less.", icon: "shield", test: (_st, s) => s.defended !== null && s.defended <= 12 },
  { id: "strike-bowler", name: "Strike Bowler", desc: "Take 3 wickets in a match.", icon: "stumps", test: (_st, s) => s.wickets >= 3 },
  { id: "hat-trick", name: "Hat-Trick", desc: "Take 3 wickets in 3 balls.", icon: "crown", test: (_st, s) => s.hatTrick },
  { id: "run-machine", name: "Run Machine", desc: "Score 1,000 career runs.", icon: "bat", test: (st) => st.runs >= 1000 },
  { id: "sixer-king", name: "Sixer King", desc: "Hit 100 career sixes.", icon: "ball", test: (st) => st.sixes >= 100 },
  { id: "champion", name: "Champions", desc: "Win the Legends Premier League.", icon: "trophy", test: (_st, s) => Boolean(s.tournamentWin) },
  { id: "legend-slayer", name: "Legend Slayer", desc: "Win a match on Legend.", icon: "medal", test: (_st, s) => s.won === true && s.difficulty === "legend" },
  { id: "ultimate", name: "Ultimate", desc: "Win a match on Ultimate.", icon: "crown", test: (_st, s) => s.won === true && s.difficulty === "ultimate" },
  { id: "challenger", name: "Challenger", desc: "Earn 10 challenge stars.", icon: "star", test: (st) => st.challengeStars >= 10 },
  { id: "star-collector", name: "Star Collector", desc: "Earn all 36 challenge stars.", icon: "star", test: (st) => st.challengeStars >= 36 },
  { id: "daily-grinder", name: "Daily Grinder", desc: "Complete 5 daily missions.", icon: "calendar", test: (st) => st.dailyDone >= 5 },
  { id: "marathon", name: "Marathon", desc: "Play 25 matches.", icon: "clock", test: (st) => st.matches >= 25 },
];

// ---------- applying a match ----------

const RANKED_MODES: ModeId[] = ["quick", "tournament", "challenge", "twoplayer", "daily", "lastover"];

export function applySummary(p0: Profile, s: MatchSummary): Reward {
  let p = refreshDaily(p0);
  const xpBefore = p.xp;
  const diff = difficulty(s.difficulty);
  const practice = s.mode === "practice" || s.mode === "tutorial";

  // XP and coins
  let xp = s.runs + s.fours * 2 + s.sixes * 4 + s.wickets * 20 + s.perfects;
  xp += s.won === true ? 60 : s.won === null ? 25 : 15;
  xp += (s.challengeStars ?? 0) * 30;
  if (s.tournamentWin) xp += 250;
  let coins = 20 + (s.won ? 30 : 0) + s.wickets * 5 + s.sixes * 3 + (s.challengeStars ?? 0) * 25 + (s.tournamentWin ? 300 : 0);
  if (practice) {
    xp = Math.round(xp * 0.3);
    coins = 5;
  }
  xp = Math.round(xp * diff.xpMult);
  coins = Math.round(coins * diff.coinMult);

  // Stats
  const st = { ...p.stats, bestBowling: { ...p.stats.bestBowling } };
  if (!practice) {
    st.matches++;
    if (s.won === true) st.wins++;
    else if (s.won === false) st.losses++;
    else st.ties++;
  }
  st.runs += s.runs;
  st.balls += s.balls;
  st.fours += s.fours;
  st.sixes += s.sixes;
  st.perfects += s.perfects;
  st.outs += s.outs;
  st.wickets += s.wickets;
  st.ballsBowled += s.ballsBowled;
  st.runsConceded += s.runsConceded;
  if (!practice) {
    st.highScore = Math.max(st.highScore, s.runs);
    if (s.runs >= 50) st.fifties++;
    if (s.runs === 0 && s.outs > 0) st.ducks++;
    if (s.ballsBowled > 0 && (s.wickets > st.bestBowling.w || (s.wickets === st.bestBowling.w && s.wickets > 0 && s.runsConceded < st.bestBowling.r))) {
      st.bestBowling = { w: s.wickets, r: s.runsConceded };
    }
    if (s.hatTrick) st.hatTricks++;
    if (s.tournamentWin) st.tournamentsWon++;
  }

  // Challenge stars (keep the best per challenge)
  const challengeStars = { ...p.challengeStars };
  if (s.challengeId && s.challengeStars !== undefined) {
    challengeStars[s.challengeId] = Math.max(challengeStars[s.challengeId] ?? 0, s.challengeStars);
  }
  st.challengeStars = Object.entries(challengeStars)
    .filter(([id]) => !id.startsWith("daily-") && !id.startsWith("lo-"))
    .reduce((t, [, v]) => t + v, 0);
  const daily = { ...p.daily, missions: p.daily.missions.map((m) => ({ ...m })) };
  if (s.mode === "daily" && (s.challengeStars ?? 0) > 0 && !daily.challengeDone) {
    daily.challengeDone = true;
    xp += 150;
    coins += 120;
  }

  // Missions
  const completed: Mission[] = [];
  if (!practice) {
    for (const m of daily.missions) {
      if (m.done) continue;
      const g = missionGain(m, s);
      m.progress = m.kind === "runsMatch" ? Math.max(m.progress, g) : m.progress + g;
      if (m.progress >= m.target) {
        m.progress = m.target;
        m.done = true;
        completed.push(m);
        xp += m.reward.xp;
        coins += m.reward.coins;
        st.dailyDone++;
      }
    }
  }

  // History and hall of fame
  const history = [s, ...p.history].slice(0, 20);
  let hallOfFame = p.hallOfFame;
  if (!practice && RANKED_MODES.includes(s.mode) && s.balls > 0) {
    hallOfFame = [...p.hallOfFame, { score: s.runs, balls: s.balls, mode: s.mode, difficulty: s.difficulty, date: s.date }]
      .sort((a, b) => b.score - a.score || a.balls - b.balls)
      .slice(0, 10);
  }

  // Achievements
  const achievements = { ...p.achievements };
  const newOnes: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (achievements[a.id]) continue;
    let ok = false;
    try {
      ok = a.test(st, s, history);
    } catch {
      ok = false;
    }
    if (ok) {
      achievements[a.id] = s.date;
      newOnes.push(a);
      xp += 40;
      coins += 40;
    }
  }

  const before = levelInfo(xpBefore).level;
  const after = levelInfo(xpBefore + xp).level;
  const levelUps: number[] = [];
  for (let l = before + 1; l <= after; l++) {
    levelUps.push(l);
    coins += 50; // level-up bonus
  }

  p = {
    ...p,
    xp: xpBefore + xp,
    coins: p.coins + coins,
    stats: st,
    challengeStars,
    daily,
    history,
    hallOfFame,
    achievements,
    tutorialDone: p.tutorialDone || s.mode === "tutorial",
  };
  return { xp, coins, xpBefore, levelUps, achievements: newOnes, missions: completed, profile: p };
}

/**
 * One call for the router when a match ends: builds the summary, scores the challenge,
 * records the tournament result, then applies rewards. Returns everything the result screen needs.
 */
export function settleMatch(profile: Profile, match: Match, humanTeam: 0 | 1): { summary: MatchSummary; reward: Reward } {
  const summary: MatchSummary = { ...summaryFor(match, humanTeam) };
  let p = profile;
  const cfg = match.config;
  if (cfg.challengeId) {
    const ch = challengeById(cfg.challengeId);
    summary.challengeId = cfg.challengeId;
    summary.challengeStars = ch ? ch.stars(match, summary) : 0;
  }
  if (cfg.mode === "tournament" && p.tournament) {
    const res = recordResult(p.tournament, match);
    p = { ...p, tournament: res.state };
    if (res.cupWon) summary.tournamentWin = true;
  }
  const reward = applySummary(p, summary);
  return { summary, reward };
}
