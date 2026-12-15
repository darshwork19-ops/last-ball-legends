// Match state: innings, scorecards, strike rotation, overs, bowling changes and the result.
import { maxOversPerBowler } from "./config";
import type { BallEvent, BallOutcome, BatterCard, BowlerCard, Innings, Match, MatchConfig, MatchResult, MatchSummary, TeamDef } from "./types";

export const oversText = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;

function newInnings(config: MatchConfig, team: number, target: number | null): Innings {
  const bat = config.teams[team];
  const bowl = config.teams[1 - team];
  const batters: BatterCard[] = bat.players.map((p, idx) => ({ idx, name: p.name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null }));
  const bowlers: BowlerCard[] = bowl.players
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.style)
    .sort((a, b) => b.p.bowl - a.p.bowl)
    .slice(0, 6)
    .map(({ p, idx }) => ({ idx, name: p.name, style: p.style!, balls: 0, runs: 0, wickets: 0, maidens: 0, wides: 0, noBalls: 0 }));
  return {
    team,
    runs: 0,
    wickets: 0,
    balls: 0,
    extras: { wd: 0, nb: 0, b: 0, lb: 0 },
    batters,
    bowlers,
    striker: 0,
    nonStriker: 1,
    nextIn: 2,
    bowler: 0,
    lastOverBowler: -1,
    thisOver: [],
    overs: [],
    fow: [],
    partnership: { runs: 0, balls: 0 },
    freeHit: false,
    target,
    complete: false,
    perfectStreak: 0,
    boundaryStreak: 0,
  };
}

export function createMatch(config: MatchConfig): Match {
  const first = newInnings(config, config.battingFirst, null);
  const m: Match = { config, innings: [first], current: 0, result: null };
  const pre = config.preset;
  if (pre?.secondInnings) {
    // Challenge starting in the chase: invent a first innings that sets the target
    const target = pre.target ?? 20;
    first.runs = target - 1;
    first.balls = config.overs * 6;
    first.complete = true;
    const second = newInnings(config, (1 - config.battingFirst) as 0 | 1, target);
    m.innings.push(second);
    m.current = 1;
    applyPreset(second, config);
  } else if (pre) {
    applyPreset(first, config);
  }
  return m;
}

function applyPreset(inn: Innings, config: MatchConfig) {
  const pre = config.preset!;
  if (pre.runs) inn.runs = pre.runs;
  if (pre.wickets) {
    inn.wickets = pre.wickets;
    for (let i = 0; i < pre.wickets; i++) inn.batters[i].out = "out earlier";
    inn.striker = pre.wickets;
    inn.nonStriker = pre.wickets + 1;
    inn.nextIn = pre.wickets + 2;
  }
  if (pre.balls) inn.balls = Math.min(config.overs * 6 - 1, pre.balls); // legal balls already bowled
  if (pre.bowlerStyle) {
    const i = inn.bowlers.findIndex((b) => b.style === pre.bowlerStyle);
    if (i >= 0) inn.bowler = i;
  }
}

export const currentInnings = (m: Match) => m.innings[m.current];
export const battingTeam = (m: Match): TeamDef => m.config.teams[currentInnings(m).team];
export const bowlingTeam = (m: Match): TeamDef => m.config.teams[1 - currentInnings(m).team];
export const ballsLeft = (m: Match) => m.config.overs * 6 - currentInnings(m).balls;
export const runsNeeded = (m: Match) => {
  const inn = currentInnings(m);
  return inn.target === null ? null : Math.max(0, inn.target - inn.runs);
};
export const wicketsLeft = (m: Match) => m.config.wickets - currentInnings(m).wickets;
export const runRate = (runs: number, balls: number) => (balls ? (runs * 6) / balls : 0);

/** Bowlers allowed to bowl the next over (not the last over's bowler, quota left). */
export function eligibleBowlers(m: Match): number[] {
  const inn = currentInnings(m);
  const quota = maxOversPerBowler(m.config.overs) * 6;
  const ok = inn.bowlers.map((b, i) => ({ b, i })).filter(({ b, i }) => i !== inn.lastOverBowler && b.balls < quota);
  if (ok.length) return ok.map(({ i }) => i);
  // Never get stuck: least-used bowler other than the last one, else anyone
  const others = inn.bowlers.map((b, i) => ({ b, i })).filter(({ i }) => i !== inn.lastOverBowler);
  return (others.length ? others : inn.bowlers.map((b, i) => ({ b, i }))).sort((a, b) => a.b.balls - b.b.balls).map(({ i }) => i);
}

