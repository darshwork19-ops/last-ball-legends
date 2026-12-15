// Pre-rendered static layer for the broadcast camera: sky, floodlights, stands and crowd,
// boards, outfield, pitch and markings. Built once per (ground, time, pitch, size).
import { ground as groundCfg, type GroundConfig } from "@/lib/game/config";
import { PITCH_LENGTH, type PitchType, type TimeOfDay, type Vec3 } from "@/lib/game/types";
import { broadcastCam, horizonY, project, projectRaw, PITCH_MID_Y, type BroadcastCam } from "./camera";
import { CROWD_COLORS, PALETTES, rgba, seeded, shade, type Palette } from "./palette";

export interface BoardQuad {
  pts: [number, number][]; // top-left, top-right, bottom-right, bottom-left (CSS px)
  depth: number;
  text: string;
}

export interface CrowdDot {
  x: number;
  y: number;
  s: number;
  c: string;
}

export interface BroadcastLayer {
  canvas: HTMLCanvasElement;
  cam: BroadcastCam;
  boards: BoardQuad[];
  crowd: CrowdDot[]; // a sample for the excitement overlay
  lamps: { x: number; y: number; r: number }[]; // floodlight heads (CSS px)
}

const BOARD_TEXT = ["LAST BALL LEGENDS", "SIX ZONE", "PLAY FAIR", "FOUR", "LAST BALL LEGENDS", "TIME IT RIGHT", "WICKET"];

type P2 = [number, number];

function ringPoint(g: GroundConfig, theta: number, s: number, z: number): Vec3 {
  return { x: Math.cos(theta) * (g.boundary.x + s), y: PITCH_MID_Y + Math.sin(theta) * (g.boundary.y + s), z };
}

function quad(ctx: CanvasRenderingContext2D, pts: P2[], fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fill();
}

