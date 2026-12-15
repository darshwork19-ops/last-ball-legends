// Cricketer figures for the broadcast camera. Everything is drawn in "local metres"
// (x right, z up) around a foot point on screen, scaled by px-per-metre at that depth.
import type { BatterAnim, ShotId, Timing } from "@/lib/game/types";
import { shade } from "./palette";

export interface Kit {
  primary: string;
  secondary: string;
}

const HELMET = "#14203a";
const PAD = "#f4f4f2";
const BAT_WOOD = "#e8cf98";

interface Ctx {
  ctx: CanvasRenderingContext2D;
  fx: number;
  fy: number;
  s: number;
}

const X = (c: Ctx, x: number) => c.fx + x * c.s;
const Z = (c: Ctx, z: number) => c.fy - z * c.s;

function limb(c: Ctx, ax: number, az: number, bx: number, bz: number, w: number, color: string) {
  const { ctx } = c;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, w * c.s);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(X(c, ax), Z(c, az));
  ctx.lineTo(X(c, bx), Z(c, bz));
  ctx.stroke();
}

function limb3(c: Ctx, a: [number, number], b: [number, number], d: [number, number], w: number, color: string) {
  const { ctx } = c;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, w * c.s);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(X(c, a[0]), Z(c, a[1]));
  ctx.lineTo(X(c, b[0]), Z(c, b[1]));
  ctx.lineTo(X(c, d[0]), Z(c, d[1]));
  ctx.stroke();
}

function circle(c: Ctx, x: number, z: number, r: number, color: string) {
  c.ctx.fillStyle = color;
  c.ctx.beginPath();
  c.ctx.arc(X(c, x), Z(c, z), Math.max(0.8, r * c.s), 0, Math.PI * 2);
  c.ctx.fill();
}

