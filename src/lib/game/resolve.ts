// One ball, start to finish: contact -> fielding -> runs / wicket / extras + commentary.
import { DELIVERY_NAME, SHOT_NAME, type Difficulty } from "./config";
import { CONTACT_Y, ballAt, stumpsCheck, timeAtY } from "./delivery";
import { simulateHit } from "./fielding";
import { pick } from "./random";
import type { BallOutcome, ContactResult, Delivery, Fielder, RunningMode } from "./types";

export interface ResolveCtx {
  delivery: Delivery;
  contact: ContactResult;
  fielders: Fielder[];
  boundary: { x: number; y: number };
  running: RunningMode;
  difficulty: Difficulty;
  freeHit: boolean;
  batterName: string;
  bowlerName: string;
  r: () => number;
}

const ROLE_NAME = (role: string) => role.replace(/-/g, " ");

export function resolveBall(c: ResolveCtx): BallOutcome {
  const { delivery: d, contact: k, r } = c;
  const ball = DELIVERY_NAME[d.plan.type].toLowerCase();
  const base = { delivery: d, contact: k, play: null, batRuns: 0, extras: { kind: null, runs: 0 } as BallOutcome["extras"], wicket: null, freeHitNext: d.noBall };
  const nb = d.noBall;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const extrasFor = (..._args: number[]): BallOutcome["extras"] => (nb ? { kind: "nb", runs: 1 } : { kind: null, runs: 0 });

  // ---------- no bat on ball ----------
  if (k.kind === "leave" || k.kind === "miss") {
    const s = stumpsCheck(d);
    const safe = c.freeHit || nb;
    const played = k.kind === "miss";
    if (!safe && s.pad && s.hitting && !s.pitchedOutsideLeg && (s.padInLine || !played)) {
      const given = !s.umpiresCall || r() < 0.5;
      if (given)
        return { ...base, wicket: { kind: "lbw", who: "striker", bowlerCredit: true }, headline: "LBW!", text: pick([`Trapped in front! The ${ball} straightens and the finger goes up.`, `Plumb! ${c.batterName} is struck on the pad and has to go.`], r), freeHitNext: false };
      return { ...base, notOutAppeal: true, headline: "Not out", text: `Big appeal for LBW... umpire's call, not out. That was close.`, extras: extrasFor(0) };
    }
    if (!safe && !s.pad && s.hitting) {
      return { ...base, wicket: { kind: "bowled", who: "striker", bowlerCredit: true }, headline: "BOWLED!", text: pick([`Timber! The ${ball} crashes into the stumps.`, `Through the gate! ${c.batterName} is bowled.`, `Knocked him over! Stumps everywhere.`], r), freeHitNext: false };
    }
    const spin = d.style === "offspin" || d.style === "legspin";
    if (!safe && spin && played && k.shot && ["lofted", "straight", "cover"].includes(k.shot) && r() < 0.5 * c.difficulty.catching) {
      return { ...base, wicket: { kind: "stumped", who: "striker", bowlerCredit: true, fielder: "keeper" }, headline: "STUMPED!", text: `Down the track, beaten by the turn, and the keeper whips the bails off!`, freeHitNext: false };
    }
    if (d.wide && !played) {
      return { ...base, extras: { kind: "wd", runs: 1 }, headline: "Wide", text: pick(["Too wide, the umpire stretches his arms.", "Strays down the leg side. Wide."], r), freeHitNext: false };
    }
    if (!spin && r() < 0.025) {
      return { ...base, extras: { kind: played ? "lb" : "b", runs: 1 }, headline: played ? "Leg bye" : "Bye", text: "Beats everyone, they scamper through for one.", freeHitNext: nb };
    }
    return {
      ...base,
      extras: extrasFor(0),
      headline: nb ? "No ball!" : played ? "Beaten!" : "Left alone",
      text: nb ? "Overstepped! No ball, and the next one is a free hit." : played ? pick([`Swing and a miss at the ${ball}.`, `Past the outside edge! Lovely bowling.`, `Beaten all ends up.`], r) : `Shoulders arms. Good judgement.`,
    };
  }

  // ---------- bat on ball ----------
  const contactZ = ballAt(d, timeAtY(d, CONTACT_Y)).z;
  // Placement: a perfectly timed shot threads the gap; a good one sometimes does
  let exit = k.exit!;
  if (k.kind === "middle" && (k.timing === "perfect" || (k.timing === "good" && r() < 0.45))) {
    exit = { ...exit, angle: findGap(exit.angle, k.timing === "perfect" ? 24 : 14, c.fielders, r) };
  }
  const play = simulateHit({ exit, contactZ, fielders: c.fielders, boundary: c.boundary, running: c.running, difficulty: c.difficulty, edge: k.kind === "edge", r });

  // Inside edge onto the stumps
  if (k.kind === "edge" && !c.freeHit && !nb && k.exit && k.exit.angle > 140 && stumpsCheck(d).hitting && r() < 0.3) {
    return { ...base, play: null, wicket: { kind: "bowled", who: "striker", bowlerCredit: true }, headline: "PLAYED ON!", text: `Inside edge and onto the stumps. Unlucky!`, freeHitNext: false };
  }

  const shotName = k.shot ? SHOT_NAME[k.shot].toLowerCase() : "shot";
  const fielder = play.chaser ? c.fielders.find((f) => f.id === play.chaser!.id) : undefined;
  const where = fielder ? ROLE_NAME(fielder.role) : "the field";

  if (play.catchAttempt?.caught && !c.freeHit && !nb) {
    const keeper = fielder?.role === "keeper";
    return {
      ...base,
      play,
      wicket: { kind: keeper ? "caughtbehind" : "caught", who: "striker", bowlerCredit: true, fielder: fielder?.role },
      headline: keeper ? "CAUGHT BEHIND!" : "CAUGHT!",
      text: keeper
        ? `Feathered edge and the keeper takes it. Gone!`
        : play.chaser?.dive
          ? `What a catch! Full-length dive at ${where}!`
          : pick([`Straight down the throat of ${where}.`, `${c.batterName} goes for the ${shotName}, finds ${where}. Taken!`], r),
      freeHitNext: false,
    };
  }
  if (play.catchAttempt?.caught) {
    // Free hit / no ball: can't be caught
    play.catchAttempt.caught = false;
  }

  if (play.boundary) {
    const six = play.boundary === 6;
    const t = six
      ? pick([`That's huge! ${c.batterName} sends it into the stands.`, `Out of the ground! Massive ${shotName}.`, `SIX! Clean as you like.`], r)
      : pick([`Cracking ${shotName}, races away to the rope.`, `Pierces the gap. FOUR!`, `Beautifully timed, no stopping that.`], r);
    return { ...base, play, batRuns: play.boundary, extras: extrasFor(play.boundary), headline: six ? "SIX!" : "FOUR!", text: play.catchAttempt && !play.catchAttempt.caught ? `Dropped on the rope... and it's gone for ${play.boundary}!` : t };
  }

  const runs = play.runs + play.overthrow;
  if (play.runOut && !nb) {
    // Who is short: the batter arriving at the end the throw went to on the next run
    const nextRun = play.runs + 1;
    const strikerArrives = (nextRun % 2 === 1) === (play.runOut.end === "nonstriker");
    return {
      ...base,
      play,
      batRuns: play.runs,
      wicket: { kind: "runout", who: strikerArrives ? "striker" : "nonstriker", bowlerCredit: false, fielder: fielder?.role },
      headline: "RUN OUT!",
      text: `Went for the extra run... direct throw from ${where}! Run out.`,
    };
  }
  if (play.runOut) play.runOut = null;

  const dropped = play.catchAttempt && !play.catchAttempt.caught;
  let headline = runs === 0 ? "Dot ball" : `${runs} run${runs > 1 ? "s" : ""}`;
  if (k.kind === "defended" && runs === 0) headline = "Defended";
  const text = dropped
    ? `Dropped! ${where} puts it down. ${runs ? `They take ${runs}.` : "Let off."}`
    : runs === 0
      ? k.kind === "defended"
        ? pick(["Solid forward defence.", "Dead bat, back to the bowler.", "Blocked."], r)
        : pick([`Straight to ${where}. No run.`, `Good fielding at ${where}.`, `Well stopped at ${where}.`], r)
      : runs >= 3
        ? `Into the gap at ${where}, they push hard for ${runs}.`
        : k.kind === "edge"
          ? `Off the edge past ${where}, ${runs} to third man.`
          : pick([`Worked to ${where} for ${runs}.`, `Placed nicely towards ${where}, ${runs} taken.`], r);
  return { ...base, play, batRuns: runs, extras: extrasFor(runs), headline: nb ? `No ball! ${headline}` : dropped ? "DROPPED!" : headline, text };
}

/** Angle within ±spread of `angle` that is furthest from any fielder (as seen from the striker). */
function findGap(angle: number, spread: number, fielders: Fielder[], r: () => number): number {
  const fs = fielders.filter((f) => f.role !== "keeper" && f.role !== "bowler" && Math.hypot(f.x, f.y) < 45);
  const angles = fs.map((f) => (Math.atan2(f.x, f.y) * 180) / Math.PI);
  let best = angle;
  let bestGap = -1;
  for (let a = angle - spread; a <= angle + spread; a += 2) {
    let gap = 180;
    for (const fa of angles) {
      let diff = Math.abs(a - fa) % 360;
      if (diff > 180) diff = 360 - diff;
      gap = Math.min(gap, diff);
    }
    if (gap > bestGap) {
      bestGap = gap;
      best = a;
    }
  }
  return best + (r() - 0.5) * 4;
}
