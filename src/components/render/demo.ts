// Sample scenes: an idle broadcast scene for the menu background, and an aerial FieldPlay for visual tests.
import type { FieldPlay, Fielder, SceneState, TimeOfDay } from "@/lib/game/types";

const FIELD: [string, number, number][] = [
  ["keeper", 0.2, -13.5],
  ["slip1", -1.4, -14.2],
  ["slip2", -2.6, -13.8],
  ["point", -24, -1],
  ["cover", -22, 14],
  ["mid-off", -9, 33],
  ["mid-on", 9, 33],
  ["midwicket", 23, 13],
  ["square-leg", 26, -4],
  ["fine-leg", 22, -48],
  ["bowler", -1.6, 14.5],
];

export function demoFielders(): Fielder[] {
  return FIELD.map(([role, x, y], i) => ({ id: `f${i}`, role, x, y, speed: 6.5, reaction: 0.25, reach: 1.6, catching: 0.8 }));
}

const BAT_KIT = { primary: "#1f4fa8", secondary: "#f5c542" };
const FIELD_KIT = { primary: "#0f6b3e", secondary: "#f2f2f2" };

/** Idle broadcast scene: the bowler loops through run-up, delivery and walk back; the batter waits. */
export function demoScene(now: number, groundId: string, time: TimeOfDay): SceneState {
  const cycle = 7000;
  const t = now % cycle;
  const runUp = t < 2600 ? t / 2600 : 1;
  const followThrough = t < 2600 ? 0 : Math.min(1, (t - 2600) / 1400);
  let ball: SceneState["ball"] = null;
  const trail: SceneState["ballTrail"] = [];
  const flightT = (t - 2600) / 650; // release to the batter
  if (flightT >= 0 && flightT <= 1.25) {
    const pos = (u: number) => {
      const y = 19.3 - 18.6 * u;
      const bounceU = 0.72;
      const z = u < bounceU ? 2.2 - (2.2 * u) / bounceU + Math.sin((u / bounceU) * Math.PI) * 0.15 : Math.sin(((u - bounceU) / (1 - bounceU)) * Math.PI * 0.5) * 0.85;
      return { x: -0.3 + 0.2 * u, y, z: Math.max(0.04, z) };
    };
    const u = Math.min(1, flightT);
    ball = { ...pos(u), visible: flightT <= 1.05 };
    for (let i = 1; i <= 6; i++) if (u - i * 0.04 > 0) trail.unshift({ ...pos(u - i * 0.04) });
  }
  const leave = t > 3240 && t < 4400;
  return {
    camera: "broadcast",
    groundId,
    time,
    pitch: "flat",
    battingKit: BAT_KIT,
    fieldingKit: FIELD_KIT,
    fielders: demoFielders(),
    bowler: { runUp, style: "pace", followThrough },
    batter: leave ? { kind: "shot", shot: "defend", start: now - (t - 3240), timing: "good" } : { kind: "stance" },
    ball,
    ballTrail: trail,
    bounceMarker: null,
    timingRing: null,
    stumpsBroken: null,
    aerial: null,
    flash: null,
    crowdExcitement: 0.08,
    umpireSignal: null,
    aimMarker: null,
    shake: 0,
    now,
  };
}

/** A cover drive that's chased to the rope and thrown back while the batters run two. */
export function demoPlay(): FieldPlay {
  const fielders = demoFielders();
  const path: FieldPlay["ballPath"] = [];
  const dir = { x: -0.72, y: 0.69 };
  for (let i = 0; i <= 40; i++) {
    const t = i * 0.08;
    const d = 30 * t - 2.4 * t * t; // decelerating along the ground
    path.push({ t, x: dir.x * d, y: 0.6 + dir.y * d, z: i < 4 ? 0.8 - i * 0.2 : 0 });
  }
  const end = path[path.length - 1];
  const cover = fielders.find((f) => f.role === "cover")!;
  return {
    ballPath: path,
    fielders,
    chaser: { id: cover.id, from: { x: cover.x, y: cover.y }, to: { x: end.x, y: end.y }, start: 0.3, arrive: 3.2, dive: true },
    backups: [{ id: fielders.find((f) => f.role === "mid-off")!.id, to: { x: -6, y: 19 } }],
    catchAttempt: null,
    throw: { from: { x: end.x, y: end.y }, to: { x: 0, y: 19.8 }, start: 3.6, end: 4.8, toEnd: "nonstriker" },
    runs: 2,
    boundary: 0,
    runOut: null,
    runTimes: [2.6, 5.2],
    duration: 6,
    overthrow: 0,
  };
}

export function demoAerialScene(now: number, groundId: string, time: TimeOfDay): SceneState {
  const play = demoPlay();
  const t = ((now / 1000) % (play.duration + 1.2));
  const runnerProgress = Math.min(play.runs, t / 2.6);
  return {
    ...demoScene(now, groundId, time),
    camera: "aerial",
    ball: null,
    ballTrail: [],
    aerial: { play, t: Math.min(t, play.duration), runnerProgress },
    crowdExcitement: 0.3,
  };
}
