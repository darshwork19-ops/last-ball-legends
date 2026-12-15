// Legends Premier League: a T20 franchise league in the IPL format, with fictional teams.
// 10 teams. Full season: two groups of five; each side plays its group twice, its "row partner" in the
// other group twice and the other four once = 14 matches (70 in all). Short season: everyone once = 9.
// Win 2 points, tie or no result 1; net run rate splits teams on points. Top four reach the playoffs:
// Qualifier 1 (1st v 2nd, winner to the final), Eliminator (3rd v 4th, loser out),
// Qualifier 2 (loser of Q1 v winner of the Eliminator), Final.
import { FORMATS, GROUNDS, KITS } from "./config";
import { rng } from "./random";
import { simulateMatch } from "./sim";
import { TEAMS, team, userTeam } from "./teams";
import type { DifficultyId, Match, MatchConfig, TeamDef } from "./types";
import type { Profile } from "./progress";

export const LEAGUE_NAME = "Legends Premier League";
export const LEAGUE_SHORT = "LPL";

export type SeasonLength = "full" | "short";
export type Stage = "q1" | "elim" | "q2" | "final";
export const STAGE_NAME: Record<Stage, string> = { q1: "Qualifier 1", elim: "Eliminator", q2: "Qualifier 2", final: "Final" };

export interface PlayerLine {
  name: string;
  team: string; // team id
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  outs: number;
  high: number;
  wkts: number;
  bowlBalls: number;
  bowlRuns: number;
  best: [number, number]; // wickets, runs
}

export interface FixtureResult {
  runs: [number, number]; // per side (index matches fixture.sides)
  balls: [number, number]; // balls faced; all-out counts as the full quota for NRR
  wkts: [number, number];
  winner: 0 | 1 | null;
  text: string;
  pom?: string;
}

export interface Fixture {
  sides: [string, string]; // team ids ("user" = the human); sides[0] is the home team
  groundId: string;
  result: FixtureResult | null;
  stage?: Stage; // playoffs only
  /** @deprecated v1 saves */
  final?: boolean;
}

export interface TournamentState {
  v: 2;
  id: string;
  difficulty: DifficultyId;
  overs: number;
  wickets: number;
  length: SeasonLength;
  teams: string[]; // "user" first
  fixtures: Fixture[]; // league fixtures, then playoff fixtures as they become known
  stage: "league" | "playoffs" | "done";
  champion: string | null;
  seed: number;
  stats: Record<string, PlayerLine>; // key: team|name
}

export interface TableRow {
  id: string;
  name: string;
  short: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  nrr: number;
  runsFor: number;
  ballsFor: number;
  runsAgainst: number;
  ballsAgainst: number;
  form: ("W" | "L" | "T")[]; // last five, oldest first
}

// Each team's home ground (the five venues are shared, as franchises do in a pinch)
const HOME: Record<string, string> = {
  user: "riverside", mum: "harbour", blr: "highland", del: "colonial", che: "desert",
  kol: "colonial", hyd: "desert", jai: "desert", pun: "riverside", lko: "highland",
};
const homeGround = (id: string) => HOME[id] ?? GROUNDS[0].id;

// ---------- setup ----------

function schedule(teams: string[], length: SeasonLength, r: () => number): [string, string][] {
  const pairs: [string, string][] = [];
  if (length === "short") {
    for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) pairs.push(r() < 0.5 ? [teams[i], teams[j]] : [teams[j], teams[i]]);
  } else {
    const A = teams.slice(0, 5);
    const B = teams.slice(5, 10);
    const twice = (a: string, b: string) => pairs.push([a, b], [b, a]);
    for (const G of [A, B]) for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) twice(G[i], G[j]);
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        if (i === j) twice(A[i], B[j]);
        else if (i < j) pairs.push(r() < 0.5 ? [A[i], B[j]] : [B[j], A[i]]);
      }
    }
    // the remaining one-off cross-group games (i > j) were added from the other side above, so each pair plays once
    for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) pairs.push(r() < 0.5 ? [A[i], B[j]] : [B[j], A[i]]);
  }
  // Order into match days: no side plays twice in a day; shuffle so the season mixes up
  for (let i = pairs.length - 1; i > 0; i--) {
    const k = Math.floor(r() * (i + 1));
    [pairs[i], pairs[k]] = [pairs[k], pairs[i]];
  }
  const out: [string, string][] = [];
  const left = [...pairs];
  while (left.length) {
    const busy = new Set<string>();
    for (let i = 0; i < left.length; ) {
      const [a, b] = left[i];
      if (!busy.has(a) && !busy.has(b)) {
        busy.add(a);
        busy.add(b);
        out.push(left[i]);
        left.splice(i, 1);
      } else i++;
    }
  }
  return out;
}

