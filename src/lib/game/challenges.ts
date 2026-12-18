// Challenge mode: 12 hand-made scenarios plus one generated Daily Challenge.
//
// Preset convention (read by createMatch): with `secondInnings: true` the match starts in the chase.
//   target  = total the chasing side must reach
//   runs    = runs the chasing side already has
//   wickets = wickets the chasing side has already lost
//   balls   = legal balls of the chase already bowled (overs*6 - balls are left)
//   bowlerStyle / field = force the AI (or human) bowler's style and field setting
import { KITS, ground } from "./config";
import { daySeed, dateKey, rng, pick } from "./random";
import { TEAMS, team, userTeam } from "./teams";
import { LEVELS, STAR_TEXT, levelConfig, levelId, levelStars, rival } from "./lastOver";
import type { BowlStyle, DifficultyId, FieldPreset, Match, MatchConfig, MatchSummary, PitchType, TimeOfDay } from "./types";
import type { Profile } from "./progress";

export interface ChallengeDef {
  id: string;
  name: string;
  brief: string;
  role: "bat" | "bowl";
  difficulty: DifficultyId;
  starText: [string, string, string];
  build: (profile: Profile) => MatchConfig;
  stars: (match: Match, summary: MatchSummary) => 0 | 1 | 2 | 3;
}

interface Scenario {
  role: "bat" | "bowl";
  overs: number;
  wickets: number;
  target: number;
  runs?: number;
  wicketsDown?: number;
  ballsGone?: number;
  difficulty: DifficultyId;
  opp: string;
  groundId: string;
  pitch: PitchType;
  time: TimeOfDay;
  bowlerStyle?: BowlStyle;
  field?: FieldPreset;
  challengeId: string;
  mode?: "challenge" | "daily";
  seed?: number;
}

function scenario(sc: Scenario, profile: Profile): MatchConfig {
  const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
  const me = userTeam(profile.name, kit.primary, kit.secondary);
  const them = team(sc.opp);
  // The chasing side bats second. Batting challenge: human chases. Bowling challenge: AI chases.
  return {
    mode: sc.mode ?? "challenge",
    overs: sc.overs,
    wickets: sc.wickets,
    difficulty: sc.difficulty,
    groundId: sc.groundId,
    pitch: sc.pitch,
    time: sc.time,
    teams: [me, them],
    control: [{ who: "human", label: profile.name || "You" }, { who: "ai", label: them.short }],
    battingFirst: sc.role === "bat" ? 1 : 0,
    captainAI: true,
    seed: sc.seed ?? Math.floor(Math.random() * 1e9),
    challengeId: sc.challengeId,
    preset: {
      secondInnings: true,
      target: sc.target,
      runs: sc.runs ?? 0,
      wickets: sc.wicketsDown ?? 0,
      balls: sc.ballsGone ?? 0,
      bowlerStyle: sc.bowlerStyle,
      field: sc.field,
    },
  };
}

// ---------- helpers for star rules ----------

/** The human's chase innings (or the AI's chase when the human bowls). */
const chase = (m: Match) => m.innings[m.innings.length - 1];
const ballsLeft = (m: Match) => Math.max(0, m.config.overs * 6 - chase(m).balls);
const lastBall = (m: Match) => {
  const inn = chase(m);
  const all = [...inn.overs.flat(), ...inn.thisOver];
  return all[all.length - 1];
};
const s3 = (n: number): 0 | 1 | 2 | 3 => (Math.max(0, Math.min(3, n)) as 0 | 1 | 2 | 3);

// ---------- the 12 challenges (unlock in order) ----------

