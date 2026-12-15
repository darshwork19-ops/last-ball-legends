// Per-frame drawing for the broadcast camera (on top of the cached static layer).
import { PITCH_LENGTH, type Fielder, type SceneState, type Vec3 } from "@/lib/game/types";
import { project, type BroadcastCam } from "./camera";
import type { BroadcastLayer } from "./broadcastStatic";
import { drawFlash, drawSparks, FLASH_MS } from "./effects";
import { drawBatter, drawBowler, drawFielder, drawKeeper, drawUmpire, shadow } from "./figures";
import { PALETTES, SKIN, rgba } from "./palette";

const STRIKER = { x: 0.24, y: 0.55 };
const NON_STRIKER = { x: 0.95, y: 19.0 };
const UMPIRE_BOWLER_END = { x: -1.45, y: 22.6 };
const UMPIRE_SQUARE_LEG = { x: 24, y: 1.2 };

const skinFor = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return SKIN[h % SKIN.length];
};

type Drawable = { depth: number; draw: () => void };

export function drawBroadcast(ctx: CanvasRenderingContext2D, layer: BroadcastLayer, scene: SceneState, W: number, H: number, font: string) {
  const cam = layer.cam;
  const now = scene.now;
  const pal = PALETTES[scene.time];

  ctx.save();
  if (scene.shake > 0.01) {
    const a = scene.shake * Math.min(W, H) * 0.012;
    ctx.translate((Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
  }
  ctx.drawImage(layer.canvas, 0, 0, W, H);

  drawCrowdMotion(ctx, layer, scene, now);
  drawBoardsFlash(ctx, layer, scene, now, font);

  // ---------- ground-level marks ----------
  if (scene.bounceMarker) groundRing(ctx, cam, scene.bounceMarker.x, scene.bounceMarker.y, 0.2, "rgba(255,140,40,0.9)", 0.04, now, true);
  if (scene.aimMarker) aimCross(ctx, cam, scene.aimMarker.x, scene.aimMarker.y, now);

  // ---------- people, stumps and ball, sorted far -> near ----------
  const items: Drawable[] = [];
  const add = (p: Vec3, draw: (pp: NonNullable<ReturnType<typeof project>>) => void) => {
    const pp = project(cam, p);
    if (pp) items.push({ depth: pp.depth, draw: () => draw(pp) });
  };
  const crouchNow = scene.bowler.runUp > 0.72 && scene.bowler.followThrough < 0.6 ? 1 : 0;
  const fk = scene.fieldingKit;
  const bk = scene.battingKit;

  let bowlerSpot: { x: number; y: number } = { x: -1.6, y: 14.5 };
  for (const f of scene.fielders) {
    if (f.role === "bowler") {
      bowlerSpot = { x: f.x, y: f.y };
      continue;
    }
    add({ x: f.x, y: f.y, z: 0 }, (pp) => {
      shadow(ctx, pp.x, pp.y, pp.scale, 0.32, pal.shadowAlpha, pal.shadowDx);
      if (f.role === "keeper") drawKeeper(ctx, pp.x, pp.y, pp.scale, fk, crouchNow, skinFor(f.id));
      else drawFielder(ctx, pp.x, pp.y, pp.scale, fk, crouchNow, skinFor(f.id), now);
    });
  }

  // Stumps at both ends
  add({ x: 0, y: 0, z: 0 }, () => drawStumps(ctx, cam, 0, scene.stumpsBroken?.end === "striker" ? scene.stumpsBroken.start : null, now));
  add({ x: 0, y: PITCH_LENGTH, z: 0 }, () => drawStumps(ctx, cam, PITCH_LENGTH, scene.stumpsBroken?.end === "nonstriker" ? scene.stumpsBroken.start : null, now));

  // Striker
  add({ x: STRIKER.x, y: STRIKER.y, z: 0 }, (pp) => {
    shadow(ctx, pp.x, pp.y, pp.scale, 0.36, pal.shadowAlpha, pal.shadowDx);
    drawBatter(ctx, pp.x, pp.y, pp.scale, bk, scene.batter, now, "#c68a5a");
  });
  // Non-striker, backing up as the bowler delivers
  const backUp = Math.max(0, Math.min(1, (scene.bowler.runUp - 0.7) / 0.3)) * 0.9 - scene.bowler.followThrough * 0.5;
  add({ x: NON_STRIKER.x, y: NON_STRIKER.y - Math.max(0, backUp), z: 0 }, (pp) => {
    shadow(ctx, pp.x, pp.y, pp.scale, 0.34, pal.shadowAlpha, pal.shadowDx);
    drawNonStriker(ctx, pp.x, pp.y, pp.scale, bk, now);
  });
  // Umpires
  add({ ...UMPIRE_BOWLER_END, z: 0 }, (pp) => {
    shadow(ctx, pp.x, pp.y, pp.scale, 0.34, pal.shadowAlpha, pal.shadowDx);
    drawUmpire(ctx, pp.x, pp.y, pp.scale, scene.umpireSignal, now, false);
  });
  add({ ...UMPIRE_SQUARE_LEG, z: 0 }, (pp) => {
    shadow(ctx, pp.x, pp.y, pp.scale, 0.3, pal.shadowAlpha, pal.shadowDx);
    drawUmpire(ctx, pp.x, pp.y, pp.scale, null, now, true);
  });

  // Bowler
  const b = bowlerState(scene, bowlerSpot);
  add({ x: b.x, y: b.y, z: 0 }, (pp) => {
    shadow(ctx, pp.x, pp.y, pp.scale, 0.34, pal.shadowAlpha, pal.shadowDx);
    drawBowler(ctx, pp.x, pp.y, pp.scale, fk, "#b97d53", b.pose);
  });

  // Timing ring (just in front of the batter)
  if (scene.timingRing) {
    const r = scene.timingRing;
    const pp = project(cam, { x: r.x, y: r.y, z: r.z });
    if (pp) items.push({ depth: pp.depth - 0.4, draw: () => drawTimingRing(ctx, pp.x, pp.y, pp.scale, r.t, r.style) });
  }

  // Ball and trail
  if (scene.ball && scene.ball.visible) {
    const bp = scene.ball;
    const sh = project(cam, { x: bp.x, y: bp.y, z: 0 });
    if (sh) {
      ctx.fillStyle = `rgba(0,0,0,${0.35 * Math.max(0.2, 1 - bp.z / 6)})`;
      ctx.beginPath();
      ctx.ellipse(sh.x + pal.shadowDx * bp.z * sh.scale * 0.3, sh.y, Math.max(1.5, 0.07 * sh.scale), Math.max(0.8, 0.025 * sh.scale), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    add({ x: bp.x, y: bp.y, z: bp.z }, (pp) => {
      drawTrail(ctx, cam, scene.ballTrail);
      const r = Math.max(2.3, 0.075 * pp.scale);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, r + 1, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createRadialGradient(pp.x - r * 0.35, pp.y - r * 0.35, r * 0.1, pp.x, pp.y, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(1, "#d9dbe0");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, r, 0, Math.PI * 2);
      ctx.fill();
      if (r > 3.5) {
        ctx.strokeStyle = "rgba(170,40,40,0.7)";
        ctx.lineWidth = Math.max(0.6, r * 0.18);
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, r * 0.75, now / 60, now / 60 + 2.2);
        ctx.stroke();
      }
    });
  }

  items.sort((a, b2) => b2.depth - a.depth);
  for (const it of items) it.draw();

  // Floodlight shimmer at night
  if (pal.floodlights && scene.time === "night") {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const l of layer.lamps) {
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r * 1.6);
      g.addColorStop(0, `rgba(255,250,230,${0.18 + Math.sin(now / 900 + l.x) * 0.03})`);
      g.addColorStop(1, "rgba(255,250,230,0)");
      ctx.fillStyle = g;
      ctx.fillRect(l.x - l.r * 1.6, l.y - l.r * 1.6, l.r * 3.2, l.r * 3.2);
    }
    ctx.restore();
  }

  ctx.restore();

  drawSparks(ctx, W, H, scene.flash && (scene.time === "night" || scene.time === "dusk") && /SIX/.test(scene.flash.text) ? scene.flash : null, now);
  drawFlash(ctx, W, H, scene.flash, now, font);
}

// ---------- pieces ----------

function bowlerState(scene: SceneState, spot: { x: number; y: number }) {
  const spin = scene.bowler.style === "offspin" || scene.bowler.style === "legspin";
  const startY = spin ? 25.8 : 31.5;
  const releaseY = 19.35;
  const laneX = -0.48;
  const ru = Math.max(0, Math.min(1, scene.bowler.runUp));
  const ft = Math.max(0, Math.min(1, scene.bowler.followThrough));
  const strides = spin ? 5 : 11;
  let x = laneX;
  let y = startY + (releaseY - startY) * ru;
  let runPhase = ru * strides * Math.PI;
  let running = ru > 0.001 && ru < 0.8;
  let leap = 0;
  let arm = running ? 0.5 * Math.sin(runPhase) : 0.15;
  let otherArm = running ? -0.5 * Math.sin(runPhase) : -0.15;
  if (ru >= 0.8 && ft === 0) {
    const k = (ru - 0.8) / 0.2; // gather and delivery stride
    leap = Math.sin(Math.min(1, k / 0.6) * Math.PI) * 0.26;
    arm = 0.3 + k * (Math.PI - 0.3);
    otherArm = k < 0.7 ? -(0.4 + k * 3.2) : -(2.64 - (k - 0.7) * 6);
    running = false;
  }
  if (ft > 0) {
    const e = 1 - Math.pow(1 - ft, 2);
    x = laneX + (spot.x - laneX) * e;
    y = releaseY - 0.2 + (spot.y - releaseY + 0.2) * e;
    arm = ft < 0.25 ? Math.PI + (ft / 0.25) * (Math.PI - 0.5) : -0.2 + Math.sin(ft * 20) * 0.2;
    otherArm = -0.3;
    running = ft < 0.85;
    runPhase = ft * 8 * Math.PI;
  }
  return { x, y, pose: { runPhase, running, leap, arm, otherArm } };
}

function drawNonStriker(ctx: CanvasRenderingContext2D, fx: number, fy: number, s: number, kit: { primary: string; secondary: string }, now: number) {
  // a batter seen from the front, bat grounded, holding it in front
  drawFielder(ctx, fx, fy, s, kit, 0, "#d9a37a", now);
  const X = (x: number) => fx + x * s;
  const Z = (z: number) => fy - z * s;
  ctx.strokeStyle = "#f4f4f2";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1, 0.14 * s);
  for (const lx of [-0.14, 0.14]) {
    ctx.beginPath();
    ctx.moveTo(X(lx), Z(0.48));
    ctx.lineTo(X(lx), Z(0.06));
    ctx.stroke();
  }
  ctx.strokeStyle = "#e8cf98";
  ctx.lineWidth = Math.max(1, 0.1 * s);
  ctx.beginPath();
  ctx.moveTo(X(0.32), Z(0.85));
  ctx.lineTo(X(0.42), Z(0.05));
  ctx.stroke();
  // helmet
  ctx.fillStyle = "#14203a";
  ctx.beginPath();
  ctx.arc(X(0), Z(1.66), Math.max(1, 0.13 * s), Math.PI, 0);
  ctx.fill();
}

