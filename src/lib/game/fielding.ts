// Field placements and the fielding simulation: where the hit goes, who chases it,
// catches and drops, throws, how many runs the batters dare to take, run-outs.
import type { Difficulty } from "./config";
import { clamp } from "./random";
import { PITCH_LENGTH, type BowlStyle, type FieldPlay, type FieldPreset, type Fielder, type RunningMode } from "./types";

export const PITCH_MID_Y = PITCH_LENGTH / 2;

/** Positions as [angle° from straight (+ = leg side), distance m from the striker]; "deep" = on the boundary. */
type Spot = [string, number, number | "deep"];

const FIELDS: Record<FieldPreset, Spot[]> = {
  attacking: [["slip1", -171, 0], ["slip2", -166, 0], ["gully", -138, 19], ["point", -96, 24], ["cover", -58, 27], ["mid-off", -16, 28], ["mid-on", 16, 28], ["midwicket", 58, 26], ["fine leg", 162, "deep"]],
  balanced: [["slip1", -171, 0], ["point", -95, 25], ["cover", -57, 28], ["mid-off", -15, 29], ["mid-on", 15, 29], ["midwicket", 60, 27], ["square leg", 96, 25], ["third man", -158, "deep"], ["fine leg", 160, "deep"]],
  defensive: [["point", -96, 26], ["deep cover", -55, "deep"], ["long-off", -14, "deep"], ["long-on", 14, "deep"], ["deep midwicket", 58, "deep"], ["deep square", 98, "deep"], ["fine leg", 158, "deep"], ["third man", -158, "deep"], ["short fine", 135, 20]],
  legtrap: [["slip1", -171, 0], ["point", -96, 25], ["mid-off", -16, 28], ["short leg", 88, 6], ["leg gully", 135, 14], ["midwicket", 55, 26], ["deep square", 98, "deep"], ["fine leg", 158, "deep"], ["long-on", 14, "deep"]],
  spin: [["slip1", -150, 3.2], ["short leg", 85, 6], ["point", -95, 24], ["cover", -55, 27], ["mid-off", -14, 27], ["mid-on", 14, 27], ["deep midwicket", 55, "deep"], ["long-on", 10, "deep"], ["deep square", 100, "deep"]],
};

/** Distance from the striker to the boundary in a given direction (ellipse centred mid-pitch). */
export function boundaryDistance(angleDeg: number, b: { x: number; y: number }): number {
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = Math.cos(a);
  // Solve ((t dx)/bx)^2 + ((t dy - c)/by)^2 = 1 for t > 0, c = mid-pitch
  const c = PITCH_MID_Y;
  const A = (dx * dx) / (b.x * b.x) + (dy * dy) / (b.y * b.y);
  const B = (-2 * dy * c) / (b.y * b.y);
  const C = (c * c) / (b.y * b.y) - 1;
  return (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A);
}

export function outsideBoundary(x: number, y: number, b: { x: number; y: number }): boolean {
  return (x / b.x) ** 2 + ((y - PITCH_MID_Y) / b.y) ** 2 >= 1;
}

export function fieldFor(preset: FieldPreset, style: BowlStyle, d: Difficulty, boundary = { x: 64, y: 70 }): Fielder[] {
  const spin = style === "offspin" || style === "legspin";
  const keeperBack = spin ? 1.2 : 11.5;
  const list: Fielder[] = [];
  const base = (id: string, role: string, x: number, y: number, extra: Partial<Fielder> = {}): Fielder => ({
    id,
    role,
    x,
    y,
    speed: 6.2 * d.fieldSpeed,
    reaction: 0.45,
    reach: 1.1,
    catching: 0.86,
    ...extra,
  });
  list.push(base("keeper", "keeper", 0.15, -keeperBack, { reaction: 0.12, reach: 1.7, catching: 0.95, speed: 5.5 * d.fieldSpeed }));
  list.push(base("bowler", "bowler", -0.9, 16.8, { reaction: 0.25, reach: 1.4 }));
  for (const [role, ang, dist] of FIELDS[spin && preset !== "defensive" ? (preset === "attacking" || preset === "spin" ? "spin" : preset) : preset]) {
    let r: number;
    if (dist === "deep") r = boundaryDistance(ang, boundary) - 5;
    else if (role.startsWith("slip")) r = spin ? 3.2 : keeperBack + 1.6;
    else r = dist;
    const a = (ang * Math.PI) / 180;
    const close = r < 15 && !role.startsWith("slip");
    list.push(
      base(role.replace(/\s+/g, "-"), role, r * Math.sin(a), r * Math.cos(a), {
        reaction: role.startsWith("slip") ? 0.16 : close ? 0.28 : 0.45,
        reach: role.startsWith("slip") ? 1.5 : 1.1,
        catching: role.startsWith("slip") ? 0.9 : 0.86,
      }),
    );
  }
  return list;
}