export function newTournament(opts: { difficulty: DifficultyId; overs: number; length?: SeasonLength; seed?: number }): TournamentState {
  const seed = opts.seed ?? Math.floor(Math.random() * 1e9);
  const r = rng(seed);
  const ai = TEAMS.map((t) => t.id);
  for (let i = ai.length - 1; i > 0; i--) {
    const k = Math.floor(r() * (i + 1));
    [ai[i], ai[k]] = [ai[k], ai[i]];
  }
  const teams = ["user", ...ai.slice(0, 9)];
  const length = opts.length ?? "full";
  const fixtures: Fixture[] = schedule(teams, length, r).map((sides) => ({ sides, groundId: homeGround(sides[0]), result: null }));
  const fmt = FORMATS.find((f) => f.overs === opts.overs) ?? { overs: opts.overs, wickets: 10 };
  return { v: 2, id: `lpl-${seed}`, difficulty: opts.difficulty, overs: fmt.overs, wickets: fmt.wickets, length, teams, fixtures, stage: "league", champion: null, seed, stats: {} };
}

/** Old (v1) saves were a 4-team cup; they can't be continued in the new format. */
export function isCurrent(t: unknown): t is TournamentState {
  return Boolean(t && typeof t === "object" && (t as TournamentState).v === 2);
}

export function teamDef(id: string, profile: Profile): TeamDef {
  if (id === "user") {
    const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
    return userTeam(profile.name, kit.primary, kit.secondary);
  }
  return team(id);
}

export function teamName(id: string, profile?: Profile): { name: string; short: string; primary: string; secondary: string } {
  if (id === "user") {
    const kit = KITS.find((k) => k.id === profile?.kit) ?? KITS[0];
    return { name: "Legends XI", short: "LEG", primary: kit.primary, secondary: kit.secondary };
  }
  const t = team(id);
  return { name: t.name, short: t.short, primary: t.primary, secondary: t.secondary };
}

// ---------- flow ----------

/** Index of the next fixture the human plays, or -1 when there is none left. */
export function nextFixture(state: TournamentState): number {
  if (state.stage === "done") return -1;
  return state.fixtures.findIndex((f) => !f.result && f.sides.includes("user"));
}

export function userGamesPlayed(state: TournamentState): number {
  return state.fixtures.filter((f) => !f.stage && f.result && f.sides.includes("user")).length;
}

export function userGamesTotal(state: TournamentState): number {
  return state.fixtures.filter((f) => !f.stage && f.sides.includes("user")).length;
}

function matchConfig(state: TournamentState, f: Fixture, teams: [TeamDef, TeamDef], control: MatchConfig["control"], seed: number, battingFirst: 0 | 1): MatchConfig {
  const g = GROUNDS.find((x) => x.id === f.groundId) ?? GROUNDS[0];
  return {
    mode: "tournament",
    overs: state.overs,
    wickets: state.wickets,
    difficulty: state.difficulty,
    groundId: g.id,
    pitch: g.pitchBias,
    time: f.stage ? "night" : g.defaultTime,
    teams,
    control,
    battingFirst,
    captainAI: control.some((c) => c.who === "human"),
    seed,
  };
}

/** Build the match for the human's fixture. The toss sets battingFirst later. */
export function configForFixture(state: TournamentState, profile: Profile, index = nextFixture(state)): MatchConfig {
  const f = state.fixtures[index];
  const userIdx = f.sides[0] === "user" ? 0 : 1;
  const them = team(f.sides[1 - userIdx]);
  return matchConfig(state, f, [teamDef("user", profile), them], [{ who: "human", label: profile.name || "You" }, { who: "ai", label: them.short }], Math.floor(Math.random() * 1e9), 0);
}

function resultFromMatch(m: Match, sides: [string, string]): FixtureResult {
  const idOf = (ti: number) => m.config.teams[ti].id;
  const runs: [number, number] = [0, 0];
  const balls: [number, number] = [0, 0];
  const wkts: [number, number] = [0, 0];
  for (const inn of m.innings) {
    const side = sides.indexOf(idOf(inn.team));
    if (side < 0) continue;
    runs[side] = inn.runs;
    wkts[side] = inn.wickets;
    // NRR convention: a side bowled out is charged its full quota of overs.
    balls[side] = inn.wickets >= m.config.wickets ? m.config.overs * 6 : inn.balls;
  }
  let winner: 0 | 1 | null = null;
  if (m.result && m.result.winner !== null) winner = sides.indexOf(idOf(m.result.winner)) as 0 | 1;
  return { runs, balls, wkts, winner, text: m.result?.text ?? "", pom: m.result?.playerOfMatch };
}

