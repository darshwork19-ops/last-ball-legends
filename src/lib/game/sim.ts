// Instant simulation (no animation): used for other tournament matches and the "simulate innings" option.
import { aiChooseBowler, applyOutcome, ballsLeft, battingTeam, bowlingTeam, createMatch, currentInnings, runsNeeded, wicketsLeft } from "./match";
import { aiAggression, aiBat, contact } from "./batting";
import { difficulty, ground } from "./config";
import { buildDelivery } from "./delivery";
import { fieldFor } from "./fielding";
import { rulePlan } from "./aiBowler";
import { resolveBall } from "./resolve";
import { rng } from "./random";
import type { Match, MatchConfig } from "./types";

/** Bowl one AI-vs-AI ball. */
export function simBall(m: Match, r: () => number) {
  const inn = currentInnings(m);
  // Computer v computer: the difficulty setting is about the human, so these games use one neutral level
  const diff = difficulty("semipro");
  if (inn.balls % 6 === 0 && inn.thisOver.length === 0) inn.bowler = aiChooseBowler(m);
  const bowler = inn.bowlers[inn.bowler];
  const bowlTeam = bowlingTeam(m);
  const batTeam = battingTeam(m);
  const history = [...inn.overs.flat(), ...inn.thisOver].slice(-12);
  const plan = rulePlan({ style: bowler.style, difficulty: diff, history, ballsLeft: ballsLeft(m), totalBalls: m.config.overs * 6, runsNeeded: runsNeeded(m), wicketsLeft: wicketsLeft(m), pitch: m.config.pitch }, r);
  const d = buildDelivery(plan, { style: bowler.style, skill: bowlTeam.players[bowler.idx].bowl, difficulty: diff, pitch: m.config.pitch, time: m.config.time, accuracy: diff.aiAccuracy, r });
  const striker = inn.batters[inn.striker];
  const batSkill = batTeam.players[striker.idx].bat;
  const aggression = aiAggression({ ballsLeft: ballsLeft(m), runsNeeded: runsNeeded(m), wicketsLeft: wicketsLeft(m), overs: m.config.overs, ballsBowled: inn.balls });
  // AI v AI: both sides are the computer, so batting skill comes from the player rating, not the difficulty
  const choice = aiBat(d, { aggression, skill: Math.min(1, (batSkill / 100) * 0.7 + 0.3), steadiness: 0.55 }, diff, r);
  const k = contact(d, choice.shot, choice.deltaMs, { diff, batSkill, r });
  const g = ground(m.config.groundId);
  const fielders = fieldFor(plan.field, bowler.style, diff, g.boundary);
  const o = resolveBall({ delivery: d, contact: k, fielders, boundary: g.boundary, running: aggression > 0.72 ? "aggressive" : "safe", difficulty: diff, freeHit: inn.freeHit, batterName: striker.name, bowlerName: bowler.name, r });
  return applyOutcome(m, o);
}

/** Simulate the rest of the current innings. */
export function simulateInnings(m: Match, r: () => number = Math.random) {
  const start = m.current;
  let guard = 0;
  while (!m.result && m.current === start && guard++ < 1000) simBall(m, r);
}

export function simulateMatch(config: MatchConfig): Match {
  const m = createMatch(config);
  const r = rng(config.seed || 1);
  let guard = 0;
  while (!m.result && guard++ < 2000) simBall(m, r);
  return m;
}