export const CHALLENGES: ChallengeDef[] = [
  {
    id: "last-ball-six",
    name: "Last Ball Six",
    brief: "Six needed off the final ball. One wicket left. The crowd is on its feet.",
    role: "bat",
    difficulty: "semipro",
    starText: ["Win the match", "Time it Perfectly", "Do it with a Loft"],
    build: (p) => scenario({ role: "bat", overs: 1, wickets: 2, target: 20, runs: 14, wicketsDown: 1, ballsGone: 5, difficulty: "semipro", opp: "mum", groundId: "harbour", pitch: "flat", time: "night", challengeId: "last-ball-six" }, p),
    stars: (m, s) => {
      if (!s.won) return 0;
      const b = lastBall(m);
      return s3(1 + (b?.timing === "perfect" ? 1 : 0) + (b?.timing === "perfect" && b?.shot === "lofted" ? 1 : 0));
    },
  },
  {
    id: "final-over",
    name: "Final Over Fury",
    brief: "18 off the last over against a death-overs quick. Two wickets in hand.",
    role: "bat",
    difficulty: "semipro",
    starText: ["Win the match", "Win with a ball to spare", "Win without losing a wicket"],
    build: (p) => scenario({ role: "bat", overs: 1, wickets: 2, target: 18, difficulty: "semipro", opp: "blr", groundId: "riverside", pitch: "flat", time: "day", bowlerStyle: "pace", field: "defensive", challengeId: "final-over" }, p),
    stars: (m, s) => (!s.won ? 0 : s3(1 + (ballsLeft(m) >= 1 ? 1 : 0) + (s.outs === 0 ? 1 : 0))),
  },
  {
    id: "hold-nerve",
    name: "Hold Your Nerve",
    brief: "You have the ball. They need 10 off the last over. Defend it.",
    role: "bowl",
    difficulty: "semipro",
    starText: ["Defend the total", "Concede 6 or fewer", "Take a wicket too"],
    build: (p) => scenario({ role: "bowl", overs: 1, wickets: 3, target: 10, difficulty: "semipro", opp: "del", groundId: "riverside", pitch: "flat", time: "dusk", challengeId: "hold-nerve" }, p),
    stars: (_m, s) => (s.won !== true ? 0 : s3(1 + (s.runsConceded <= 6 ? 1 : 0) + (s.wickets >= 1 ? 1 : 0))),
  },
  {
    id: "boundary-blitz",
    name: "Boundary Blitz",
    brief: "One over, one job: find the rope again and again. Boundaries in a row count.",
    role: "bat",
    difficulty: "amateur",
    starText: ["2 boundaries in a row", "3 boundaries in a row", "4 boundaries in a row"],
    build: (p) => scenario({ role: "bat", overs: 1, wickets: 3, target: 40, difficulty: "amateur", opp: "pun", groundId: "riverside", pitch: "flat", time: "day", field: "attacking", challengeId: "boundary-blitz" }, p),
    stars: (_m, s) => s3(s.maxBoundaryStreak >= 4 ? 3 : s.maxBoundaryStreak >= 3 ? 2 : s.maxBoundaryStreak >= 2 ? 1 : 0),
  },
  {
    id: "spin-doctor",
    name: "Spin Doctor",
    brief: "Dry, cracked pitch. A leg-spinner with men round the bat. 15 off 2 overs.",
    role: "bat",
    difficulty: "semipro",
    starText: ["Win the match", "Win with 3 balls to spare", "Don't lose a wicket"],
    build: (p) => scenario({ role: "bat", overs: 2, wickets: 3, target: 15, difficulty: "semipro", opp: "jai", groundId: "desert", pitch: "dry", time: "dusk", bowlerStyle: "legspin", field: "spin", challengeId: "spin-doctor" }, p),
    stars: (m, s) => (!s.won ? 0 : s3(1 + (ballsLeft(m) >= 3 ? 1 : 0) + (s.outs === 0 ? 1 : 0))),
  },
  {
    id: "strike-bowler",
    name: "Strike Bowler",
    brief: "They need 25 off an over. Runs don't matter. Wickets do.",
    role: "bowl",
    difficulty: "pro",
    starText: ["Take a wicket", "Take 2 wickets", "Bowl them out (3)"],
    build: (p) => scenario({ role: "bowl", overs: 1, wickets: 3, target: 25, difficulty: "pro", opp: "kol", groundId: "highland", pitch: "green", time: "overcast", challengeId: "strike-bowler" }, p),
    stars: (_m, s) => s3(s.wickets),
  },
  {
    id: "thirty-over",
    name: "Thirty in an Over",
    brief: "30 off 6 balls. Pick the right balls to go big. Three wickets to play with.",
    role: "bat",
    difficulty: "amateur",
    starText: ["Score 20", "Score 25", "Score 30 and win"],
    build: (p) => scenario({ role: "bat", overs: 1, wickets: 3, target: 30, difficulty: "amateur", opp: "che", groundId: "harbour", pitch: "flat", time: "night", challengeId: "thirty-over" }, p),
    stars: (m, s) => {
      const r = chase(m).runs;
      return s3(s.won || r >= 30 ? 3 : r >= 25 ? 2 : r >= 20 ? 1 : 0);
    },
  },
  {
    id: "economy",
    name: "Economy Class",
    brief: "Pro difficulty. Bowl a tight over: the fewer runs, the more stars.",
    role: "bowl",
    difficulty: "pro",
    starText: ["Concede 10 or fewer", "Concede 7 or fewer", "Concede 4 or fewer"],
    build: (p) => scenario({ role: "bowl", overs: 1, wickets: 3, target: 30, difficulty: "pro", opp: "hyd", groundId: "riverside", pitch: "flat", time: "day", challengeId: "economy" }, p),
    stars: (_m, s) => s3(s.ballsBowled < 6 && s.wickets < 3 ? 0 : s.runsConceded <= 4 ? 3 : s.runsConceded <= 7 ? 2 : s.runsConceded <= 10 ? 1 : 0),
  },
  {
    id: "storm",
    name: "Survive the Storm",
    brief: "Ultimate pace on a green seamer under cloud. Just survive 12 balls.",
    role: "bat",
    difficulty: "ultimate",
    starText: ["Survive 6 balls", "Survive 9 balls", "Survive all 12"],
    build: (p) => scenario({ role: "bat", overs: 2, wickets: 1, target: 99, difficulty: "ultimate", opp: "kol", groundId: "highland", pitch: "green", time: "overcast", bowlerStyle: "pace", field: "attacking", challengeId: "storm" }, p),
    stars: (m) => {
      const inn = chase(m);
      const survived = inn.wickets > 0 ? inn.balls - 1 : inn.balls;
      return s3(survived >= 12 ? 3 : survived >= 9 ? 2 : survived >= 6 ? 1 : 0);
    },
  },
  {
    id: "chase-fifty",
    name: "Chase 50",
    brief: "50 to win off 5 overs on a Pro pitch. Build an innings.",
    role: "bat",
    difficulty: "pro",
    starText: ["Win the match", "Win with 6 balls to spare", "Lose 1 wicket or fewer"],
    build: (p) => scenario({ role: "bat", overs: 5, wickets: 5, target: 50, difficulty: "pro", opp: "del", groundId: "colonial", pitch: "flat", time: "dusk", challengeId: "chase-fifty" }, p),
    stars: (m, s) => (!s.won ? 0 : s3(1 + (ballsLeft(m) >= 6 ? 1 : 0) + (s.outs <= 1 ? 1 : 0))),
  },
  {
    id: "six-sixes",
    name: "Six Sixes",
    brief: "Legend difficulty. Six balls. Can you clear the rope every time?",
    role: "bat",
    difficulty: "legend",
    starText: ["Hit 3 sixes", "Hit 5 sixes", "Hit all 6"],
    build: (p) => scenario({ role: "bat", overs: 1, wickets: 6, target: 37, difficulty: "legend", opp: "mum", groundId: "harbour", pitch: "flat", time: "night", field: "attacking", challengeId: "six-sixes" }, p),
    stars: (_m, s) => s3(s.sixes >= 6 ? 3 : s.sixes >= 5 ? 2 : s.sixes >= 3 ? 1 : 0),
  },
  {
    id: "legends-final",
    name: "Legends Final",
    brief: "Night final on Legend. 32 off 2 overs. This is what the name means.",
    role: "bat",
    difficulty: "legend",
    starText: ["Win the final", "Win with 2 balls to spare", "Win without losing a wicket"],
    build: (p) => scenario({ role: "bat", overs: 2, wickets: 3, target: 32, difficulty: "legend", opp: "blr", groundId: "colonial", pitch: "flat", time: "night", challengeId: "legends-final" }, p),
    stars: (m, s) => (!s.won ? 0 : s3(1 + (ballsLeft(m) >= 2 ? 1 : 0) + (s.outs === 0 ? 1 : 0))),
  },
];