/** Draw text mapped onto a projected quad (affine approximation is fine for small segments). */
export function quadText(ctx: CanvasRenderingContext2D, q: P2[], text: string, color: string, font: string) {
  const [p0, p1, , p3] = q;
  const w = 200;
  const h = 40;
  ctx.save();
  ctx.setTransform(
    ctx.getTransform().multiply(
      new DOMMatrix([(p1[0] - p0[0]) / w, (p1[1] - p0[1]) / w, (p3[0] - p0[0]) / h, (p3[1] - p0[1]) / h, p0[0], p0[1]]),
    ),
  );
  ctx.fillStyle = color;
  ctx.font = `700 26px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 1, w * 0.92);
  ctx.restore();
}

export function buildBroadcastLayer(
  W: number,
  H: number,
  dpr: number,
  groundId: string,
  time: TimeOfDay,
  pitch: PitchType,
  font: string,
): BroadcastLayer {
  const g = groundCfg(groundId);
  const pal = PALETTES[time];
  const cam = broadcastCam(W, H);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(W * dpr));
  canvas.height = Math.max(1, Math.round(H * dpr));
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rnd = seeded(hash(groundId + time + pitch));
  const hz = horizonY(cam);

  drawSky(ctx, W, H, hz, pal, rnd);
  const lamps = drawTowers(ctx, cam, g, pal);
  const grass = (i: number) => shade(g.outfield[i], pal.grassMul);

  // Outfield base and mowing stripes
  ctx.fillStyle = grass(0);
  ctx.fillRect(0, hz - 2, W, H - hz + 2);
  const yNear = cam.pos.y - 1.2;
  const stripe = 5.5;
  for (let y0 = -95, i = 0; y0 < yNear; y0 += stripe, i++) {
    const y1 = Math.min(yNear, y0 + stripe);
    const a = projectRaw(cam, { x: -160, y: y0, z: 0 });
    const b = projectRaw(cam, { x: 160, y: y0, z: 0 });
    const c = projectRaw(cam, { x: 160, y: y1, z: 0 });
    const d = projectRaw(cam, { x: -160, y: y1, z: 0 });
    quad(ctx, [[a.x, a.y], [b.x, b.y], [c.x, c.y], [d.x, d.y]], i % 2 ? grass(1) : grass(0));
  }
  // Light falloff towards the far end (atmospheric) and towards the camera
  const atm = ctx.createLinearGradient(0, hz, 0, H);
  atm.addColorStop(0, rgba(pal.skyHorizon, 0.18));
  atm.addColorStop(0.35, "rgba(0,0,0,0)");
  atm.addColorStop(1, "rgba(0,0,0,0.12)");
  ctx.fillStyle = atm;
  ctx.fillRect(0, hz, W, H - hz);

  drawThirtyYard(ctx, cam);

  // Ring: stands, sightscreen, boards, apron, rope (far segments first)
  const boards: BoardQuad[] = [];
  const crowdSample: CrowdDot[] = [];
  drawRing(ctx, cam, g, pal, rnd, boards, crowdSample, font);
  const screenQ = drawSightscreen(ctx, cam, g, pal);
  if (screenQ) {
    // crowd hidden behind the sightscreen must not bounce on top of it
    const xs = screenQ.map((p) => p[0]);
    const ys = screenQ.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let i = crowdSample.length - 1; i >= 0; i--) {
      const d = crowdSample[i];
      if (d.x > x0 - 2 && d.x < x1 + 2 && d.y > y0 - 2 && d.y < y1 + 6) crowdSample.splice(i, 1);
    }
  }
  // boards in front of the sightscreen get redrawn on top of it
  for (const b of boards) {
    if (b.pts[0][1] > horizonY(cam) + H * 0.25) continue;
    quad(ctx, b.pts, "#0e1a33");
    const w = Math.hypot(b.pts[1][0] - b.pts[0][0], b.pts[1][1] - b.pts[0][1]);
    if (w > 14) quadText(ctx, b.pts, b.text, "#f5c542", font);
  }

  drawPitch(ctx, cam, pitch, pal, rnd);

  // Lighting wash
  if (pal.tint) {
    ctx.fillStyle = rgba(pal.tint, pal.tintAlpha);
    ctx.fillRect(0, 0, W, H);
  }
  if (pal.floodlights && time === "night") {
    // pools of light on the outfield
    const c = project(cam, { x: 0, y: 6, z: 0 });
    if (c) {
      const glow = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, Math.max(W, H) * 0.7);
      glow.addColorStop(0, "rgba(255,255,240,0.10)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, hz, W, H - hz);
    }
  }
  // Vignette
  const vig = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.85);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  return { canvas, cam, boards, crowd: crowdSample, lamps };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function drawSky(ctx: CanvasRenderingContext2D, W: number, H: number, hz: number, pal: Palette, rnd: () => number) {
  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(hz, 1));
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(0.6, pal.skyMid);
  sky.addColorStop(1, pal.skyHorizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, hz + 2);
  if (pal.stars) {
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.6})`;
      ctx.fillRect(rnd() * W, rnd() * hz * 0.7, 1.2, 1.2);
    }
  }
  if (pal.clouds > 0) {
    const n = Math.round(4 + pal.clouds * 10);
    for (let i = 0; i < n; i++) {
      const cx = rnd() * W;
      const cy = rnd() * hz * 0.75;
      const r = (0.06 + rnd() * 0.12) * W * (0.6 + pal.clouds * 0.6);
      const cl = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      const a = 0.25 + pal.clouds * 0.35;
      cl.addColorStop(0, `rgba(255,255,255,${a})`);
      cl.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = cl;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r, r * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTowers(ctx: CanvasRenderingContext2D, cam: BroadcastCam, g: GroundConfig, pal: Palette) {
  const lamps: { x: number; y: number; r: number }[] = [];
  const spots = [
    { x: -(g.boundary.x + 34), y: PITCH_MID_Y - (g.boundary.y + 22) },
    { x: g.boundary.x + 34, y: PITCH_MID_Y - (g.boundary.y + 22) },
    { x: -(g.boundary.x + 48), y: PITCH_MID_Y + 4 },
    { x: g.boundary.x + 48, y: PITCH_MID_Y + 4 },
  ];
  for (const s of spots) {
    const base = project(cam, { x: s.x, y: s.y, z: 0 });
    const top = project(cam, { x: s.x, y: s.y, z: 52 });
    if (!base || !top) continue;
    const w = Math.max(2, 1.4 * top.scale);
    // lattice mast
    ctx.strokeStyle = shade("#8d96a3", pal.standMul);
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.strokeStyle = shade("#5d6673", pal.standMul);
    ctx.lineWidth = Math.max(0.6, w * 0.25);
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const y0 = base.y + ((top.y - base.y) * i) / steps;
      const y1 = base.y + ((top.y - base.y) * (i + 1)) / steps;
      ctx.beginPath();
      ctx.moveTo(base.x - w / 2, y0);
      ctx.lineTo(base.x + w / 2, y1);
      ctx.stroke();
    }
    // lamp head: grid of lamps
    const hw = 9 * top.scale;
    const hh = 5.5 * top.scale;
    const hx = top.x - hw / 2;
    const hy = top.y - hh;
    ctx.fillStyle = shade("#3a4250", pal.standMul + 0.2);
    ctx.fillRect(hx - 1, hy - 1, hw + 2, hh + 2);
    const cols = 6;
    const rows = 4;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = pal.floodlights ? "#fffbe8" : "#cfd6de";
        const lw = hw / cols;
        const lh = hh / rows;
        ctx.fillRect(hx + c * lw + lw * 0.15, hy + r * lh + lh * 0.15, lw * 0.7, lh * 0.7);
      }
    lamps.push({ x: top.x, y: hy + hh / 2, r: Math.max(hw, 12) });
    if (pal.floodlights) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const glowR = Math.max(hw * 3.5, 40);
      const gl = ctx.createRadialGradient(top.x, hy + hh / 2, 0, top.x, hy + hh / 2, glowR);
      gl.addColorStop(0, "rgba(255,250,225,0.75)");
      gl.addColorStop(0.25, "rgba(255,240,200,0.25)");
      gl.addColorStop(1, "rgba(255,240,200,0)");
      ctx.fillStyle = gl;
      ctx.fillRect(top.x - glowR, hy + hh / 2 - glowR, glowR * 2, glowR * 2);
      ctx.restore();
    }
  }
  return lamps;
}