/** Add every batter's and bowler's numbers from a finished match to the season stats. */
function addStats(state: TournamentState, m: Match) {
  for (const inn of m.innings) {
    const batId = m.config.teams[inn.team].id;
    const bowlId = m.config.teams[1 - inn.team].id;
    const line = (teamId: string, name: string): PlayerLine => {
      const key = `${teamId}|${name}`;
      return (state.stats[key] ??= { name, team: teamId, runs: 0, balls: 0, fours: 0, sixes: 0, outs: 0, high: 0, wkts: 0, bowlBalls: 0, bowlRuns: 0, best: [0, 0] });
    };
    for (const b of inn.batters) {
      if (b.balls === 0 && !b.out) continue;
      const l = line(batId, b.name);
      l.runs += b.runs;
      l.balls += b.balls;
      l.fours += b.fours;
      l.sixes += b.sixes;
      if (b.out && b.out !== "not out") l.outs++;
      l.high = Math.max(l.high, b.runs);
    }
    for (const w of inn.bowlers) {
      if (w.balls === 0) continue;
      const l = line(bowlId, w.name);
      l.wkts += w.wickets;
      l.bowlBalls += w.balls;
      l.bowlRuns += w.runs;
      if (w.wickets > l.best[0] || (w.wickets === l.best[0] && w.runs < l.best[1])) l.best = [w.wickets, w.runs];
    }
  }
}

function simFixture(state: TournamentState, f: Fixture, r: () => number): FixtureResult {
  const a = team(f.sides[0]);
  const b = team(f.sides[1]);
  const cfg = matchConfig(state, f, [a, b], [{ who: "ai", label: a.short }, { who: "ai", label: b.short }], Math.floor(r() * 1e9), r() < 0.5 ? 0 : 1);
  const m = simulateMatch(cfg);
  addStats(state, m);
  const res = resultFromMatch(m, f.sides);
  // Playoffs can't end level: settle a tie with a Super Over (a coin-flip here)
  if (f.stage && res.winner === null) {
    res.winner = r() < 0.5 ? 0 : 1;
    res.text = `${team(f.sides[res.winner]).name} won the Super Over`;
  }
  return res;
}

const winnerOf = (f: Fixture) => (f.result && f.result.winner !== null ? f.sides[f.result.winner] : f.sides[0]);
const loserOf = (f: Fixture) => (f.result && f.result.winner !== null ? f.sides[1 - f.result.winner] : f.sides[1]);
const PLAYOFF_GROUND = "colonial";

/** Simulate AI-vs-AI fixtures until the human has a match to play; set up each playoff once it is known. */
export function advance(state0: TournamentState): TournamentState {
  const state: TournamentState = { ...state0, fixtures: state0.fixtures.map((f) => ({ ...f })), stats: { ...state0.stats } };
  for (const k of Object.keys(state.stats)) state.stats[k] = { ...state.stats[k], best: [...state.stats[k].best] as [number, number] };
  const r = rng(state.seed + state.fixtures.filter((f) => f.result).length * 101);
  for (let guard = 0; guard < 200; guard++) {
    const f = state.fixtures.find((x) => !x.result);
    if (f) {
      if (f.sides.includes("user")) break; // wait for the human
      f.result = simFixture(state, f, r);
      continue;
    }
    // Everything scheduled so far is played: what comes next?
    const po = (s: Stage) => state.fixtures.find((x) => x.stage === s);
    if (state.stage === "league") {
      const t = table(state);
      state.stage = "playoffs";
      state.fixtures.push({ sides: [t[0].id, t[1].id], groundId: PLAYOFF_GROUND, result: null, stage: "q1" });
      state.fixtures.push({ sides: [t[2].id, t[3].id], groundId: PLAYOFF_GROUND, result: null, stage: "elim" });
    } else if (state.stage === "playoffs") {
      const q1 = po("q1")!;
      const el = po("elim")!;
      const q2 = po("q2");
      const fin = po("final");
      if (!q2) state.fixtures.push({ sides: [loserOf(q1), winnerOf(el)], groundId: PLAYOFF_GROUND, result: null, stage: "q2" });
      else if (!fin) state.fixtures.push({ sides: [winnerOf(q1), winnerOf(q2)], groundId: PLAYOFF_GROUND, result: null, stage: "final" });
      else {
        state.stage = "done";
        state.champion = winnerOf(fin);
        break;
      }
    } else break;
  }
  return state;
}