/** A challenge is open when the one before it has at least one star. */
export function challengeUnlocked(profile: Profile, index: number): boolean {
  if (index === 0) return true;
  return (profile.challengeStars[CHALLENGES[index - 1].id] ?? 0) > 0;
}

// ---------- daily challenge ----------

const DAILY_DIFFS: DifficultyId[] = ["amateur", "semipro", "pro", "legend"];
const DAILY_GROUNDS = ["riverside", "harbour", "highland", "desert", "colonial"];

export function dailyChallenge(date: Date = new Date()): ChallengeDef {
  const seed = daySeed(date);
  const r = rng(seed);
  const id = `daily-${seed}`;
  const bowl = r() < 0.3;
  const overs = pick([1, 1, 2, 2, 3], r);
  const diff = pick(DAILY_DIFFS, r);
  const g = ground(pick(DAILY_GROUNDS, r));
  const opp = pick(TEAMS, r).id;
  const per = bowl ? 1.1 + r() * 0.9 : 1.4 + r() * 1.1; // runs per ball
  const target = Math.max(6, Math.round(overs * 6 * per));
  const wickets = overs === 1 ? 2 : 3;
  const name = bowl ? `Defend ${target - 1}` : `Chase ${target}`;
  const brief = bowl
    ? `Today's test: ${team(opp).name} need ${target} off ${overs * 6} balls at ${g.name}. Hold them.`
    : `Today's test: ${target} off ${overs * 6} balls at ${g.name}, ${dateKey(date)}. Same challenge for everyone today.`;
  return {
    id,
    name,
    brief,
    role: bowl ? "bowl" : "bat",
    difficulty: diff,
    starText: bowl ? ["Defend the total", "Take a wicket", "Win by 4+ runs"] : ["Win the chase", "Win with 2 balls to spare", "Lose no wickets"],
    build: (p) =>
      scenario({ role: bowl ? "bowl" : "bat", overs, wickets, target, difficulty: diff, opp, groundId: g.id, pitch: g.pitchBias, time: g.defaultTime, challengeId: id, mode: "daily", seed }, p),
    stars: (m, s) => {
      if (bowl) {
        if (s.won !== true) return 0;
        const margin = target - 1 - chase(m).runs;
        return s3(1 + (s.wickets >= 1 ? 1 : 0) + (margin >= 4 ? 1 : 0));
      }
      if (!s.won) return 0;
      return s3(1 + (ballsLeft(m) >= 2 ? 1 : 0) + (s.outs === 0 ? 1 : 0));
    },
  };
}

export function challengeById(id: string): ChallengeDef | undefined {
  if (id.startsWith("lo-")) {
    const lv = LEVELS.find((l) => levelId(l.n) === id);
    if (!lv) return undefined;
    return { id, name: lv.title, brief: `${lv.need} off the last over against ${rival(lv.rivalId).name}.`, role: "bat", difficulty: lv.difficulty, starText: STAR_TEXT, build: (p) => levelConfig(lv, p), stars: levelStars };
  }
  if (id.startsWith("daily-")) {
    const n = Number(id.slice(6));
    if (!Number.isFinite(n)) return undefined;
    const d = new Date(Math.floor(n / 10000), Math.floor((n % 10000) / 100) - 1, n % 100);
    return dailyChallenge(d);
  }
  return CHALLENGES.find((c) => c.id === id);
}