export interface HitContext {
  exit: { angle: number; speed: number; elev: number };
  contactZ: number;
  fielders: Fielder[];
  boundary: { x: number; y: number };
  running: RunningMode;
  difficulty: Difficulty;
  /** edges carry less and die quickly */
  edge: boolean;
  r: () => number;
}

const DT = 0.02;
const DIVE = 1.3; // extra reach of a full-length dive

export function simulateHit(c: HitContext): FieldPlay {
  const { r, difficulty: diff } = c;
  const a = (c.exit.angle * Math.PI) / 180;
  const e = (c.exit.elev * Math.PI) / 180;
  let x = 0.22;
  let y = 0.6;
  let z = c.contactZ;
  let vh = c.exit.speed * Math.cos(e);
  let vz = c.exit.speed * Math.sin(e);
  const dx = Math.sin(a);
  const dy = Math.cos(a);
  let touched = false;
  let t = 0;
  const path: FieldPlay["ballPath"] = [{ t: 0, x, y, z }];
  const play: FieldPlay = {
    ballPath: path,
    fielders: c.fielders.map((f) => ({ ...f })),
    chaser: null,
    backups: [],
    catchAttempt: null,
    throw: null,
    runs: 0,
    boundary: 0,
    runOut: null,
    runTimes: [],
    duration: 2,
    overthrow: 0,
  };

  let fielded: null | { f: Fielder; t: number; x: number; y: number; dive: boolean } = null;
  const blocked = new Map<string, number>();
  let stopped = false;
  const decel = 4.6; // quick outfield
  const canBeCaught = c.exit.elev > 1 || c.edge;

  for (let step = 0; step < 600 && !fielded; step++) {
    // Move the ball
    if (!stopped) {
      if (z > 0 || vz > 0) {
        vz -= 9.81 * DT;
        vh *= 1 - 0.09 * DT;
        z += vz * DT;
        if (z <= 0) {
          z = 0;
          if (Math.abs(vz) > 2.2) {
            // Shallow impacts skid on (drives); steep ones (skiers) die
            const steep = Math.abs(vz) / Math.max(vh, 1);
            vh *= c.edge ? 0.45 : steep < 0.3 ? 0.9 : steep < 0.8 ? 0.72 : 0.55;
            vz = -vz * 0.3;
          } else {
            vz = 0;
          }
          touched = true;
        }
      } else {
        vh -= decel * DT;
        if (vh <= 0) {
          vh = 0;
          stopped = true;
        }
      }
      x += vh * dx * DT;
      y += vh * dy * DT;
    }
    t += DT;
    if (step % 2 === 0) path.push({ t, x, y, z });

    // Boundary
    if (outsideBoundary(x, y, c.boundary)) {
      // A fielder on the rope can still take a catch if it's within reach
      play.boundary = touched ? 4 : 6;
      break;
    }

    // Fielders: clean take within reach, or a dive that may fail
    const airborne = !touched && z > 0.05;
    const catchable = airborne && canBeCaught && z >= 0.35 && z <= 2.4;
    const groundable = !airborne && z <= 0.7;
    if (catchable || groundable) {
      let best: null | { f: Fielder; slack: number; dive: boolean } = null;
      for (const f of play.fielders) {
        if ((blocked.get(f.id) ?? 0) > t) continue;
        if (f.role === "keeper" && y > 0.1) continue; // keeper only takes what goes past the stumps
        if (t < 0.12) continue; // nobody intercepts off the face of the bat
        const avail = t - f.reaction;
        if (avail <= 0) continue;
        const run = f.speed * avail;
        const need = Math.hypot(f.x - x, f.y - y) - f.reach;
        if (need <= run) {
          const slack = run - need;
          if (!best || best.dive || slack > best.slack) best = { f, slack, dive: false };
        } else if (need - DIVE <= run && (!best || best.dive)) {
          best = { f, slack: run - need + DIVE, dive: true };
        }
      }
      if (best) {
        if (best.dive && groundable && r() > 0.5 * diff.catching) {
          // Dive and miss: ball deflects on, fielder is out of the play for a while
          blocked.set(best.f.id, t + 2);
          vh *= 0.75;
        } else {
          fielded = { f: best.f, t, x, y, dive: best.dive };
        }
      }
    }
    if (stopped && !fielded) {
      // Ball has stopped: the nearest fielder walks to it
      let nearest: Fielder | null = null;
      let nt = Infinity;
      for (const f of play.fielders) {
        const tt = f.reaction + Math.max(0, Math.hypot(f.x - x, f.y - y) - f.reach) / f.speed;
        if (tt < nt) {
          nt = tt;
          nearest = f;
        }
      }
      if (nearest) fielded = { f: nearest, t: Math.max(t, nt), x, y, dive: false };
    }
  }

  // Backups drift towards where the ball goes
  const last = path[path.length - 1];
  play.backups = play.fielders
    .filter((f) => f.role !== "keeper" && f.role !== "bowler" && (!fielded || f.id !== fielded.f.id))
    .map((f) => {
      const d = Math.hypot(last.x - f.x, last.y - f.y);
      const k = clamp(8 / Math.max(d, 1), 0, 0.35);
      return { id: f.id, to: { x: f.x + (last.x - f.x) * k, y: f.y + (last.y - f.y) * k } };
    });

  if (play.boundary) {
    // Chaser runs towards the rope but doesn't get there
    const chaser = nearestTo(play.fielders, last.x, last.y);
    if (chaser) {
      const avail = Math.max(0, last.t - chaser.reaction);
      const d = Math.hypot(last.x - chaser.x, last.y - chaser.y);
      const k = clamp((chaser.speed * avail) / Math.max(d, 0.1), 0, 0.92);
      play.chaser = { id: chaser.id, from: { x: chaser.x, y: chaser.y }, to: { x: chaser.x + (last.x - chaser.x) * k, y: chaser.y + (last.y - chaser.y) * k }, start: chaser.reaction, arrive: last.t, dive: k > 0.85 };
    }
    play.duration = last.t + 1.4;
    return play;
  }

  if (!fielded) {
    play.duration = last.t + 1;
    return play;
  }

  const f = fielded.f;
  play.chaser = { id: f.id, from: { x: f.x, y: f.y }, to: { x: fielded.x, y: fielded.y }, start: f.reaction, arrive: fielded.t, dive: fielded.dive };
  let tf = fielded.t;

  // Catch?
  const lastSample = path[path.length - 1];
  const inAir = !touched && lastSample.z > 0.05;
  if (inAir) {
    let p = f.catching * diff.catching * (fielded.dive ? 0.62 : 1);
    if (c.exit.speed > 26 && fielded.t < 0.7) p *= 0.72; // fizzing straight at a close fielder
    if (f.role === "keeper" || f.role.startsWith("slip")) p = Math.min(0.97, p * 1.05);
    const caught = r() < p;
    play.catchAttempt = { t: fielded.t, caught, fielderId: f.id };
    if (caught) {
      play.duration = fielded.t + 1.6;
      return play;
    }
    // Dropped: ball spills, picked up a moment later
    tf += 1.0 + r() * 0.5;
    path.push({ t: tf, x: fielded.x + (r() - 0.5) * 2, y: fielded.y + (r() - 0.5) * 2, z: 0 });
  } else if (r() < 0.035) {
    // Misfield
    tf += 1.3;
    path.push({ t: tf, x: fielded.x + dx * 3, y: fielded.y + dy * 3, z: 0 });
  }

  // Throw to the nearer end
  const q = path[path.length - 1];
  const toStriker = Math.hypot(q.x, q.y) <= Math.hypot(q.x, q.y - PITCH_LENGTH);
  const end = toStriker ? { x: 0, y: -0.6 } : { x: 0, y: PITCH_LENGTH + 0.6 };
  const throwDist = Math.hypot(q.x - end.x, q.y - end.y);
  const pickup = 0.42 / diff.fieldSpeed;
  const throwStart = tf + pickup;
  const throwEnd = throwStart + throwDist / (27 * diff.fieldSpeed);
  play.throw = { from: { x: q.x, y: q.y }, to: end, start: throwStart, end: throwEnd, toEnd: toStriker ? "striker" : "nonstriker" };

  // Running between the wickets
  const first = 3.0;
  const next = 3.05;
  const completeAt = (k: number) => first + next * (k - 1);
  const margin = c.running === "aggressive" ? 0.1 : 0.5;
  let runs = 0;
  while (runs < 3 && completeAt(runs + 1) + margin <= throwEnd) runs++;
  // Aggressive running goes for the marginal extra run
  if (c.running === "aggressive" && runs < 3 && completeAt(runs + 1) <= throwEnd + 0.4) {
    const direct = r() < (throwDist < 18 ? 0.4 : 0.22);
    const arrival = throwEnd + (direct ? 0 : 0.6) + (r() - 0.5) * 0.25;
    if (completeAt(runs + 1) > arrival) {
      // Which batter is short: the one running to the end the ball went to
      play.runOut = { end: play.throw.toEnd, t: arrival };
      play.runs = runs;
      play.runTimes = Array.from({ length: runs }, (_, i) => completeAt(i + 1));
      play.duration = Math.max(arrival, completeAt(runs)) + 1.4;
      return play;
    }
    runs++;
  }
  if (runs > 0 && r() < 0.03) play.overthrow = 1;
  play.runs = runs;
  play.runTimes = Array.from({ length: runs + play.overthrow }, (_, i) => completeAt(i + 1));
  play.duration = Math.max(throwEnd, runs ? completeAt(runs + play.overthrow) : 0) + 0.9;
  return play;
}

function nearestTo(fs: Fielder[], x: number, y: number): Fielder | null {
  let best: Fielder | null = null;
  let bd = Infinity;
  for (const f of fs) {
    if (f.role === "keeper") continue;
    const d = Math.hypot(f.x - x, f.y - y);
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  return best;
}