/** Let the AI play the human's next match for them (no rewards), then carry on the season. */
export function simUserFixture(state: TournamentState, profile: Profile): TournamentState {
  const idx = nextFixture(state);
  if (idx < 0) return state;
  const f = state.fixtures[idx];
  const me = teamDef("user", profile);
  const sides: [TeamDef, TeamDef] = f.sides[0] === "user" ? [me, team(f.sides[1])] : [team(f.sides[0]), me];
  const r = rng(state.seed + idx * 7919);
  const cfg = matchConfig(state, f, sides, [{ who: "ai", label: sides[0].short }, { who: "ai", label: sides[1].short }], Math.floor(r() * 1e9), r() < 0.5 ? 0 : 1);
  return recordResult(state, simulateMatch(cfg)).state;
}

/** Record the human's finished match, then simulate whatever comes next. */
export function recordResult(state0: TournamentState, match: Match): { state: TournamentState; cupWon: boolean } {
  if (!isCurrent(state0)) return { state: state0, cupWon: false };
  const idx = nextFixture(state0);
  if (idx < 0) return { state: state0, cupWon: false };
  const state: TournamentState = { ...state0, fixtures: state0.fixtures.map((f) => ({ ...f })), stats: { ...state0.stats } };
  for (const k of Object.keys(state.stats)) state.stats[k] = { ...state.stats[k], best: [...state.stats[k].best] as [number, number] };
  const f = state.fixtures[idx];
  f.result = resultFromMatch(match, f.sides);
  addStats(state, match);
  if (f.stage && f.result.winner === null) {
    // a tied playoff goes to the side that finished higher in the league
    const t = table(state);
    const pos = (id: string) => t.findIndex((row) => row.id === id);
    f.result.winner = pos(f.sides[0]) <= pos(f.sides[1]) ? 0 : 1;
    f.result.text += " (higher league finish goes through)";
  }
  const next = advance(state);
  return { state: next, cupWon: next.stage === "done" && next.champion === "user" };
}

// ---------- table and caps ----------

export function table(state: TournamentState, profile?: Profile): TableRow[] {
  const rows = new Map<string, TableRow>();
  for (const id of state.teams) {
    const n = teamName(id, profile);
    rows.set(id, { id, name: n.name, short: n.short, played: 0, won: 0, lost: 0, tied: 0, points: 0, nrr: 0, runsFor: 0, ballsFor: 0, runsAgainst: 0, ballsAgainst: 0, form: [] });
  }
  for (const f of state.fixtures) {
    if (!f.result || f.stage || f.final) continue;
    const res = f.result;
    f.sides.forEach((id, i) => {
      const row = rows.get(id);
      if (!row) return;
      const o = 1 - i;
      row.played++;
      row.runsFor += res.runs[i];
      row.ballsFor += res.balls[i];
      row.runsAgainst += res.runs[o];
      row.ballsAgainst += res.balls[o];
      if (res.winner === null) {
        row.tied++;
        row.points += 1;
        row.form.push("T");
      } else if (res.winner === i) {
        row.won++;
        row.points += 2;
        row.form.push("W");
      } else {
        row.lost++;
        row.form.push("L");
      }
      if (row.form.length > 5) row.form.shift();
    });
  }
  for (const row of rows.values()) {
    const rf = row.ballsFor ? (row.runsFor / row.ballsFor) * 6 : 0;
    const ra = row.ballsAgainst ? (row.runsAgainst / row.ballsAgainst) * 6 : 0;
    row.nrr = Math.round((rf - ra) * 1000) / 1000;
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || b.nrr - a.nrr || b.won - a.won);
}

/** Orange Cap (most runs) and Purple Cap (most wickets) races. */
export function caps(state: TournamentState, n = 5): { orange: PlayerLine[]; purple: PlayerLine[] } {
  const all = Object.values(state.stats ?? {});
  const orange = [...all].sort((a, b) => b.runs - a.runs || a.balls - b.balls).slice(0, n);
  const purple = [...all].filter((p) => p.wkts > 0).sort((a, b) => b.wkts - a.wkts || a.bowlRuns / Math.max(1, a.bowlBalls) - b.bowlRuns / Math.max(1, b.bowlBalls)).slice(0, n);
  return { orange, purple };
}