function drawThirtyYard(ctx: CanvasRenderingContext2D, cam: BroadcastCam) {
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  const n = 120;
  for (let i = 0; i < n; i += 2) {
    const t0 = (i / n) * Math.PI * 2;
    const t1 = ((i + 0.9) / n) * Math.PI * 2;
    const a = project(cam, { x: Math.cos(t0) * 27.4, y: PITCH_MID_Y + Math.sin(t0) * 37, z: 0 });
    const b = project(cam, { x: Math.cos(t1) * 27.4, y: PITCH_MID_Y + Math.sin(t1) * 37, z: 0 });
    if (!a || !b) continue;
    const w = Math.max(0.6, 0.12 * Math.min(a.scale, b.scale));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - w / 2);
    ctx.lineTo(b.x, b.y - w / 2);
    ctx.lineTo(b.x, b.y + w / 2);
    ctx.lineTo(a.x, a.y + w / 2);
    ctx.fill();
  }
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  cam: BroadcastCam,
  g: GroundConfig,
  pal: Palette,
  rnd: () => number,
  boards: BoardQuad[],
  crowdSample: CrowdDot[],
  font: string,
) {
  const N = 160;
  const segs: { i: number; depth: number }[] = [];
  for (let i = 0; i < N; i++) {
    const th = ((i + 0.5) / N) * Math.PI * 2;
    const p = ringPoint(g, th, 10, 0);
    const d = (p.y - cam.pos.y) * cam.fwd.y + (p.z - cam.pos.z) * cam.fwd.z;
    segs.push({ i, depth: d });
  }
  segs.sort((a, b) => b.depth - a.depth);

  const seat = shade(g.standColor, pal.standMul);
  const seatDark = shade(g.standColor, pal.standMul * 0.7);
  const concrete = shade("#9aa1a8", pal.standMul);
  const concreteDark = shade("#6b7279", pal.standMul);
  const apron = shade(g.outfield[0], pal.grassMul * 0.82);
  const tierZ = (s: number) => 1.6 + (s - 6) * 0.72;
  const tiers: [number, number][] = [[6, 18], [19.5, 30], [31.5, 40]];

  for (const { i } of segs) {
    const t0 = (i / N) * Math.PI * 2;
    const t1 = ((i + 1) / N) * Math.PI * 2;
    // stands are lower behind the striker so the sky and floodlights show over them
    const hMul = (th: number) => 1 - 0.42 * Math.pow(Math.max(0, -Math.sin(th)), 1.6);
    const P = (th: number, s: number, z: number) => project(cam, ringPoint(g, th, s, z <= 1.6 ? z : 1.6 + (z - 1.6) * hMul(th)));
    const corners = (s0: number, z0: number, s1: number, z1: number): P2[] | null => {
      const a = P(t0, s0, z0);
      const b = P(t1, s0, z0);
      const c = P(t1, s1, z1);
      const d = P(t0, s1, z1);
      if (!a || !b || !c || !d) return null;
      return [[a.x, a.y], [b.x, b.y], [c.x, c.y], [d.x, d.y]];
    };

    // Roof
    if (g.roof) {
      const r = corners(40, tierZ(40) + 0.5, 47, tierZ(40) + 6);
      if (r) quad(ctx, r, shade("#2b3039", pal.standMul + 0.1));
      const lip = corners(46.6, tierZ(40) + 5.6, 47, tierZ(40) + 6.4);
      if (lip) quad(ctx, lip, shade("#d7dde3", pal.standMul));
    }
    // Back wall above the top tier
    const back = corners(40, tierZ(40), 40.01, tierZ(40) + (g.roof ? 6 : 2.5));
    if (back) quad(ctx, back, shade("#4a515b", pal.standMul));

    // Tiers, top first
    for (let k = tiers.length - 1; k >= 0; k--) {
      const [s0, s1] = tiers[k];
      const q = corners(s1, tierZ(s1), s0, tierZ(s0));
      if (q) {
        quad(ctx, q, k % 2 ? seatDark : seat);
        // seat rows
        const rows = Math.round((s1 - s0) / 1.1);
        ctx.strokeStyle = "rgba(0,0,0,0.18)";
        for (let r = 1; r < rows; r++) {
          const s = s0 + ((s1 - s0) * r) / rows;
          const a = P(t0, s, tierZ(s));
          const b = P(t1, s, tierZ(s));
          if (!a || !b) continue;
          ctx.lineWidth = Math.max(0.4, 0.05 * a.scale);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        // crowd
        const scaleMid = P((t0 + t1) / 2, (s0 + s1) / 2, tierZ((s0 + s1) / 2));
        if (scaleMid) {
          const seatsAcross = Math.max(3, Math.round(((t1 - t0) * (g.boundary.x + s0)) / 0.9));
          for (let r = 0; r < rows; r++) {
            const s = s0 + ((s1 - s0) * (r + 0.5)) / rows;
            for (let c = 0; c < seatsAcross; c++) {
              if (rnd() < 0.14) continue;
              const th = t0 + ((t1 - t0) * (c + 0.2 + rnd() * 0.6)) / seatsAcross;
              const pp = P(th, s, tierZ(s) + 0.45);
              if (!pp) continue;
              const sz = Math.max(0.9, 0.5 * pp.scale);
              const col = shade(CROWD_COLORS[Math.floor(rnd() * CROWD_COLORS.length)], pal.crowdMul * (0.8 + rnd() * 0.3));
              ctx.fillStyle = col;
              ctx.fillRect(pp.x - sz / 2, pp.y - sz, sz, sz * 1.25);
              if (sz > 2.2) {
                ctx.fillStyle = shade("#c68a5a", pal.crowdMul);
                ctx.fillRect(pp.x - sz * 0.28, pp.y - sz * 1.55, sz * 0.56, sz * 0.56);
              }
              if (crowdSample.length < 700 && rnd() < 0.08) crowdSample.push({ x: pp.x, y: pp.y, s: sz, c: col });
            }
          }
        }
      }
      // walkway / front wall of the tier
      const wall = corners(s0, tierZ(s0), s0 + 0.01, tierZ(s0) - 1.4);
      if (wall) quad(ctx, wall, concreteDark);
      if (k > 0) {
        const walk = corners(tiers[k - 1][1], tierZ(tiers[k - 1][1]), s0, tierZ(s0) - 1.4);
        if (walk) quad(ctx, walk, concrete);
      }
    }
    // Front wall of the lowest tier and the concourse
    const front = corners(6, 1.6, 6.01, 0);
    if (front) quad(ctx, front, shade("#3a4048", pal.standMul));
    const conc = corners(2.8, 0, 6, 0);
    if (conc) quad(ctx, conc, shade("#7c8a7a", pal.grassMul * 0.85));

    // Sightscreen (behind the striker)

    // Boards
    const bq = corners(2.5, 1.0, 2.51, 0);
    if (bq) {
      const text = BOARD_TEXT[i % BOARD_TEXT.length];
      const dark = i % 2 ? "#0e1a33" : "#13213f";
      quad(ctx, bq, dark);
      const w = Math.hypot(bq[1][0] - bq[0][0], bq[1][1] - bq[0][1]);
      if (w > 14) quadText(ctx, bq, text, i % 3 ? "#f5c542" : "#ffffff", font);
      boards.push({ pts: bq, depth: (bq[0][1] + bq[2][1]) / 2, text });
      // board top edge
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bq[3][0], bq[3][1]);
      ctx.lineTo(bq[2][0], bq[2][1]);
      ctx.stroke();
    }
    // Apron between rope and boards
    const ap = corners(0, 0, 2.5, 0);
    if (ap) quad(ctx, ap, apron);
    // Rope
    const a = P(t0, 0, 0.05);
    const b = P(t1, 0, 0.05);
    if (a && b) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1, 0.14 * Math.min(a.scale, b.scale));
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
}