export function shadow(ctx: CanvasRenderingContext2D, fx: number, fy: number, s: number, w: number, alpha: number, dx: number) {
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(fx + dx * s * 0.5, fy, Math.max(1.5, w * s), Math.max(0.8, w * s * 0.28), 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Torso as a tapered quad from hip to shoulder. */
function torso(c: Ctx, hx: number, hz: number, sx: number, sz: number, wHip: number, wSh: number, color: string, trim?: string) {
  const { ctx } = c;
  const dx = sx - hx;
  const dz = sz - hz;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(X(c, hx + nx * wHip), Z(c, hz + nz * wHip));
  ctx.lineTo(X(c, sx + nx * wSh), Z(c, sz + nz * wSh));
  ctx.quadraticCurveTo(X(c, sx), Z(c, sz + 0.06), X(c, sx - nx * wSh), Z(c, sz - nz * wSh));
  ctx.lineTo(X(c, hx - nx * wHip), Z(c, hz - nz * wHip));
  ctx.closePath();
  ctx.fill();
  if (trim) {
    ctx.strokeStyle = trim;
    ctx.lineWidth = Math.max(0.8, 0.035 * c.s);
    ctx.beginPath();
    ctx.moveTo(X(c, hx + nx * wHip * 0.95), Z(c, hz + nz * wHip * 0.95));
    ctx.lineTo(X(c, sx + nx * wSh * 0.95), Z(c, sz + nz * wSh * 0.95));
    ctx.stroke();
  }
}

// ---------- batter ----------

interface Pose {
  hx: number; // hands (local metres)
  hz: number;
  a: number; // bat angle: 0 = pointing down, -PI/2 = pointing left (towards off / screen-left), PI = up
  yaw: number; // bat foreshortening: cos(yaw) scales its horizontal reach
  crouch: number;
  lean: number; // + leans back (screen right), - forward (screen left)
  step: number; // front foot offset (screen x)
  free: number; // top hand released (0-1), for one-handed follow-throughs/celebrations
}

const STANCE: Pose = { hx: -0.2, hz: 0.86, a: -0.32, yaw: 0, crouch: 0.07, lean: -0.06, step: 0, free: 0 };
const BACKLIFT: Pose = { hx: 0.06, hz: 1.22, a: 2.5, yaw: 0, crouch: 0.08, lean: 0, step: -0.05, free: 0 };

type Keys = { back: Partial<Pose>; contact: Pose; follow: Pose };

const SHOT_KEYS: Record<ShotId, Keys> = {
  defend: {
    back: { hx: -0.05, hz: 1.0, a: 1.4 },
    contact: { hx: -0.34, hz: 0.92, a: -0.12, yaw: 0, crouch: 0.14, lean: -0.24, step: -0.3, free: 0 },
    follow: { hx: -0.35, hz: 0.9, a: -0.1, yaw: 0, crouch: 0.14, lean: -0.25, step: -0.3, free: 0 },
  },
  straight: {
    back: {},
    contact: { hx: -0.3, hz: 0.78, a: 0, yaw: 0, crouch: 0.14, lean: -0.2, step: -0.34, free: 0 },
    follow: { hx: -0.12, hz: 1.62, a: -3.75, yaw: 0, crouch: 0.1, lean: -0.15, step: -0.34, free: 0 },
  },
  cover: {
    back: {},
    contact: { hx: -0.36, hz: 0.76, a: -0.3, yaw: 0, crouch: 0.15, lean: -0.24, step: -0.42, free: 0 },
    follow: { hx: -0.22, hz: 1.52, a: -3.55, yaw: 0.35, crouch: 0.12, lean: -0.2, step: -0.42, free: 0 },
  },
  flick: {
    back: { a: 2.1 },
    contact: { hx: -0.22, hz: 0.78, a: 0.05, yaw: 0, crouch: 0.12, lean: -0.12, step: -0.24, free: 0 },
    follow: { hx: 0.08, hz: 0.98, a: -0.7, yaw: 2.6, crouch: 0.1, lean: -0.05, step: -0.24, free: 0.3 },
  },
  pull: {
    back: { hz: 1.35, a: 2.8 },
    contact: { hx: -0.18, hz: 1.08, a: -1.55, yaw: 0, crouch: 0.05, lean: 0.05, step: 0.12, free: 0 },
    follow: { hx: 0.2, hz: 1.2, a: -1.5, yaw: Math.PI, crouch: 0.05, lean: 0.12, step: 0.12, free: 0.4 },
  },
  hook: {
    back: { hz: 1.45, a: 3.0 },
    contact: { hx: -0.14, hz: 1.42, a: -1.75, yaw: 0, crouch: 0.03, lean: 0.12, step: 0.14, free: 0 },
    follow: { hx: 0.24, hz: 1.5, a: -2.4, yaw: Math.PI, crouch: 0.03, lean: 0.2, step: 0.14, free: 0.5 },
  },
  sweep: {
    back: { a: 2.2 },
    contact: { hx: -0.36, hz: 0.42, a: -1.35, yaw: 0, crouch: 0.46, lean: -0.35, step: -0.45, free: 0 },
    follow: { hx: 0.04, hz: 0.55, a: -1.5, yaw: 2.8, crouch: 0.46, lean: -0.3, step: -0.45, free: 0.2 },
  },
  lofted: {
    back: { hz: 1.32, a: 2.9 },
    contact: { hx: -0.28, hz: 0.84, a: -0.2, yaw: 0, crouch: 0.12, lean: -0.08, step: -0.42, free: 0 },
    follow: { hx: 0.0, hz: 1.78, a: -4.25, yaw: 0, crouch: 0.06, lean: 0.06, step: -0.42, free: 0.35 },
  },
  cut: {
    back: { hz: 1.4, a: 2.9 },
    contact: { hx: -0.48, hz: 1.0, a: -1.2, yaw: 0, crouch: 0.06, lean: -0.05, step: 0.1, free: 0 },
    follow: { hx: -0.4, hz: 0.9, a: -1.9, yaw: -0.6, crouch: 0.06, lean: -0.1, step: 0.1, free: 0.2 },
  },
  reverse: {
    back: { a: 2.0 },
    contact: { hx: -0.4, hz: 0.42, a: -1.6, yaw: Math.PI, crouch: 0.46, lean: -0.35, step: -0.45, free: 0 },
    follow: { hx: -0.5, hz: 0.6, a: -1.3, yaw: Math.PI * 1.15, crouch: 0.46, lean: -0.3, step: -0.45, free: 0.2 },
  },
};

const OUT_POSE: Pose = { hx: 0.12, hz: 0.82, a: 0.5, yaw: 0, crouch: 0.02, lean: -0.15, step: 0, free: 1 };
const CELEBRATE: Pose = { hx: 0.12, hz: 1.98, a: -3.05, yaw: 0, crouch: 0, lean: 0.05, step: 0, free: 1 };

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function blend(a: Pose, b: Pose, t: number): Pose {
  const e = ease(Math.max(0, Math.min(1, t)));
  const r = {} as Pose;
  (Object.keys(a) as (keyof Pose)[]).forEach((k) => (r[k] = a[k] + (b[k] - a[k]) * e));
  return r;
}

export function batterPose(anim: BatterAnim, now: number): Pose {
  if (anim.kind === "stance") {
    // small trigger movement / breathing
    const w = Math.sin(now / 520) * 0.012;
    return { ...STANCE, hz: STANCE.hz + w, a: STANCE.a + w * 2 };
  }
  if (anim.kind === "out") return blend(STANCE, OUT_POSE, (now - anim.start) / 600);
  if (anim.kind === "celebrate") {
    const p = blend(STANCE, CELEBRATE, (now - anim.start) / 400);
    p.a += Math.sin((now - anim.start) / 140) * 0.12;
    return p;
  }
  const k = SHOT_KEYS[anim.shot];
  const back = { ...BACKLIFT, ...k.back } as Pose;
  const t = now - anim.start;
  const mistimed = anim.timing === "miss" ? 1 : 0;
  if (t < 45) return blend(STANCE, back, t / 45);
  if (t < 115) return blend(back, k.contact, (t - 45) / 70);
  const follow = mistimed ? { ...k.follow, a: k.follow.a * 0.7 } : k.follow;
  if (t < 340) return blend(k.contact, follow, (t - 115) / 225);
  // hold, then settle back towards a relaxed version of the follow-through
  if (t < 1300) return follow;
  return blend(follow, STANCE, (t - 1300) / 500);
}

export function drawBatter(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  s: number,
  kit: Kit,
  anim: BatterAnim,
  now: number,
  skin: string,
  bat: { sticker: string; grip: string } = { sticker: "#c0392b", grip: "#222" },
) {
  const c: Ctx = { ctx, fx, fy, s };
  const p = batterPose(anim, now);
  const trousers = shade(kit.primary, 0.82);
  const shirt = kit.primary;

  // Feet and knees
  const backFoot: [number, number] = p.crouch > 0.3 ? [0.42, 0.04] : [0.13, 0];
  const frontFoot: [number, number] = [-0.08 + p.step, 0];
  const hip: [number, number] = [0.04 + p.step * 0.38, 0.93 - p.crouch];
  const backKnee: [number, number] = p.crouch > 0.3 ? [0.22, 0.12] : [(hip[0] + backFoot[0]) / 2 - 0.05 - p.crouch * 0.3, (hip[1] + backFoot[1]) / 2];
  const frontKnee: [number, number] = [(hip[0] + frontFoot[0]) / 2 - 0.1 - p.crouch * 0.5, (hip[1] + frontFoot[1]) / 2 + p.crouch * 0.15];

  // Shoulders, head
  const tl = 0.56;
  const sh: [number, number] = [hip[0] + Math.sin(p.lean) * tl, hip[1] + Math.cos(p.lean) * tl];
  const head: [number, number] = [sh[0] - 0.02 + Math.sin(p.lean) * 0.16, sh[1] + 0.2];

  // Back leg
  limb3(c, hip, backKnee, backFoot, 0.16, shade(trousers, 0.85));
  limb(c, backKnee[0], backKnee[1] + 0.06, backFoot[0], backFoot[1] + 0.05, 0.15, shade(PAD, 0.88));
  limb(c, backFoot[0] - 0.02, 0.02, backFoot[0] + 0.1, 0.02, 0.08, "#e9e9e9");

  // Back arm (to the bat handle)
  const hands: [number, number] = [p.hx, p.hz];
  const backSh: [number, number] = [sh[0] + 0.07, sh[1] - 0.02];
  const backElbow: [number, number] = [(backSh[0] + hands[0]) / 2 + 0.1, (backSh[1] + hands[1]) / 2 - 0.05];
  limb3(c, backSh, backElbow, hands, 0.085, shade(shirt, 0.82));

  // Torso
  torso(c, hip[0], hip[1], sh[0], sh[1], 0.14, 0.15, shirt, kit.secondary);
  torso(c, hip[0] + 0.05, hip[1], sh[0] + 0.06, sh[1], 0.07, 0.08, shade(shirt, 0.8));

  // Front leg
  limb3(c, hip, frontKnee, frontFoot, 0.17, trousers);
  limb(c, frontKnee[0], frontKnee[1] + 0.07, frontFoot[0], frontFoot[1] + 0.06, 0.155, PAD);
  // pad straps
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.lineWidth = Math.max(0.6, 0.012 * s);
  for (const t of [0.3, 0.6]) {
    const x = frontKnee[0] + (frontFoot[0] - frontKnee[0]) * t;
    const z = frontKnee[1] + (frontFoot[1] - frontKnee[1]) * t + 0.06;
    ctx.beginPath();
    ctx.moveTo(X(c, x - 0.07), Z(c, z));
    ctx.lineTo(X(c, x + 0.07), Z(c, z));
    ctx.stroke();
  }
  limb(c, frontFoot[0] - 0.12, 0.02, frontFoot[0] + 0.03, 0.02, 0.08, "#ffffff");

  // Bat
  const dirX = Math.sin(p.a) * Math.cos(p.yaw);
  const dirZ = -Math.cos(p.a);
  const handleTop: [number, number] = [hands[0] - dirX * 0.1, hands[1] - dirZ * 0.1];
  const shoulderB: [number, number] = [hands[0] + dirX * 0.2, hands[1] + dirZ * 0.2];
  const toe: [number, number] = [hands[0] + dirX * 0.84, hands[1] + dirZ * 0.84];
  limb(c, handleTop[0], handleTop[1], shoulderB[0], shoulderB[1], 0.04, bat.grip);
  limb(c, shoulderB[0], shoulderB[1], toe[0], toe[1], 0.1, BAT_WOOD);
  limb(c, shoulderB[0], shoulderB[1], shoulderB[0] + dirX * 0.16, shoulderB[1] + dirZ * 0.16, 0.1, bat.sticker);
  limb(c, toe[0] - dirX * 0.04, toe[1] - dirZ * 0.04, toe[0], toe[1], 0.1, shade(BAT_WOOD, 0.8));

  // Front arm and gloves
  const frontSh: [number, number] = [sh[0] - 0.06, sh[1] - 0.03];
  const freeHand: [number, number] =
    p.free > 0.5 ? [sh[0] - 0.25 + p.free * 0.1, sh[1] + 0.25 * p.free] : [hands[0] - dirX * 0.05, hands[1] - dirZ * 0.05];
  const frontElbow: [number, number] = [(frontSh[0] + freeHand[0]) / 2 - 0.08, (frontSh[1] + freeHand[1]) / 2 - 0.06];
  limb3(c, frontSh, frontElbow, freeHand, 0.115, shade(shirt, 0.55));
  limb3(c, frontSh, frontElbow, freeHand, 0.085, shade(shirt, 1.12));
  circle(c, freeHand[0], freeHand[1], 0.055, "#f7f7f7");
  circle(c, hands[0], hands[1], 0.058, "#f7f7f7");
  circle(c, hands[0], hands[1], 0.025, kit.secondary);

  // Head: helmet facing the bowler (camera), with grille
  circle(c, head[0], head[1] - 0.06, 0.085, skin); // chin
  circle(c, head[0], head[1], 0.13, HELMET);
  ctx.fillStyle = shade(HELMET, 1.4);
  ctx.beginPath();
  ctx.ellipse(X(c, head[0] - 0.02), Z(c, head[1] + 0.05), 0.09 * s, 0.05 * s, 0, Math.PI, 0);
  ctx.fill();
  // peak
  limb(c, head[0] - 0.15, head[1] + 0.01, head[0] + 0.1, head[1] + 0.01, 0.035, shade(HELMET, 0.7));
  // grille
  ctx.strokeStyle = "#b9c0c9";
  ctx.lineWidth = Math.max(0.6, 0.014 * s);
  for (let i = 0; i < 3; i++) {
    const z = head[1] - 0.03 - i * 0.035;
    ctx.beginPath();
    ctx.moveTo(X(c, head[0] - 0.1), Z(c, z));
    ctx.lineTo(X(c, head[0] + 0.08), Z(c, z));
    ctx.stroke();
  }
  // helmet badge in the team colour
  circle(c, head[0] + 0.02, head[1] + 0.07, 0.025, kit.secondary);
}

// ---------- fielders, keeper, bowler, umpire ----------

function frontBody(
  c: Ctx,
  kit: Kit,
  skin: string,
  o: { crouch: number; armL: [number, number]; armR: [number, number]; legSpread: number; cap: boolean; back?: boolean; kneeL?: number; kneeR?: number; bob?: number; number?: string },
) {
  const bob = o.bob ?? 0;
  const hipZ = 0.92 - o.crouch + bob;
  const shZ = hipZ + 0.55 - o.crouch * 0.15;
  const trousers = shade(kit.primary, 0.82);
  const spread = o.legSpread;
  // legs with knees pushed out when crouching
  const kneeOut = o.crouch * 0.45;
  limb3(c, [-0.08, hipZ], [-0.1 - spread / 2 - kneeOut, hipZ / 2 + (o.kneeL ?? 0)], [-0.07 - spread, 0], 0.15, trousers);
  limb3(c, [0.08, hipZ], [0.1 + spread / 2 + kneeOut, hipZ / 2 + (o.kneeR ?? 0)], [0.07 + spread, 0], 0.15, trousers);
  limb(c, -0.12 - spread, 0.02, -0.02 - spread, 0.02, 0.07, "#f1f1f1");
  limb(c, 0.02 + spread, 0.02, 0.12 + spread, 0.02, 0.07, "#f1f1f1");
  // torso
  torso(c, 0, hipZ, 0, shZ, 0.16, 0.2, kit.primary);
  if (!o.back) {
    // collar / chest band
    limb(c, -0.12, shZ - 0.06, 0.12, shZ - 0.06, 0.035, kit.secondary);
  } else if (o.number) {
    // number on the back
    c.ctx.fillStyle = kit.secondary;
    c.ctx.font = `700 ${Math.max(5, 0.2 * c.s)}px sans-serif`;
    c.ctx.textAlign = "center";
    c.ctx.textBaseline = "middle";
    if (c.s > 30) c.ctx.fillText(o.number, X(c, 0), Z(c, shZ - 0.22));
  }
  // arms
  limb3(c, [-0.17, shZ - 0.03], [(-0.17 + o.armL[0]) / 2 - 0.04, (shZ + o.armL[1]) / 2], o.armL, 0.085, kit.primary);
  limb3(c, [0.17, shZ - 0.03], [(0.17 + o.armR[0]) / 2 + 0.04, (shZ + o.armR[1]) / 2], o.armR, 0.085, kit.primary);
  circle(c, o.armL[0], o.armL[1], 0.045, skin);
  circle(c, o.armR[0], o.armR[1], 0.045, skin);
  // head
  const hz = shZ + 0.17;
  circle(c, 0, hz, 0.11, skin);
  if (o.cap) {
    c.ctx.fillStyle = kit.primary;
    c.ctx.beginPath();
    c.ctx.arc(X(c, 0), Z(c, hz + 0.02), 0.115 * c.s, Math.PI, 0);
    c.ctx.fill();
    if (!o.back) limb(c, -0.13, hz + 0.02, 0.13, hz + 0.02, 0.03, shade(kit.primary, 0.7));
  }
  return { shZ, hipZ };
}

export function drawFielder(ctx: CanvasRenderingContext2D, fx: number, fy: number, s: number, kit: Kit, crouch: number, skin: string, now: number) {
  const c: Ctx = { ctx, fx, fy, s };
  const cr = crouch * 0.28;
  const hipZ = 0.92 - cr;
  const sway = Math.sin(now / 700 + fx) * 0.01;
  const hand: [number, number] = crouch > 0.5 ? [0.16, hipZ * 0.55] : [0.24, hipZ - 0.05];
  frontBody(c, kit, skin, {
    crouch: cr,
    armL: [-hand[0], hand[1] + sway],
    armR: [hand[0], hand[1] - sway],
    legSpread: 0.12 + crouch * 0.12,
    cap: true,
  });
}

export function drawKeeper(ctx: CanvasRenderingContext2D, fx: number, fy: number, s: number, kit: Kit, crouch: number, skin: string) {
  const c: Ctx = { ctx, fx, fy, s };
  const cr = 0.2 + crouch * 0.35;
  const { hipZ } = frontBody(c, kit, skin, {
    crouch: cr,
    armL: [-0.12, 0.42 - cr * 0.2],
    armR: [0.12, 0.42 - cr * 0.2],
    legSpread: 0.2,
    cap: true,
  });
  // pads and gloves
  limb(c, -0.27, hipZ * 0.45, -0.27, 0.04, 0.13, PAD);
  limb(c, 0.27, hipZ * 0.45, 0.27, 0.04, 0.13, PAD);
  circle(c, -0.12, 0.42 - cr * 0.2, 0.085, "#f2f2f2");
  circle(c, 0.12, 0.42 - cr * 0.2, 0.085, "#f2f2f2");
  circle(c, -0.12, 0.42 - cr * 0.2, 0.035, kit.secondary);
  circle(c, 0.12, 0.42 - cr * 0.2, 0.035, kit.secondary);
}

/** Bowler seen from behind. runPhase: radians of the running cycle; arm: bowling-arm angle (0 down, PI up). */
export function drawBowler(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  s: number,
  kit: Kit,
  skin: string,
  o: { runPhase: number; running: boolean; leap: number; arm: number; otherArm: number },
) {
  const c: Ctx = { ctx, fx, fy, s };
  const lift = o.running ? Math.max(0, Math.sin(o.runPhase)) * 0.28 : 0;
  const liftR = o.running ? Math.max(0, -Math.sin(o.runPhase)) * 0.28 : 0;
  const bob = o.leap + (o.running ? Math.abs(Math.sin(o.runPhase)) * 0.05 : 0);
  const shZ = 0.92 + bob + 0.55;
  const armVec = (ang: number, len: number, ox: number): [number, number] => [ox + Math.sin(ang) * len, shZ - 0.03 - Math.cos(ang) * len];
  frontBody(c, kit, skin, {
    crouch: 0,
    armL: armVec(o.otherArm, 0.58, -0.17),
    armR: armVec(o.arm, 0.62, 0.17),
    legSpread: 0.05,
    cap: false,
    back: true,
    number: "7",
    kneeL: lift,
    kneeR: liftR,
    bob,
  });
  // ball in the bowling hand before release
  if (o.arm < Math.PI * 0.98) {
    const h = armVec(o.arm, 0.66, 0.17);
    circle(c, h[0], h[1], 0.04, "#f8f8f8");
  }
}

export function drawUmpire(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  s: number,
  signal: null | { kind: "out" | "four" | "six" | "wide" | "noball"; start: number },
  now: number,
  facingCamera: boolean,
) {
  const c: Ctx = { ctx, fx, fy, s };
  const kit = { primary: "#dde6ee", secondary: "#1d2433" };
  let armL: [number, number] = [-0.22, 0.95];
  let armR: [number, number] = [0.22, 0.95];
  if (signal && now - signal.start < 2600) {
    const t = (now - signal.start) / 1000;
    const shZ = 1.47;
    if (signal.kind === "out") armR = [0.1, shZ + 0.62];
    if (signal.kind === "six") {
      armL = [-0.16, shZ + 0.6];
      armR = [0.16, shZ + 0.6];
    }
    if (signal.kind === "wide") {
      armL = [-0.75, shZ - 0.02];
      armR = [0.75, shZ - 0.02];
    }
    if (signal.kind === "noball") armR = [0.75, shZ];
    if (signal.kind === "four") {
      const w = Math.sin(t * 9) * 0.35;
      armR = [0.5 + w, shZ - 0.05];
    }
  }
  // dark trousers
  const c2: Ctx = c;
  limb(c2, -0.08, 0.92, -0.12, 0, 0.16, "#1d2433");
  limb(c2, 0.08, 0.92, 0.12, 0, 0.16, "#1d2433");
  const { shZ } = frontBody(c, kit, "#c68a5a", { crouch: 0, armL, armR, legSpread: 0.04, cap: false, back: !facingCamera });
  // wide-brim hat
  const hz = shZ + 0.2;
  ctx.fillStyle = "#f4f4ef";
  ctx.beginPath();
  ctx.ellipse(X(c, 0), Z(c, hz), 0.22 * s, 0.05 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(X(c, 0), Z(c, hz), 0.11 * s, Math.PI, 0);
  ctx.fill();
  // overwrite trousers colour: draw the trouser legs on top of the generic legs
  limb(c2, -0.08, 0.9, -0.12, 0.02, 0.15, "#1d2433");
  limb(c2, 0.08, 0.9, 0.12, 0.02, 0.15, "#1d2433");
}

export type { Pose, Timing };
