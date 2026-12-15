// Aerial (top-down) camera for the fielding replay. Striker's end at the TOP, leg side on the RIGHT.
import { ground as groundCfg } from "@/lib/game/config";
import { PITCH_LENGTH, type FieldPlay, type Fielder, type PitchType, type SceneState, type TimeOfDay } from "@/lib/game/types";
import { PITCH_MID_Y, aerialToScreen, type AerialCam } from "./camera";
import { drawFlash, drawSparks } from "./effects";
import { CROWD_COLORS, PALETTES, rgba, seeded, shade } from "./palette";

export interface AerialLayer {
  canvas: HTMLCanvasElement;
  k0: number; // px per metre in the layer
  left: number; // world x of the layer's left edge
  top: number; // world y of the layer's top edge
}

const MARGIN = 52;

export function buildAerialLayer(groundId: string, time: TimeOfDay, pitch: PitchType): AerialLayer {
  const g = groundCfg(groundId);
  const pal = PALETTES[time];
  const halfX = g.boundary.x + MARGIN;
  const halfY = g.boundary.y + MARGIN;
  const k0 = Math.min(10, 2400 / (2 * halfY));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(2 * halfX * k0);
  canvas.height = Math.round(2 * halfY * k0);
  const ctx = canvas.getContext("2d")!;
  const left = -halfX;
  const top = PITCH_MID_Y - halfY;
  const S = (x: number, y: number) => [(x - left) * k0, (y - top) * k0] as const;
  const rnd = seeded(91 + groundId.length * 7 + time.length);
  const cx = S(0, PITCH_MID_Y)[0];
  const cy = S(0, PITCH_MID_Y)[1];
  const ell = (s: number) => [(g.boundary.x + s) * k0, (g.boundary.y + s) * k0] as const;

  // Outside the stadium: concrete / car park
  ctx.fillStyle = time === "night" ? "#0d121c" : shade("#5b6068", pal.standMul);
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Stands: tiers as rings, with aisles and crowd
  const ringFill = (s0: number, s1: number, color: string) => {
    const [a0, b0] = ell(s0);
    const [a1, b1] = ell(s1);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, a1, b1, 0, 0, Math.PI * 2);
    ctx.ellipse(cx, cy, a0, b0, 0, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
  };
  ringFill(40, 46, shade("#3b4049", pal.standMul));
  const seat = shade(g.standColor, pal.standMul);
  ringFill(6, 18, seat);
  ringFill(18, 19.5, shade("#8f969d", pal.standMul));
  ringFill(19.5, 30, shade(g.standColor, pal.standMul * 0.82));
  ringFill(30, 31.5, shade("#8f969d", pal.standMul));
  ringFill(31.5, 40, seat);
  // crowd dots
  for (let i = 0; i < 9000; i++) {
    const th = rnd() * Math.PI * 2;
    const s = 6.5 + rnd() * 33;
    if ((s > 17.6 && s < 19.9) || (s > 29.6 && s < 31.9)) continue;
    // aisles every 8 degrees
    const deg = (th * 180) / Math.PI;
    if (deg % 8 < 0.7) continue;
    if (rnd() < 0.12) continue;
    const [a, b] = ell(s);
    ctx.fillStyle = shade(CROWD_COLORS[Math.floor(rnd() * CROWD_COLORS.length)], pal.crowdMul * (0.8 + rnd() * 0.3));
    const sz = Math.max(1, 0.45 * k0);
    ctx.fillRect(cx + Math.cos(th) * a - sz / 2, cy + Math.sin(th) * b - sz / 2, sz, sz);
  }
  // aisles
  ctx.strokeStyle = shade("#8f969d", pal.standMul);
  ctx.lineWidth = Math.max(1, 0.8 * k0);
  for (let d = 0; d < 360; d += 8) {
    const th = (d * Math.PI) / 180;
    const [a0, b0] = ell(6);
    const [a1, b1] = ell(40);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(th) * a0, cy + Math.sin(th) * b0);
    ctx.lineTo(cx + Math.cos(th) * a1, cy + Math.sin(th) * b1);
    ctx.stroke();
  }
  if (g.roof) {
    ringFill(28, 46, "rgba(20,24,32,0.55)");
    const [a, b] = ell(28);
    ctx.strokeStyle = "rgba(230,235,240,0.7)";
    ctx.lineWidth = Math.max(1, 0.6 * k0);
    ctx.beginPath();
    ctx.ellipse(cx, cy, a, b, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // floodlight towers
  for (const [x, y] of [[-(g.boundary.x + 34), PITCH_MID_Y - (g.boundary.y + 22)], [g.boundary.x + 34, PITCH_MID_Y - (g.boundary.y + 22)], [-(g.boundary.x + 34), PITCH_MID_Y + g.boundary.y + 22], [g.boundary.x + 34, PITCH_MID_Y + g.boundary.y + 22]]) {
    const [sx, sy] = S(x, y);
    ctx.fillStyle = "#2b3039";
    ctx.fillRect(sx - 5 * k0, sy - 3 * k0, 10 * k0, 6 * k0);
    ctx.fillStyle = pal.floodlights ? "#fff6d0" : "#c9d0d8";
    ctx.fillRect(sx - 4.2 * k0, sy - 2.2 * k0, 8.4 * k0, 4.4 * k0);
  }
  // concourse
  ringFill(2.8, 6, shade("#7c8a7a", pal.grassMul * 0.85));
  // boards ring (alternating)
  for (let i = 0; i < 120; i++) {
    const t0 = (i / 120) * Math.PI * 2;
    const t1 = ((i + 1) / 120) * Math.PI * 2;
    const [a0, b0] = ell(2.4);
    const [a1, b1] = ell(2.9);
    ctx.fillStyle = i % 2 ? "#0e1a33" : i % 3 ? "#f5c542" : "#13213f";
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(t0) * a0, cy + Math.sin(t0) * b0);
    ctx.lineTo(cx + Math.cos(t1) * a0, cy + Math.sin(t1) * b0);
    ctx.lineTo(cx + Math.cos(t1) * a1, cy + Math.sin(t1) * b1);
    ctx.lineTo(cx + Math.cos(t0) * a1, cy + Math.sin(t0) * b1);
    ctx.fill();
  }
  // apron
  ringFill(0, 2.4, shade(g.outfield[0], pal.grassMul * 0.82));
  // outfield with mowing stripes, clipped to the rope
  ctx.save();
  const [ra, rb] = ell(0);
  ctx.beginPath();
  ctx.ellipse(cx, cy, ra, rb, 0, 0, Math.PI * 2);
  ctx.clip();
  const stripe = 5.5;
  for (let y = -g.boundary.y - 2, i = 0; y < g.boundary.y + 2; y += stripe, i++) {
    ctx.fillStyle = shade(g.outfield[i % 2], pal.grassMul);
    const [, sy] = S(0, PITCH_MID_Y + y);
    ctx.fillRect(0, sy, canvas.width, stripe * k0 + 1);
  }
  const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(ra, rb));
  light.addColorStop(0, "rgba(255,255,255,0.06)");
  light.addColorStop(1, "rgba(0,0,0,0.12)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  // rope
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(1.5, 0.3 * k0);
  ctx.beginPath();
  ctx.ellipse(cx, cy, ra, rb, 0, 0, Math.PI * 2);
  ctx.stroke();
  // 30-yard circle
  ctx.setLineDash([1.4 * k0, 1.4 * k0]);
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = Math.max(1, 0.15 * k0);
  ctx.beginPath();
  ctx.ellipse(cx, cy, 27.4 * k0, 37 * k0, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // sightscreens at both ends
  ctx.fillStyle = pal.sightscreen;
  for (const y of [PITCH_MID_Y - g.boundary.y - 4, PITCH_MID_Y + g.boundary.y + 4]) {
    const [sx, sy] = S(-11, y - 0.6);
    ctx.fillRect(sx, sy, 22 * k0, 1.2 * k0);
  }
  // pitch
  const pc = pitch === "green" ? "#b9b37a" : pitch === "dry" ? "#dcc597" : "#d2b98a";
  const [px, py] = S(-1.525, -1.6);
  ctx.fillStyle = shade(pc, pal.grassMul);
  ctx.fillRect(px, py, 3.05 * k0, (PITCH_LENGTH + 3.2) * k0);
  ctx.fillStyle = "rgba(110,80,45,0.18)";
  for (const y of [1.6, PITCH_LENGTH - 1.6]) {
    const [ex, ey] = S(-1.1, y - 1.2);
    ctx.fillRect(ex, ey, 2.2 * k0, 2.4 * k0);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = Math.max(1, 0.06 * k0);
  for (const end of [0, PITCH_LENGTH]) {
    const dir = end === 0 ? 1 : -1;
    const line = (x0: number, y0: number, x1: number, y1: number) => {
      const [a, b] = S(x0, y0);
      const [c, d] = S(x1, y1);
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    };
    line(-1.32, end, 1.32, end);
    line(-1.83, end + dir * 1.22, 1.83, end + dir * 1.22);
    line(-1.32, end - dir * 1.22, -1.32, end + dir * 1.22);
    line(1.32, end - dir * 1.22, 1.32, end + dir * 1.22);
  }
  if (pal.tint) {
    ctx.fillStyle = rgba(pal.tint, pal.tintAlpha);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return { canvas, k0, left, top };
}

// ---------- dynamic ----------

export interface AerialState {
  cam: AerialCam | null;
  play: string;
  lastT: number;
  lastNow: number;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function ballAt(play: FieldPlay, t: number): { x: number; y: number; z: number } {
  const th = play.throw;
  if (th && t >= th.start) {
    const u = clamp01((t - th.start) / Math.max(0.05, th.end - th.start));
    const d = Math.hypot(th.to.x - th.from.x, th.to.y - th.from.y);
    return { x: th.from.x + (th.to.x - th.from.x) * u, y: th.from.y + (th.to.y - th.from.y) * u, z: 1.6 + 4 * (d * 0.06) * u * (1 - u) };
  }
  const p = play.ballPath;
  if (!p.length) return { x: 0, y: 0.6, z: 0.8 };
  if (t <= p[0].t) return p[0];
  for (let i = 1; i < p.length; i++) {
    if (p[i].t >= t) {
      const a = p[i - 1];
      const b = p[i];
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
    }
  }
  return p[p.length - 1];
}

export function fielderPos(play: FieldPlay, f: Fielder, t: number) {
  const c = play.chaser;
  if (c && c.id === f.id) {
    if (t <= c.start) return { x: c.from.x, y: c.from.y, moving: false, dive: false, heading: Math.atan2(c.to.y - c.from.y, c.to.x - c.from.x) };
    const u = clamp01((t - c.start) / Math.max(0.05, c.arrive - c.start));
    const dive = c.dive && t > c.arrive - 0.25 && t < c.arrive + 0.7;
    return {
      x: c.from.x + (c.to.x - c.from.x) * u,
      y: c.from.y + (c.to.y - c.from.y) * u,
      moving: u < 1,
      dive,
      heading: Math.atan2(c.to.y - c.from.y, c.to.x - c.from.x),
    };
  }
  const b = play.backups.find((x) => x.id === f.id);
  if (b) {
    const u = ease(clamp01(t / Math.max(0.3, play.duration * 0.8)));
    return { x: f.x + (b.to.x - f.x) * u, y: f.y + (b.to.y - f.y) * u, moving: u < 1 && u > 0, dive: false, heading: Math.atan2(b.to.y - f.y, b.to.x - f.x) };
  }
  return { x: f.x, y: f.y, moving: false, dive: false, heading: Math.atan2(-f.y, -f.x) };
}

function topFigure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  px: number,
  heading: number,
  shirt: string,
  cap: string,
  o: { dive?: boolean; bat?: boolean; moving?: boolean; t?: number } = {},
) {
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x + px * 0.18, y + px * 0.22, px * 0.55, px * 0.34, heading, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading + Math.PI / 2);
  if (o.dive) {
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.ellipse(0, 0, px * 0.32, px * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cap;
    ctx.beginPath();
    ctx.arc(0, -px * 0.8, px * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // legs (stride when moving)
    if (o.moving) {
      const k = Math.sin((o.t ?? 0) * 22) * px * 0.28;
      ctx.fillStyle = shade(shirt, 0.75);
      ctx.fillRect(-px * 0.22, k - px * 0.1, px * 0.16, px * 0.2);
      ctx.fillRect(px * 0.06, -k - px * 0.1, px * 0.16, px * 0.2);
    }
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.ellipse(0, 0, px * 0.5, px * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cap;
    ctx.beginPath();
    ctx.arc(0, 0, px * 0.2, 0, Math.PI * 2);
    ctx.fill();
    if (o.bat) {
      ctx.strokeStyle = "#e8cf98";
      ctx.lineWidth = Math.max(1.5, px * 0.14);
      ctx.beginPath();
      ctx.moveTo(px * 0.35, 0);
      ctx.lineTo(px * 0.35, -px * 0.9);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawAerial(ctx: CanvasRenderingContext2D, layer: AerialLayer, scene: SceneState, st: AerialState, W: number, H: number, font: string) {
  const a = scene.aerial;
  const g = groundCfg(scene.groundId);
  const now = scene.now;
  const play = a?.play ?? null;
  const t = a?.t ?? 0;

  // Camera: fit the whole field when the ball is far, closer when it's near the pitch
  const ball = play ? ballAt(play, t) : { x: 0, y: PITCH_MID_Y, z: 0 };
  const kMin = Math.min(W / (2 * (g.boundary.x + 8)), H / (2 * (g.boundary.y + 8)));
  const kMax = Math.min(W, H) / 46;
  const dx = Math.abs(ball.x);
  const dy = Math.abs(ball.y - PITCH_MID_Y);
  const extent = Math.max(dx / (W / H), dy, 14) + 16;
  const kT = Math.max(kMin, Math.min(kMax, (Math.min(W, H) / 2 / extent)));
  const tx = ball.x * 0.55;
  const ty = PITCH_MID_Y + (ball.y - PITCH_MID_Y) * 0.55;
  const playKey = play ? `${play.duration}|${play.ballPath.length}|${play.ballPath[play.ballPath.length - 1]?.x}|${play.ballPath[play.ballPath.length - 1]?.y}` : "";
  const fresh = !st.cam || st.play !== playKey || t < st.lastT - 0.05 || st.cam.W !== W || st.cam.H !== H;
  const dt = Math.min(0.1, Math.max(0, (now - st.lastNow) / 1000));
  if (fresh) {
    st.cam = { W, H, cx: 0, cy: PITCH_MID_Y - 2, k: Math.min(kMax, kMin * 2.2) };
  }
  const cam = st.cam!;
  const follow = 1 - Math.exp(-dt * 3.2);
  cam.cx += (tx - cam.cx) * follow;
  cam.cy += (ty - cam.cy) * follow;
  cam.k += (kT - cam.k) * (1 - Math.exp(-dt * 2.4));
  st.play = playKey;
  st.lastT = t;
  st.lastNow = now;

  ctx.fillStyle = "#0b0f16";
  ctx.fillRect(0, 0, W, H);
  const scale = cam.k / layer.k0;
  const o = aerialToScreen(cam, layer.left, layer.top);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer.canvas, o.x, o.y, layer.canvas.width * scale, layer.canvas.height * scale);

  const P = (x: number, y: number) => aerialToScreen(cam, x, y);
  const figPx = Math.max(cam.k * 0.95, 12);

  // Stumps
  const runOutEnd = play?.runOut && t >= play.runOut.t ? play.runOut.end : null;
  for (const [end, y] of [["striker", 0], ["nonstriker", PITCH_LENGTH]] as const) {
    const p = P(0, y);
    const broken = runOutEnd === end;
    ctx.fillStyle = "#f1e6cc";
    const w = Math.max(3, cam.k * 0.23);
    if (broken) {
      const k = Math.min(1, (t - play!.runOut!.t) * 3);
      for (let i = -1; i <= 1; i++) ctx.fillRect(p.x + i * w * 0.5 + i * k * w, p.y - 1 + k * i * 2, 2, 2);
    } else ctx.fillRect(p.x - w / 2, p.y - 1, w, 2);
  }

  // Umpires
  for (const [x, y] of [[-1.45, 22.6], [24, 1.2]]) {
    const p = P(x, y);
    topFigure(ctx, p.x, p.y, figPx, Math.atan2(-y, -x), "#dde6ee", "#f4f4ef");
  }

  // Fielders
  const fk = scene.fieldingKit;
  const caught = play?.catchAttempt && t >= play.catchAttempt.t ? play.catchAttempt : null;
  for (const f of scene.fielders) {
    const fp = play ? fielderPos(play, f, t) : { x: f.x, y: f.y, moving: false, dive: false, heading: Math.atan2(-f.y, -f.x) };
    const p = P(fp.x, fp.y);
    const isCatcher = caught && caught.caught && caught.fielderId === f.id;
    topFigure(ctx, p.x, p.y, figPx, fp.heading, fk.primary, f.role === "keeper" ? "#f2f2f2" : fk.secondary, { dive: fp.dive, moving: fp.moving, t });
    if (isCatcher && t - caught!.t < 1.4) {
      ctx.strokeStyle = "rgba(245,197,66,0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, figPx * (0.9 + (t - caught!.t) * 0.8), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Batters running between the wickets
  const rp = a?.runnerProgress ?? 0;
  const runs = Math.floor(rp);
  const frac = rp - runs;
  const yAt = (startAtStriker: boolean) => {
    const atStriker = runs % 2 === 0 ? startAtStriker : !startAtStriker;
    const from = atStriker ? 0.9 : PITCH_LENGTH - 0.9;
    const to = atStriker ? PITCH_LENGTH - 0.9 : 0.9;
    return from + (to - from) * ease(frac);
  };
  const bk = scene.battingKit;
  const sY = yAt(true);
  const nY = yAt(false);
  const sp = P(0.75, sY);
  const np = P(-0.75, nY);
  const movingRun = frac > 0.01 && frac < 0.99;
  topFigure(ctx, sp.x, sp.y, figPx, movingRun ? Math.PI / 2 * (runs % 2 === 0 ? 1 : -1) : -Math.PI / 2, bk.primary, "#14203a", { bat: true, moving: movingRun, t });
  topFigure(ctx, np.x, np.y, figPx, movingRun ? Math.PI / 2 * (runs % 2 === 0 ? -1 : 1) : -Math.PI / 2, bk.primary, "#14203a", { bat: true, moving: movingRun, t });

  // Ball, shadow and trail
  if (play) {
    let b = ballAt(play, t);
    if (caught?.caught) {
      const c = play.chaser;
      if (c && c.id === caught.fielderId && !(play.throw && t >= play.throw.start)) b = { x: c.to.x, y: c.to.y, z: 1.2 };
    } else if (caught && !caught.caught && t - caught.t < 0.5) {
      const k = (t - caught.t) / 0.5;
      b = { ...b, z: b.z + Math.sin(k * Math.PI) * 1.2 };
    }
    // trail
    ctx.lineCap = "round";
    for (let i = 1; i <= 14; i++) {
      const tt = t - i * 0.045;
      if (tt < 0) break;
      const q0 = ballAt(play, tt + 0.045);
      const q1 = ballAt(play, tt);
      const s0 = P(q0.x, q0.y - q0.z * 0.45);
      const s1 = P(q1.x, q1.y - q1.z * 0.45);
      ctx.strokeStyle = `rgba(255,255,255,${0.45 * (1 - i / 14)})`;
      ctx.lineWidth = Math.max(1, cam.k * 0.18 * (1 - i / 14));
      ctx.beginPath();
      ctx.moveTo(s0.x, s0.y);
      ctx.lineTo(s1.x, s1.y);
      ctx.stroke();
    }
    const shp = P(b.x, b.y);
    const r = Math.max(3, cam.k * 0.3) * (1 + Math.min(1.2, b.z / 14));
    ctx.fillStyle = `rgba(0,0,0,${0.35 * Math.max(0.25, 1 - b.z / 25)})`;
    ctx.beginPath();
    ctx.ellipse(shp.x, shp.y, Math.max(2.5, cam.k * 0.3), Math.max(1.5, cam.k * 0.2), 0, 0, Math.PI * 2);
    ctx.fill();
    const bp = P(b.x, b.y - b.z * 0.45);
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, r + 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // A tiny compass of where the shot went (wagon wheel line from the striker)
  if (play && play.ballPath.length > 1) {
    const last = play.ballPath[play.ballPath.length - 1];
    const s0 = P(0, 0.6);
    const s1 = P(last.x, last.y);
    ctx.strokeStyle = play.boundary ? (play.boundary === 6 ? "rgba(245,197,66,0.55)" : "rgba(80,170,255,0.55)") : "rgba(255,255,255,0.25)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(s0.x, s0.y);
    ctx.lineTo(s1.x, s1.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawSparks(ctx, W, H, scene.flash && /SIX/.test(scene.flash.text) ? scene.flash : null, now);
  drawFlash(ctx, W, H, scene.flash, now, font);
}