function drawPitch(ctx: CanvasRenderingContext2D, cam: BroadcastCam, pitch: PitchType, pal: Palette, rnd: () => number) {
  const base = pitch === "green" ? "#b9b37a" : pitch === "dry" ? "#dcc597" : "#d2b98a";
  const col = shade(base, pal.grassMul);
  const P = (x: number, y: number) => project(cam, { x, y, z: 0 });
  const hw = 1.525;
  const y0 = -1.6;
  const y1 = PITCH_LENGTH + 1.5;
  const steps = 24;
  // Pitch strip as a stack of thin quads with slightly ragged edges
  for (let i = 0; i < steps; i++) {
    const ya = y0 + ((y1 - y0) * i) / steps;
    const yb = y0 + ((y1 - y0) * (i + 1)) / steps;
    const ja = (rnd() - 0.5) * 0.06;
    const jb = (rnd() - 0.5) * 0.06;
    const a = P(-hw + ja, ya);
    const b = P(hw - ja, ya);
    const c = P(hw - jb, yb);
    const d = P(-hw + jb, yb);
    if (!a || !b || !c || !d) continue;
    const t = i / steps;
    const m = 0.96 + Math.sin(t * Math.PI) * 0.06;
    quad(ctx, [[a.x, a.y], [b.x, b.y], [c.x, c.y], [d.x, d.y]], shade(col, m));
  }
  // Texture: speckles, green tinge, cracks
  for (let i = 0; i < 900; i++) {
    const x = (rnd() * 2 - 1) * hw;
    const y = y0 + rnd() * (y1 - y0);
    const p = P(x, y);
    if (!p) continue;
    const s = Math.max(0.5, 0.05 * p.scale);
    ctx.fillStyle = pitch === "green" && rnd() < 0.55 ? rgba("#6d8f3a", 0.45) : rnd() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.10)";
    ctx.fillRect(p.x, p.y, s * (1 + rnd()), s);
  }
  if (pitch === "dry") {
    ctx.strokeStyle = "rgba(90,60,30,0.45)";
    for (let i = 0; i < 40; i++) {
      let x = (rnd() * 2 - 1) * hw * 0.9;
      let y = 2 + rnd() * 16;
      const a0 = P(x, y);
      if (!a0) continue;
      ctx.lineWidth = Math.max(0.5, 0.02 * a0.scale);
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y);
      for (let k = 0; k < 4; k++) {
        x += (rnd() - 0.5) * 0.35;
        y += (rnd() - 0.5) * 0.5;
        const q = P(x, y);
        if (q) ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
    }
  }
  // Footmarks / wear near both creases
  for (const [cy, spread] of [[1.6, 2.6], [PITCH_LENGTH - 1.6, 2.6]] as [number, number][]) {
    for (let i = 0; i < 26; i++) {
      const x = (rnd() * 2 - 1) * 1.1;
      const y = cy + (rnd() - 0.5) * spread;
      const p = P(x, y);
      if (!p) continue;
      ctx.fillStyle = "rgba(110,80,45,0.16)";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 0.18 * p.scale, 0.08 * p.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Crease markings
  const line = (xa: number, ya: number, xb: number, yb: number) => {
    const a = P(xa, ya);
    const b = P(xb, yb);
    if (!a || !b) return;
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = Math.max(0.8, 0.05 * Math.min(a.scale, b.scale));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  for (const end of [0, PITCH_LENGTH]) {
    const dir = end === 0 ? 1 : -1;
    line(-1.32, end, 1.32, end); // bowling crease
    line(-1.83, end + dir * 1.22, 1.83, end + dir * 1.22); // popping crease
    line(-1.32, end - dir * 1.22, -1.32, end + dir * 1.22); // return creases
    line(1.32, end - dir * 1.22, 1.32, end + dir * 1.22);
    // wide guidelines
    line(-0.89, end + dir * 1.22, -0.89, end + dir * 1.62);
    line(0.89, end + dir * 1.22, 0.89, end + dir * 1.62);
  }
}

/** One sightscreen behind the striker's end: a framed dark panel on legs. */
function drawSightscreen(ctx: CanvasRenderingContext2D, cam: BroadcastCam, g: GroundConfig, pal: Palette): P2[] | null {
  const y = PITCH_MID_Y - (g.boundary.y + 4.2);
  const pts = (x0: number, x1: number, z0: number, z1: number) => {
    const a = project(cam, { x: x0, y, z: z1 });
    const b = project(cam, { x: x1, y, z: z1 });
    const c = project(cam, { x: x1, y, z: z0 });
    const d = project(cam, { x: x0, y, z: z0 });
    return a && b && c && d ? ([[a.x, a.y], [b.x, b.y], [c.x, c.y], [d.x, d.y]] as P2[]) : null;
  };
  const frame = pts(-11.4, 11.4, 0.6, 6.4);
  const panel = pts(-11, 11, 0.9, 6.1);
  if (!frame || !panel) return null;
  // legs
  for (const x of [-10, -3.5, 3.5, 10]) {
    const leg = pts(x - 0.15, x + 0.15, 0, 0.6);
    if (leg) quad(ctx, leg, shade("#6b7078", pal.standMul));
  }
  quad(ctx, frame, shade("#8a9099", pal.standMul));
  quad(ctx, panel, pal.sightscreen);
  // panel seams
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  for (let x = -11 + 2.75; x < 11; x += 2.75) {
    const top = project(cam, { x, y, z: 6.1 });
    const bot = project(cam, { x, y, z: 0.9 });
    if (!top || !bot) continue;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bot.x, bot.y);
    ctx.stroke();
  }
  return frame;
}