function drawStumps(ctx: CanvasRenderingContext2D, cam: BroadcastCam, y: number, brokenAt: number | null, now: number) {
  const t = brokenAt == null ? 0 : Math.max(0, (now - brokenAt) / 1000);
  const xs = [-0.11, 0, 0.11];
  const base = project(cam, { x: 0, y, z: 0 });
  if (!base) return;
  const w = Math.max(1.2, 0.038 * base.scale);
  ctx.lineCap = "round";
  xs.forEach((sx, i) => {
    const lean = t > 0 ? Math.min(1.2, t * 4) * (i - 1 || 0.6) * 0.55 : 0;
    const bottom = project(cam, { x: sx, y, z: 0 });
    const top = project(cam, { x: sx + Math.sin(lean) * 0.71, y: y - (t > 0 ? Math.min(0.35, t) : 0), z: 0.71 * Math.cos(lean) });
    if (!bottom || !top) return;
    ctx.strokeStyle = "#f1e6cc";
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(bottom.x, bottom.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = w * 0.35;
    ctx.beginPath();
    ctx.moveTo(bottom.x + w * 0.25, bottom.y);
    ctx.lineTo(top.x + w * 0.25, top.y);
    ctx.stroke();
  });
  // bails
  for (const [bx0, bx1, dir] of [[-0.11, 0, -1], [0, 0.11, 1]] as [number, number, number][]) {
    const fly = t > 0 ? Math.min(t, 1.2) : 0;
    const dx = dir * fly * 1.4;
    const dz = fly > 0 ? 2.6 * fly - 4.9 * fly * fly : 0;
    const z = Math.max(0.02, 0.72 + dz);
    const a = project(cam, { x: bx0 + dx, y: y - fly * 0.8, z });
    const b = project(cam, { x: bx1 + dx + (fly > 0 ? Math.sin(t * 14) * 0.04 : 0), y: y - fly * 0.8, z: z + (fly > 0 ? Math.cos(t * 14) * 0.04 : 0) });
    if (!a || !b) continue;
    ctx.strokeStyle = "#f6e9c8";
    ctx.lineWidth = Math.max(1, w * 0.7);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function groundRing(ctx: CanvasRenderingContext2D, cam: BroadcastCam, x: number, y: number, r: number, color: string, w: number, now: number, pulse: boolean) {
  const c = project(cam, { x, y, z: 0.01 });
  if (!c) return;
  const k = pulse ? 1 + Math.sin(now / 110) * 0.12 : 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, w * c.scale);
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, r * c.scale * k, r * c.scale * k * 0.32, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = rgba("#ff8c28", 0.25);
  ctx.fill();
}

function aimCross(ctx: CanvasRenderingContext2D, cam: BroadcastCam, x: number, y: number, now: number) {
  const c = project(cam, { x, y, z: 0.01 });
  if (!c) return;
  const r = 0.32 * c.scale * (1 + Math.sin(now / 160) * 0.08);
  ctx.strokeStyle = "#f5c542";
  ctx.lineWidth = Math.max(1.5, 0.045 * c.scale);
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, r, r * 0.32, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(c.x - r * 1.4, c.y);
  ctx.lineTo(c.x - r * 0.5, c.y);
  ctx.moveTo(c.x + r * 0.5, c.y);
  ctx.lineTo(c.x + r * 1.4, c.y);
  ctx.moveTo(c.x, c.y - r * 0.5);
  ctx.lineTo(c.x, c.y - r * 0.18);
  ctx.moveTo(c.x, c.y + r * 0.18);
  ctx.lineTo(c.x, c.y + r * 0.5);
  ctx.stroke();
}

function drawTimingRing(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, t: number, style: "full" | "minimal") {
  const r0 = Math.max(9, 0.16 * scale);
  if (style === "minimal") {
    ctx.strokeStyle = "rgba(245,197,66,0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r0 * 1.15, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  if (t > 0.6) return;
  const near = Math.abs(t) < 0.15;
  const r = r0 * (1 + 2.6 * Math.max(0, -t));
  const alpha = t > 0 ? Math.max(0, 1 - t / 0.6) : Math.min(1, 0.35 + (1 + t) * 0.65);
  // target ring (static)
  ctx.strokeStyle = `rgba(255,255,255,${0.35 * alpha})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r0, 0, Math.PI * 2);
  ctx.stroke();
  // closing ring
  ctx.strokeStyle = near ? `rgba(245,197,66,${alpha})` : `rgba(255,255,255,${0.85 * alpha})`;
  ctx.lineWidth = near ? 3.5 : 2.2;
  if (near) {
    ctx.shadowColor = "#f5c542";
    ctx.shadowBlur = 12;
  }
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function drawTrail(ctx: CanvasRenderingContext2D, cam: BroadcastCam, trail: Vec3[]) {
  if (trail.length < 2) return;
  const pts = trail.map((p) => project(cam, p)).filter(Boolean) as NonNullable<ReturnType<typeof project>>[];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const k = i / pts.length;
    ctx.strokeStyle = `rgba(255,255,255,${0.35 * k})`;
    ctx.lineWidth = Math.max(1, 0.06 * b.scale * k);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function drawCrowdMotion(ctx: CanvasRenderingContext2D, layer: BroadcastLayer, scene: SceneState, now: number) {
  const ex = scene.crowdExcitement;
  if (ex < 0.05) return;
  for (let i = 0; i < layer.crowd.length; i++) {
    const d = layer.crowd[i];
    const jump = Math.max(0, Math.sin(now / 95 + i * 1.7)) * ex * Math.max(1.5, d.s * 1.4);
    if (jump < 0.4) continue;
    ctx.fillStyle = d.c;
    ctx.fillRect(d.x - d.s / 2, d.y - d.s - jump, d.s, d.s * 1.25);
    // raised arms
    if (ex > 0.5 && i % 3 === 0) {
      ctx.fillRect(d.x - d.s * 0.6, d.y - d.s * 1.9 - jump, d.s * 0.25, d.s * 0.7);
      ctx.fillRect(d.x + d.s * 0.35, d.y - d.s * 1.9 - jump, d.s * 0.25, d.s * 0.7);
    }
  }
  // camera flashes in the stands at night / dusk
  if (scene.time !== "day" && ex > 0.6) {
    for (let i = 0; i < 6; i++) {
      const d = layer.crowd[Math.floor(Math.random() * layer.crowd.length)];
      if (!d) continue;
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillRect(d.x - 1, d.y - d.s - 1, 2.2, 2.2);
    }
  }
}

function drawBoardsFlash(ctx: CanvasRenderingContext2D, layer: BroadcastLayer, scene: SceneState, now: number, font: string) {
  const f = scene.flash;
  if (!f) return;
  const t = (now - f.start) / (FLASH_MS * 2);
  if (t < 0 || t > 1) return;
  const on = Math.floor((now - f.start) / 180) % 2 === 0;
  for (const b of layer.boards) {
    const q = b.pts;
    ctx.fillStyle = on ? f.color : "#0b1220";
    ctx.beginPath();
    ctx.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1]);
    ctx.closePath();
    ctx.fill();
    const w = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]);
    if (w > 14) {
      ctx.save();
      const [p0, p1, , p3] = q;
      const bw = 200;
      const bh = 40;
      ctx.transform((p1[0] - p0[0]) / bw, (p1[1] - p0[1]) / bw, (p3[0] - p0[0]) / bh, (p3[1] - p0[1]) / bh, p0[0], p0[1]);
      ctx.fillStyle = on ? "#0b1220" : f.color;
      ctx.font = `28px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(f.text, bw / 2, bh / 2 + 1, bw * 0.9);
      ctx.restore();
    }
  }
}

export type { Fielder };