export function setBowler(m: Match, i: number) {
  currentInnings(m).bowler = i;
}

/** AI captain picks the next bowler: best available, spinners on dry pitches, quicks at the death. */
export function aiChooseBowler(m: Match): number {
  const inn = currentInnings(m);
  const list = eligibleBowlers(m);
  const team = bowlingTeam(m);
  const death = ballsLeft(m) <= 12;
  let best = list[0];
  let score = -1;
  for (const i of list) {
    const b = inn.bowlers[i];
    const rating = team.players[b.idx].bowl;
    let s = rating;
    const spin = b.style === "offspin" || b.style === "legspin";
    if (m.config.pitch === "dry" && spin) s += 12;
    if (m.config.pitch === "green" && !spin) s += 10;
    if (death && !spin) s += 8;
    s -= b.balls * 0.8 + (b.balls ? (b.runs / b.balls) * 6 : 0);
    if (s > score) {
      score = s;
      best = i;
    }
  }
  return best;
}

export interface ApplyResult {
  overComplete: boolean;
  inningsComplete: boolean;
  matchComplete: boolean;
  newBatter: string | null;
  milestone: string | null;
  maiden: boolean;
  hatTrick: boolean;
}

/** Apply a resolved ball to the match. Returns what changed so the UI can react. */
export function applyOutcome(m: Match, o: BallOutcome): ApplyResult {
  const inn = currentInnings(m);
  const res: ApplyResult = { overComplete: false, inningsComplete: false, matchComplete: false, newBatter: null, milestone: null, maiden: false, hatTrick: false };
  const striker = inn.batters[inn.striker];
  const bowler = inn.bowlers[inn.bowler];
  const ex = o.extras;
  const legal = ex.kind !== "wd" && ex.kind !== "nb";

  // Runs
  let teamRuns = o.batRuns;
  if (ex.kind === "wd") {
    teamRuns = ex.runs;
    inn.extras.wd += ex.runs;
    bowler.wides++;
    bowler.runs += ex.runs;
  } else if (ex.kind === "nb") {
    teamRuns = o.batRuns + ex.runs;
    inn.extras.nb += ex.runs;
    bowler.noBalls++;
    bowler.runs += o.batRuns + ex.runs;
    striker.runs += o.batRuns;
    striker.balls++;
  } else if (ex.kind === "b" || ex.kind === "lb") {
    teamRuns = ex.runs;
    inn.extras[ex.kind] += ex.runs;
    striker.balls++;
  } else {
    striker.runs += o.batRuns;
    striker.balls++;
    bowler.runs += o.batRuns;
  }
  if (o.batRuns === 4) striker.fours++;
  if (o.batRuns === 6) striker.sixes++;
  const before = striker.runs - o.batRuns;
  if (before < 50 && striker.runs >= 50) res.milestone = `Fifty for ${striker.name}!`;
  if (before < 100 && striker.runs >= 100) res.milestone = `Hundred for ${striker.name}!`;
  inn.runs += teamRuns;
  inn.partnership.runs += teamRuns;
  if (legal) {
    inn.balls++;
    bowler.balls++;
    inn.partnership.balls++;
  }
  inn.freeHit = o.freeHitNext;

  // Streaks (for achievements / challenges)
  inn.perfectStreak = o.contact.timing === "perfect" && o.contact.kind !== "leave" ? inn.perfectStreak + 1 : 0;
  inn.boundaryStreak = o.batRuns >= 4 ? inn.boundaryStreak + 1 : legal ? 0 : inn.boundaryStreak;

  // Wicket
  let label = ex.kind === "wd" ? "wd" : ex.kind === "nb" ? (o.batRuns ? `nb+${o.batRuns}` : "nb") : ex.kind ? `${ex.runs}${ex.kind}` : String(o.batRuns);
  if (o.wicket) {
    const who = o.wicket.who === "striker" ? inn.striker : inn.nonStriker;
    const card = inn.batters[who];
    const bowl = inn.bowlers[inn.bowler].name;
    const fielderName = o.wicket.fielder ? o.wicket.fielder.replace(/-/g, " ") : "";
    card.dismissal = o.wicket.kind;
    card.out =
      o.wicket.kind === "bowled" ? `b ${bowl}` :
      o.wicket.kind === "lbw" ? `lbw b ${bowl}` :
      o.wicket.kind === "caughtbehind" ? `c †keeper b ${bowl}` :
      o.wicket.kind === "caught" ? `c ${fielderName} b ${bowl}` :
      o.wicket.kind === "stumped" ? `st †keeper b ${bowl}` :
      `run out (${fielderName || "fielder"})`;
    inn.wickets++;
    if (o.wicket.bowlerCredit) bowler.wickets++;
    inn.fow.push({ runs: inn.runs, wicket: inn.wickets, over: oversText(inn.balls), name: card.name });
    inn.partnership = { runs: 0, balls: 0 };
    label = "W";
    // hat-trick: this bowler's last 3 legal-or-not deliveries in the innings were wickets
    const recent = [...inn.overs.flat(), ...inn.thisOver].slice(-2);
    if (recent.length === 2 && recent.every((b) => b.wicket) && o.wicket.bowlerCredit) res.hatTrick = true;
  }

  const ev: BallEvent = {
    label,
    runs: teamRuns,
    legal,
    wicket: Boolean(o.wicket),
    timing: o.contact.timing,
    shot: o.contact.shot,
    delivery: o.delivery.plan.type,
    lengthCat: o.delivery.lengthCat,
    lineCat: o.delivery.lineCat,
    batRuns: o.batRuns,
  };
  inn.thisOver.push(ev);

  // Strike rotation on runs actually run (byes too); boundaries don't swap
  const ranRuns = o.play && !o.play.boundary ? o.play.runs + o.play.overthrow : ex.kind === "b" || ex.kind === "lb" ? ex.runs : 0;
  if (o.wicket) {
    const outIdx = o.wicket.who === "striker" ? inn.striker : inn.nonStriker;
    // Run out: batters may have crossed; keep it simple: survivor stays at his end
    const survivor = outIdx === inn.striker ? inn.nonStriker : inn.striker;
    if (inn.wickets < m.config.wickets && inn.nextIn < inn.batters.length) {
      const incoming = inn.nextIn++;
      res.newBatter = inn.batters[incoming].name;
      if (outIdx === inn.striker) inn.striker = incoming;
      else inn.nonStriker = incoming;
      if (o.wicket.kind === "runout" && ranRuns % 2 === 1) [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
    }
    void survivor;
  } else if (ranRuns % 2 === 1) {
    [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
  }

  // Over complete
  if (legal && inn.balls % 6 === 0) {
    res.overComplete = true;
    const overRuns = inn.thisOver.reduce((t, b) => t + (/^\d+l?b$/.test(b.label) ? 0 : b.runs), 0);
    if (overRuns === 0 && inn.thisOver.filter((b) => b.legal).length === 6) {
      bowler.maidens++;
      res.maiden = true;
    }
    inn.overs.push(inn.thisOver);
    inn.thisOver = [];
    inn.lastOverBowler = inn.bowler;
    [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
  }

  // Innings / match complete
  const allOut = inn.wickets >= m.config.wickets || inn.nextIn > inn.batters.length;
  const oversDone = inn.balls >= m.config.overs * 6;
  const chased = inn.target !== null && inn.runs >= inn.target;
  if (allOut || oversDone || chased) {
    inn.complete = true;
    res.inningsComplete = true;
    if (!res.overComplete && inn.thisOver.length) {
      inn.overs.push(inn.thisOver);
      inn.thisOver = [];
    }
    if (m.current === 0 && !m.config.preset?.secondInnings) {
      m.innings.push(newInnings(m.config, 1 - inn.team, inn.runs + 1));
      m.current = 1;
    } else {
      res.matchComplete = true;
      m.result = decideResult(m);
    }
  }
  return res;
}

export function decideResult(m: Match): MatchResult {
  const [a, b] = m.innings;
  const t1 = m.config.teams[a.team];
  const t2 = m.config.teams[b.team];
  let winner: 0 | 1 | null;
  let margin: string;
  if (b.runs >= (b.target ?? Infinity)) {
    winner = b.team as 0 | 1;
    const w = m.config.wickets - b.wickets;
    const bl = m.config.overs * 6 - b.balls;
    margin = `${w} wicket${w === 1 ? "" : "s"}${bl ? ` (${bl} ball${bl === 1 ? "" : "s"} left)` : ""}`;
  } else if (b.runs === a.runs) {
    winner = null;
    margin = "";
  } else {
    winner = a.team as 0 | 1;
    const r = a.runs - b.runs;
    margin = `${r} run${r === 1 ? "" : "s"}`;
  }
  const text = winner === null ? "Match tied!" : `${(winner === a.team ? t1 : t2).name} won by ${margin}`;
  return { winner, text, margin, playerOfMatch: playerOfMatch(m, winner) };
}

function playerOfMatch(m: Match, winner: 0 | 1 | null): string {
  let best = "";
  let score = -1;
  for (const inn of m.innings) {
    const winBonus = (team: number) => (winner === team ? 1.25 : 1);
    for (const b of inn.batters) {
      const s = (b.runs + b.sixes * 2 + (b.balls ? (b.runs / b.balls) * 5 : 0)) * winBonus(inn.team);
      if (s > score) {
        score = s;
        best = b.name;
      }
    }
    for (const bw of inn.bowlers) {
      const s = (bw.wickets * 22 - bw.runs * 0.4 + bw.balls * 0.6) * winBonus(1 - inn.team);
      if (s > score) {
        score = s;
        best = bw.name;
      }
    }
  }
  return best;
}

export const scoreText = (inn: Innings) => `${inn.runs}/${inn.wickets} (${oversText(inn.balls)})`;

/** The human side's performance for progression. humanTeam = index of the human's team in config.teams. */
export function summaryFor(m: Match, humanTeam: 0 | 1): MatchSummary {
  const batInn = m.innings.find((i) => i.team === humanTeam);
  const bowlInn = m.innings.find((i) => i.team !== humanTeam);
  const user = m.config.teams[humanTeam];
  let runs = 0, balls = 0, fours = 0, sixes = 0, outs = 0, perfects = 0, maxPerfect = 0, maxBoundary = 0;
  if (batInn) {
    for (const b of batInn.batters) {
      runs += b.runs;
      balls += b.balls;
      fours += b.fours;
      sixes += b.sixes;
      if (b.out && b.out !== "out earlier") outs++;
    }
    let pStreak = 0, bStreak = 0;
    for (const ev of [...batInn.overs.flat(), ...batInn.thisOver]) {
      if (ev.timing === "perfect" && ev.shot) {
        perfects++;
        pStreak++;
      } else if (ev.legal) pStreak = 0;
      if ((ev.batRuns ?? 0) >= 4) bStreak++;
      else if (ev.legal) bStreak = 0;
      maxPerfect = Math.max(maxPerfect, pStreak);
      maxBoundary = Math.max(maxBoundary, bStreak);
    }
  }
  let wickets = 0, ballsBowled = 0, runsConceded = 0, hatTrick = false;
  if (bowlInn) {
    for (const bw of bowlInn.bowlers) {
      wickets += bw.wickets;
      ballsBowled += bw.balls;
      runsConceded += bw.runs;
    }
    let streak = 0;
    for (const ev of [...bowlInn.overs.flat(), ...bowlInn.thisOver]) {
      streak = ev.wicket ? streak + 1 : ev.legal ? 0 : streak;
      if (streak >= 3) hatTrick = true;
    }
  }
  const won = m.result ? (m.result.winner === null ? null : m.result.winner === humanTeam) : null;
  const chaseInn = m.innings[1];
  const lastBallWin = Boolean(won && chaseInn && chaseInn.team === humanTeam && chaseInn.balls === m.config.overs * 6);
  const human = m.innings.find((i) => i.team === humanTeam);
  const opp = m.innings.find((i) => i.team !== humanTeam);
  return {
    mode: m.config.mode,
    difficulty: m.config.difficulty,
    won,
    runs,
    balls,
    fours,
    sixes,
    perfects,
    maxPerfectStreak: maxPerfect,
    maxBoundaryStreak: maxBoundary,
    outs,
    wickets,
    ballsBowled,
    runsConceded,
    hatTrick,
    wonOffLastBall: lastBallWin,
    chased: won && chaseInn?.team === humanTeam ? chaseInn.target : null,
    defended: won && chaseInn && chaseInn.team !== humanTeam ? chaseInn.target! - 1 : null,
    challengeId: m.config.challengeId,
    teamScore: human ? `${user.short} ${scoreText(human)}` : "",
    oppScore: opp ? `${m.config.teams[1 - humanTeam].short} ${scoreText(opp)}` : "",
    resultText: m.result?.text ?? "",
    date: new Date().toISOString(),
  };
}
