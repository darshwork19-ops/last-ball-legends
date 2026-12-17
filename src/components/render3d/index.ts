// 3D renderer (three.js). Same contract as the 2D renderer: draw(scene) every frame.
// Views: "pov" (batter's eye, from just behind the striker's head), "bowler" (behind the bowler's arm)
// and "tv" (the classic broadcast angle, in 3D). During field play (scene.camera === "aerial") a drone
// camera follows the ball. World (game) coords map to three as (x, z, y): three Y is up.
import * as THREE from "three";
import { PITCH_LENGTH, type FieldPlay, type SceneState, type ShotId } from "@/lib/game/types";
import { ballAt as playBallAt, fielderPos } from "../render/aerial";
import { drawFlash, drawSparks } from "../render/effects";
import { SKIN } from "../render/palette";
import type { Renderer } from "../render";
import { Human, bowling, handsUp, makeBat, mat, running, standing, umpireSignal, upgradeBat, type J, type Joints } from "./people";
import { onPlayerModels } from "./rig";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildStadium, PITCH_MID, type Stadium } from "./stadium";

export type View3D = "pov" | "bowler" | "tv" | "behind";

type V3 = [number, number, number]; // game coords x, y, z
interface KF {
  h: V3; // top hand position
  d: V3; // direction from hands to the toe of the bat
}

const STANCE: KF = { h: [-0.18, 0.62, 0.86], d: [0.1, 0.32, -1] };
const BACKLIFT: KF = { h: [-0.2, 0.44, 1.2], d: [0.22, -0.62, 0.76] };
const OUT_KF: KF = { h: [-0.05, 0.45, 0.72], d: [0.45, 0.6, -0.65] };
const CELEB: KF = { h: [-0.05, 0.45, 1.95], d: [0, 0.15, 1] };

// contact and follow-through keyframes per shot; foot = +1 forward on to the front foot, -1 back
const SHOT_BAT: Record<ShotId, { c: KF; f: KF; foot: number }> = {
  defend: { c: { h: [-0.1, 0.9, 0.8], d: [0.04, 0.28, -1] }, f: { h: [-0.1, 0.92, 0.8], d: [0.04, 0.3, -1] }, foot: 1 },
  straight: { c: { h: [-0.1, 0.8, 0.74], d: [0, 0.18, -1] }, f: { h: [-0.12, 0.72, 1.55], d: [0.18, -0.5, 0.85] }, foot: 1 },
  cover: { c: { h: [-0.26, 0.84, 0.72], d: [-0.32, 0.22, -1] }, f: { h: [-0.3, 0.62, 1.42], d: [0.32, -0.62, 0.72] }, foot: 1 },
  flick: { c: { h: [-0.04, 0.74, 0.74], d: [0.22, 0.22, -1] }, f: { h: [0.26, 0.5, 0.98], d: [0.92, -0.2, 0.3] }, foot: 1 },
  pull: { c: { h: [-0.08, 0.58, 1.06], d: [0.95, 0.3, 0.08] }, f: { h: [0.3, 0.3, 1.12], d: [0.6, -0.8, 0.2] }, foot: -1 },
  hook: { c: { h: [-0.06, 0.55, 1.38], d: [0.9, 0.3, 0.32] }, f: { h: [0.3, 0.26, 1.42], d: [0.5, -0.8, 0.5] }, foot: -1 },
  sweep: { c: { h: [-0.14, 0.9, 0.46], d: [0.95, 0.3, -0.14] }, f: { h: [0.22, 0.62, 0.56], d: [0.6, -0.72, 0.2] }, foot: 1 },
  lofted: { c: { h: [-0.1, 0.84, 0.8], d: [0, 0.36, -0.94] }, f: { h: [-0.08, 0.62, 1.78], d: [0.12, -0.18, 1] }, foot: 1 },
  cut: { c: { h: [-0.34, 0.62, 1.0], d: [-0.95, 0.26, -0.1] }, f: { h: [-0.46, 0.55, 0.86], d: [-0.6, -0.5, -0.4] }, foot: -1 },
  reverse: { c: { h: [-0.22, 0.88, 0.46], d: [-0.95, 0.3, -0.14] }, f: { h: [-0.46, 0.62, 0.62], d: [-0.6, -0.72, 0.2] }, foot: 1 },
};

const STRIKER = { x: 0.24, y: 0.55 };
const NON_STRIKER = { x: 0.95, y: 19.0 };

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const T = (x: number, y: number, z: number) => new THREE.Vector3(x, z, y);

function blendKF(a: KF, b: KF, t: number): KF {
  const e = ease(t);
  const l = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e, p[2] + (q[2] - p[2]) * e];
  return { h: l(a.h, b.h), d: l(a.d, b.d) };
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function cssFont(varName: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

const TOUCH = typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);

/** Letterbox bars, a REPLAY tag and a progress line while an action replay plays. */
function drawReplayFrame(c: CanvasRenderingContext2D, W: number, H: number, p: number, font: string) {
  const bar = Math.round(H * 0.085);
  const fade = Math.min(1, p * 12, (1 - p) * 12);
  c.save();
  c.globalAlpha = fade;
  c.fillStyle = "rgba(0,0,0,0.88)";
  c.fillRect(0, 0, W, bar);
  c.fillRect(0, H - bar, W, bar);
  const x = Math.max(16, W * 0.03);
  const y = bar / 2;
  c.fillStyle = "#ff3b3b";
  c.beginPath();
  c.arc(x + 6, y, 6, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#ffffff";
  c.font = `${Math.round(Math.max(16, bar * 0.42))}px ${font}`;
  c.textBaseline = "middle";
  c.fillText("REPLAY", x + 20, y + 1);
  c.font = `600 ${Math.round(Math.max(11, bar * 0.24))}px system-ui, sans-serif`;
  c.textAlign = "right";
  c.fillStyle = "rgba(255,255,255,0.7)";
  c.fillText(TOUCH ? "Tap to skip" : "Press any key to skip", W - x, y + 1);
  c.fillStyle = "#f5c542";
  c.fillRect(0, H - bar, W * p, 3);
  c.restore();
}

export function createRenderer3D(canvas: HTMLCanvasElement, getView: () => View3D): Renderer {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.05;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;

  // 2D overlay for the FOUR / SIX / OUT sweep and the helmet vignette
  const overlay = document.createElement("canvas");
  overlay.className = canvas.className;
  overlay.style.pointerEvents = "none";
  overlay.setAttribute("aria-hidden", "true");
  canvas.after(overlay);
  const octx = overlay.getContext("2d")!;
  let display = "";

  const scene3 = new THREE.Scene();
  // soft image-based light so kit, helmets and bats pick up real reflections
  const pmrem = new THREE.PMREMGenerator(gl);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene3.environment = envTex;
  scene3.environmentIntensity = 0.35;
  pmrem.dispose();
  const cam = new THREE.PerspectiveCamera(45, 1, 0.05, 2500);
  scene3.add(cam);
  const dyn = new THREE.Group();
  scene3.add(dyn);

  let stadium: Stadium | null = null;
  let stadiumKey = "";

  // People
  const kitKey = { bat: "", field: "" };
  let striker: Human | null = null;
  let nonStriker: Human | null = null;
  let bowler: Human | null = null;
  const makeUmpire = (skin: string) => new Human({ shirt: "#e6edf3", trousers: "#23262d", skin, headwear: "hat", headColor: "#f4f4ef" });
  let umpire = makeUmpire(SKIN[2]);
  let legUmpire = makeUmpire(SKIN[3]);
  dyn.add(umpire.root, legUmpire.root);
  const fielders = new Map<string, Human>();

  const bat = makeBat();
  dyn.add(bat.group);

  // When the Blender models arrive, rebuild everyone who was made with the simple fallback body
  const offModels = onPlayerModels(() => {
    if (umpire.rigged) return;
    dyn.remove(umpire.root, legUmpire.root);
    umpire = makeUmpire(SKIN[2]);
    legUmpire = makeUmpire(SKIN[3]);
    dyn.add(umpire.root, legUmpire.root);
    kitKey.bat = "";
    kitKey.field = "";
    for (const h of fielders.values()) dyn.remove(h.root);
    fielders.clear();
    upgradeBat(bat.group);
  });

  // Ball, shadow, trail, markers
  const ballMat = new THREE.MeshStandardMaterial({ color: "#b3171d", roughness: 0.35, emissive: new THREE.Color("#000000") });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), ballMat);
  ball.castShadow = true;
  dyn.add(ball);
  const ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.45, depthWrite: false }));
  ballShadow.rotation.x = -Math.PI / 2;
  dyn.add(ballShadow);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(3 * 40), 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.3 }));
  trail.frustumCulled = false;
  dyn.add(trail);

  const ringMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), ringMat);
  ring.renderOrder = 10;
  dyn.add(ring);
  const bounceMat = new THREE.MeshBasicMaterial({ color: "#f5c542", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
  const bounce = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.16, 32), bounceMat);
  bounce.rotation.x = -Math.PI / 2;
  dyn.add(bounce);
  const aimMat = new THREE.MeshBasicMaterial({ color: "#f5c542", transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const aim = new THREE.Group();
  const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 40), aimMat);
  const aimDot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), aimMat);
  aim.add(aimRing, aimDot);
  aim.rotation.x = -Math.PI / 2;
  dyn.add(aim);

  // ---- fireworks: a few bursts over the stands after a six ----
  const FW_N = 900;
  const fwPos = new Float32Array(FW_N * 3);
  const fwCol = new Float32Array(FW_N * 3);
  const fwGeo = new THREE.BufferGeometry();
  fwGeo.setAttribute("position", new THREE.BufferAttribute(fwPos, 3));
  fwGeo.setAttribute("color", new THREE.BufferAttribute(fwCol, 3));
  const fw = new THREE.Points(
    fwGeo,
    new THREE.PointsMaterial({ size: 2.2, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  fw.frustumCulled = false;
  fw.visible = false;
  scene3.add(fw);
  const FW_COLORS = ["#f5c542", "#ff5a5a", "#4dd2ff", "#ffffff", "#7dff8a", "#ff8af0"].map((c) => new THREE.Color(c));
  // burst centres, directions and colours are fixed per particle; only time moves them
  const fwSeed = Array.from({ length: FW_N }, (_, i) => {
    const b = Math.floor(i / 75);
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    return { b, dx: r * Math.cos(a), dy: u, dz: r * Math.sin(a), sp: 14 + Math.random() * 8, c: FW_COLORS[(b * 7 + (i % 3)) % FW_COLORS.length] };
  });
  let fwStart = -1;
  const updateFireworks = (start: number, now: number) => {
    if (start !== fwStart && start > 0) fwStart = start;
    const t = (now - fwStart) / 1000;
    if (fwStart < 0 || t < 0 || t > 3.6) {
      fw.visible = false;
      return;
    }
    fw.visible = true;
    for (let i = 0; i < FW_N; i++) {
      const p = fwSeed[i];
      const delay = (p.b % 6) * 0.35;
      const lt = t - delay;
      const ang = p.b * 2.39996;
      const cx = Math.cos(ang) * 70;
      const cz = PITCH_MID + Math.sin(ang) * 74;
      const cy = 27 + (p.b % 3) * 5;
      if (lt < 0 || lt > 2) {
        fwPos[i * 3 + 1] = -500;
        continue;
      }
      const d = p.sp * (1 - Math.exp(-lt * 2.2));
      fwPos[i * 3] = cx + p.dx * d;
      fwPos[i * 3 + 1] = cy + p.dy * d - 4.9 * lt * lt * 0.35;
      fwPos[i * 3 + 2] = cz + p.dz * d;
      const fade = Math.max(0, 1 - lt / 2);
      fwCol[i * 3] = p.c.r * fade;
      fwCol[i * 3 + 1] = p.c.g * fade;
      fwCol[i * 3 + 2] = p.c.b * fade;
    }
    fwGeo.attributes.position.needsUpdate = true;
    fwGeo.attributes.color.needsUpdate = true;
  };

  const stumpSolid = mat("#f1e7cf", 0.5);
  const stumpFade = new THREE.MeshStandardMaterial({ color: "#f1e7cf", roughness: 0.5, transparent: true, opacity: 0.28, depthWrite: false });

  // Camera state
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camReady = false;
  let lastReal = performance.now();
  let flightStart = 0;
  let hadBall = false;
  let prevBallDist = 0;
  let tracking = false;
  let inReplay = false;
  let lastSize = "";

  const ensureStadium = (s: SceneState) => {
    const key = `${s.groundId}|${s.time}|${s.pitch}`;
    if (key === stadiumKey && stadium) return;
    if (stadium) {
      scene3.remove(stadium.group);
      stadium.dispose();
    }
    stadium = buildStadium(s.groundId, s.time, s.pitch);
    stadiumKey = key;
    scene3.add(stadium.group);
    const hor = new THREE.Color(s.time === "night" ? "#0c1630" : s.time === "dusk" ? "#c98a6a" : s.time === "overcast" ? "#b9bfc6" : "#cfe2f1");
    scene3.fog = new THREE.Fog(hor, 220, 900);
    ballMat.color.set(stadium.ballColor);
    ballMat.emissive.set(stadium.ballColor === "#b3171d" ? "#2a0000" : "#3a3a3a");
  };

  const ensureKits = (s: SceneState) => {
    const bk = `${s.battingKit.primary}|${s.battingKit.secondary}`;
    if (bk !== kitKey.bat) {
      for (const h of [striker, nonStriker]) if (h) dyn.remove(h.root);
      const bt = s.battingKit;
      striker = new Human({ shirt: bt.primary, trousers: bt.primary, trim: bt.secondary, skin: SKIN[1], headwear: "helmet", headColor: "#14203a", pads: true, gloves: true, number: 18 });
      nonStriker = new Human({ shirt: bt.primary, trousers: bt.primary, trim: bt.secondary, skin: SKIN[3], headwear: "helmet", headColor: "#14203a", pads: true, gloves: true, number: 45 });
      dyn.add(striker.root, nonStriker.root);
      kitKey.bat = bk;
    }
    const fk = `${s.fieldingKit.primary}|${s.fieldingKit.secondary}`;
    if (fk !== kitKey.field) {
      for (const h of fielders.values()) dyn.remove(h.root);
      fielders.clear();
      if (bowler) dyn.remove(bowler.root);
      bowler = new Human({ shirt: s.fieldingKit.primary, trousers: s.fieldingKit.primary, trim: s.fieldingKit.secondary, skin: SKIN[2], headwear: "none", headColor: s.fieldingKit.secondary, number: 93 });
      dyn.add(bowler.root);
      kitKey.field = fk;
    }
    const seen = new Set<string>();
    for (const f of s.fielders) {
      seen.add(f.id);
      if (!fielders.has(f.id)) {
        const keeper = f.role === "keeper";
        const h = new Human({
          shirt: s.fieldingKit.primary,
          trousers: s.fieldingKit.primary,
          skin: SKIN[hash(f.id) % SKIN.length],
          headwear: keeper ? "helmet" : "cap",
          headColor: keeper ? "#14203a" : s.fieldingKit.secondary,
          pads: keeper,
          gloves: keeper,
          trim: s.fieldingKit.secondary,
          number: 1 + (hash(f.id) % 98),
        });
        fielders.set(f.id, h);
        dyn.add(h.root);
      }
    }
    for (const [id, h] of fielders) {
      if (!seen.has(id)) {
        dyn.remove(h.root);
        fielders.delete(id);
      }
    }
  };

  /** Bat keyframe for this moment (game coords). */
  const batKF = (s: SceneState): { kf: KF; foot: number } => {
    const b = s.batter;
    if (b.kind === "shot") {
      const k = SHOT_BAT[b.shot];
      const t = (s.now - b.start) / 1000;
      if (t < 0.11) return { kf: blendKF(BACKLIFT, k.c, t / 0.11), foot: k.foot * ease(t / 0.11) };
      return { kf: blendKF(k.c, k.f, (t - 0.11) / 0.34), foot: k.foot };
    }
    if (b.kind === "out") return { kf: blendKF(STANCE, OUT_KF, (s.now - b.start) / 500), foot: 0 };
    if (b.kind === "celebrate") return { kf: blendKF(STANCE, CELEB, (s.now - b.start) / 500), foot: 0 };
    if (s.ball && s.camera === "broadcast" && flightStart) return { kf: blendKF(STANCE, BACKLIFT, (s.now - flightStart) / 260), foot: 0 };
    return { kf: STANCE, foot: 0 };
  };

  const _down = new THREE.Vector3(0, -1, 0);
  const placeBat = (kf: KF) => {
    bat.group.position.copy(T(kf.h[0], kf.h[1], kf.h[2]));
    const d = T(kf.d[0], kf.d[1], kf.d[2]).normalize();
    bat.group.quaternion.setFromUnitVectors(_down, d);
  };

  const toLocal = (h: Human, p: THREE.Vector3): J => {
    const v = h.root.worldToLocal(p.clone());
    return [v.x, v.y, v.z];
  };

  /** Batter body whose hands hold the bat where the keyframe puts it. */
  const poseBatter = (h: Human, kf: KF, foot: number, crouch = 0.25) => {
    h.place(STRIKER.x, STRIKER.y, -1, 0);
    h.root.updateMatrixWorld(true);
    const j = standing(crouch);
    // feet along the crease line (local x = towards the bowler)
    j.lFt = [-0.26 - Math.max(0, -foot) * 0.18, 0.06, 0.02];
    j.rFt = [0.24 + Math.max(0, foot) * 0.38, 0.06, 0.04];
    j.lKn = [-0.22, 0.5, 0.12];
    j.rKn = [0.2 + Math.max(0, foot) * 0.25, 0.5, 0.14];
    const top = T(kf.h[0], kf.h[1], kf.h[2]);
    const d = T(kf.d[0], kf.d[1], kf.d[2]).normalize();
    const low = top.clone().addScaledVector(d, 0.12);
    j.lHa = toLocal(h, top);
    j.rHa = toLocal(h, low);
    j.lEl = [(j.lSh[0] + j.lHa[0]) / 2, (j.lSh[1] + j.lHa[1]) / 2 - 0.06, (j.lSh[2] + j.lHa[2]) / 2];
    j.rEl = [(j.rSh[0] + j.rHa[0]) / 2, (j.rSh[1] + j.rHa[1]) / 2 - 0.06, (j.rSh[2] + j.rHa[2]) / 2];
    h.pose(j);
  };

  const runnerPose = (h: Human, x: number, y: number, dir: number, moving: boolean, now: number, carryBat: boolean) => {
    h.place(x, y, 0, dir);
    const j = moving ? running(now * 0.013 + x, 1) : standing(0.05);
    h.pose(j);
    if (carryBat) {
      h.root.updateMatrixWorld(true);
      const hand = h.root.localToWorld(new THREE.Vector3(...j.rHa));
      bat.group.position.copy(hand);
      bat.group.quaternion.setFromUnitVectors(_down, new THREE.Vector3(0, -0.55, dir).normalize());
    }
  };

  const fovFor = (vfov169: number, aspect: number) => {
    // keep the horizontal field of view of a 16:9 screen on narrower ones
    const h = 2 * Math.atan(Math.tan((vfov169 * Math.PI) / 360) * (16 / 9));
    const v = (2 * Math.atan(Math.tan(h / 2) / aspect) * 180) / Math.PI;
    return Math.min(aspect < 1 ? 82 : 70, Math.max(vfov169, v));
  };

  return {
    draw(s, W, H, dpr) {
      if (W < 2 || H < 2) return;
      const realNow = performance.now();
      const dt = Math.min(0.1, (realNow - lastReal) / 1000);
      lastReal = realNow;
      const size = `${W}x${H}@${dpr}`;
      if (size !== lastSize) {
        gl.setPixelRatio(Math.min(dpr, 1.75));
        gl.setSize(W, H, false);
        overlay.width = Math.round(W * dpr);
        overlay.height = Math.round(H * dpr);
        lastSize = size;
      }
      ensureStadium(s);
      ensureKits(s);
      const view = getView();
      const now = s.now;
      const aerial = s.camera === "aerial" && s.aerial ? s.aerial : null;
      const play: FieldPlay | null = aerial?.play ?? null;
      const pt = aerial?.t ?? 0;

      // ---- ball ----
      let bp: THREE.Vector3 | null = null;
      if (play) {
        let b = playBallAt(play, pt);
        const caught = play.catchAttempt && pt >= play.catchAttempt.t ? play.catchAttempt : null;
        if (caught?.caught && play.chaser && play.chaser.id === caught.fielderId && !(play.throw && pt >= play.throw.start)) b = { x: play.chaser.to.x, y: play.chaser.to.y, z: 1.3 };
        bp = T(b.x, b.y, b.z);
      } else if (s.ball && s.ball.visible) {
        bp = T(s.ball.x, s.ball.y, s.ball.z);
      }
      if (s.ball && !hadBall) flightStart = now;
      hadBall = Boolean(s.ball);

      // ---- bowler ----
      const spin = s.bowler.style === "offspin" || s.bowler.style === "legspin";
      const bx = spin ? -0.18 : -0.31;
      if (bowler) {
        const r = s.bowler.runUp;
        const L = spin ? 7 : 17;
        const ft = s.bowler.followThrough;
        let y = 19.1 + (1 - r) * L - ft * 3;
        let j: Joints;
        if (r < 0.84) j = running(y * 2.4, spin ? 0.55 : 1);
        else if (r < 1) j = bowling(((r - 0.84) / 0.16) * 0.62);
        else j = ft < 0.35 ? bowling(0.62 + (ft / 0.35) * 0.38) : running(y * 2.4, Math.max(0.2, 1 - ft));
        if (play || s.camera === "aerial") {
          y = 15.5;
          j = standing(0);
        }
        bowler.place(bx, y, 0, -1);
        bowler.pose(j);
        bowler.setVisible(true);
        // the ball sits in the bowling hand until release
        if (!bp && r > 0 && r < 1 && !play) {
          bowler.root.updateMatrixWorld(true);
          bp = bowler.root.localToWorld(new THREE.Vector3(...j.rHa));
        }
      }

      // ---- batters ----
      const { kf, foot } = batKF(s);
      const hideStriker = view === "pov" && !play;
      if (striker && nonStriker) {
        if (play) {
          const rp = aerial?.runnerProgress ?? 0;
          const runs = Math.floor(rp);
          const frac = rp - runs;
          const yAt = (startAtStriker: boolean) => {
            const atStriker = runs % 2 === 0 ? startAtStriker : !startAtStriker;
            const from = atStriker ? 0.9 : PITCH_LENGTH - 0.9;
            const to = atStriker ? PITCH_LENGTH - 0.9 : 0.9;
            return from + (to - from) * ease(frac);
          };
          const moving = frac > 0.01 && frac < 0.99;
          const sDir = runs % 2 === 0 ? 1 : -1;
          striker.setVisible(true);
          runnerPose(striker, 0.75, yAt(true), moving ? sDir : -1, moving, now, true);
          runnerPose(nonStriker, -0.75, yAt(false), moving ? -sDir : -1, moving, now, false);
        } else {
          striker.setVisible(!hideStriker);
          poseBatter(striker, kf, foot);
          placeBat(kf);
          const backUp = Math.max(0, s.bowler.runUp - 0.7) * 4 + s.bowler.followThrough * 1.2;
          nonStriker.place(NON_STRIKER.x, NON_STRIKER.y - backUp, 0, -1);
          nonStriker.pose(backUp > 0.3 && s.bowler.followThrough < 0.9 ? running(now * 0.01, 0.35) : standing(0.05));
        }
      }

      // ---- umpires ----
      const sig = s.umpireSignal;
      umpire.place(0.35, 22.3, 0, -1);
      umpire.pose(umpireSignal(sig ? sig.kind : null, sig ? (now - sig.start) / 1000 : 0));
      legUmpire.place(24, 1.2, -1, 0);
      legUmpire.pose(standing(0.08));

      // ---- fielders ----
      const caughtBy = play?.catchAttempt && pt >= play.catchAttempt.t && play.catchAttempt.caught ? play.catchAttempt.fielderId : null;
      const ready = s.bowler.runUp > 0.75 && !play;
      for (const f of s.fielders) {
        const h = fielders.get(f.id);
        if (!h) continue;
        // in the batter's view the keeper and slips stand where the camera is
        h.setVisible(!(view === "pov" && !play && f.y < -0.5 && Math.abs(f.x) < 4));
        if (play) {
          const p = fielderPos(play, f, pt);
          h.place(p.x, p.y, Math.cos(p.heading), Math.sin(p.heading));
          if (p.dive) {
            h.tilt(1.25, 0.6);
            h.pose(handsUp());
          } else {
            h.tilt(0, 0);
            h.pose(caughtBy === f.id && pt - (play.catchAttempt?.t ?? 0) < 1.6 ? handsUp() : p.moving ? running(now * 0.013 + hash(f.id), 1) : standing(0.15));
          }
        } else {
          h.tilt(0, 0);
          h.place(f.x, f.y, -f.x, STRIKER.y - f.y);
          h.pose(standing(f.role === "keeper" ? (ready || s.ball ? 0.8 : 0.3) : ready || s.ball ? 0.3 : 0.05));
        }
      }

      // ---- stumps ----
      if (stadium) {
        const br = s.stumpsBroken && s.stumpsBroken.end === "striker" ? s.stumpsBroken : null;
        const k = br ? Math.min(1.2, (now - br.start) / 1000) : 0;
        const fade = view === "pov" && !play && !br;
        stumpFade.opacity = 0.28;
        for (const m of [...stadium.strikerStumps, ...stadium.strikerBails]) m.material = fade ? stumpFade : stumpSolid;
        stadium.strikerStumps.forEach((m, i) => {
          const base = m.userData.base as { p: THREE.Vector3; r: THREE.Euler };
          m.position.copy(base.p);
          m.rotation.copy(base.r);
          if (br) {
            m.rotation.x = -(0.35 + i * 0.12) * ease(k * 2);
            m.rotation.z = (i - 1) * 0.25 * ease(k * 2);
          }
        });
        stadium.strikerBails.forEach((m, i) => {
          const base = m.userData.base as { p: THREE.Vector3; r: THREE.Euler };
          m.position.copy(base.p);
          m.rotation.copy(base.r);
          if (br) {
            const t = Math.min(k, 0.9);
            m.position.x += (i ? 1 : -1) * 1.4 * t;
            m.position.z -= 2.2 * t;
            m.position.y = Math.max(0.02, base.p.y + 3.2 * t - 4.9 * t * t);
            m.rotation.x += t * 14;
          }
        });
        const ex = s.crowdExcitement;
        stadium.fans.time.value = now / 1000;
        stadium.fans.excite.value = ex;
        // a Mexican wave rolls round the ground now and then between balls
        const cyc = (now / 1000) % 45;
        const wantWave = ex < 0.1 && cyc > 30 ? Math.min(1, (cyc - 30) / 2, (45 - cyc) / 2) : 0;
        stadium.fans.wave.value += (wantWave - stadium.fans.wave.value) * Math.min(1, dt * 3);
        // fireworks over the stands for a six
        updateFireworks(s.flash && s.flash.text === "SIX" ? s.flash.start : -1, now);
        for (const c of stadium.crowd) c.offset.y = ex > 0.05 ? Math.abs(Math.sin(now * 0.018)) * 0.03 * ex : 0;
      }

      // ---- ball visuals ----
      ball.visible = Boolean(bp);
      ballShadow.visible = Boolean(bp);
      if (bp) {
        ball.position.copy(bp);
        const dist = cam.position.distanceTo(bp);
        ball.scale.setScalar(Math.max(1, dist * 0.02));
        ballShadow.position.set(bp.x, 0.015, bp.z);
        ballShadow.scale.setScalar(Math.max(0.6, 1 + bp.y * 0.3) * Math.max(1, dist * 0.02));
        (ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 0.5 - bp.y * 0.05);
      }
      const tr = s.ballTrail;
      const pos = trailGeo.getAttribute("position") as THREE.BufferAttribute;
      const n = Math.min(40, tr.length);
      for (let i = 0; i < n; i++) {
        const p = tr[tr.length - n + i];
        pos.setXYZ(i, p.x, p.z, p.y);
      }
      pos.needsUpdate = true;
      trailGeo.setDrawRange(0, n);
      trail.visible = n > 1 && !play;

      // timing ring, bounce marker, aim marker
      ring.visible = Boolean(s.timingRing);
      if (s.timingRing) {
        const r = s.timingRing;
        ring.position.copy(T(r.x, r.y, r.z));
        ring.quaternion.copy(cam.quaternion);
        const a = Math.abs(r.t);
        ring.scale.setScalar(0.14 + a * 0.55);
        ringMat.color.set(a < 0.14 ? "#f5c542" : "#ffffff");
        ringMat.opacity = r.style === "minimal" ? 0.5 : 0.9;
      }
      bounce.visible = Boolean(s.bounceMarker);
      if (s.bounceMarker) {
        bounce.position.set(s.bounceMarker.x, 0.02, s.bounceMarker.y);
        bounceMat.opacity = 0.55 + Math.sin(now * 0.012) * 0.25;
      }
      aim.visible = Boolean(s.aimMarker);
      if (s.aimMarker) aim.position.set(s.aimMarker.x, 0.022, s.aimMarker.y);

      // ---- camera ----
      const aspect = W / H;
      let wantPos: THREE.Vector3;
      let wantLook: THREE.Vector3;
      let vfov = 45;
      let rate = 9;
      // follow the ball once it is struck away (or passes the batter)
      const ballDist = bp ? Math.hypot(bp.x - STRIKER.x, bp.z - STRIKER.y) : 0;
      if (!bp || !s.ball) tracking = false;
      else if (s.batter.kind === "shot" && ballDist > prevBallDist + 0.02 && bp.z < 17 && (now - s.batter.start) > 60) tracking = true;
      prevBallDist = ballDist;

      const rp = s.replay;
      // cut (don't swoop) into and out of a replay
      if ((rp !== undefined) !== inReplay) {
        inReplay = rp !== undefined;
        camReady = false;
        tracking = false;
      }
      if (rp !== undefined) {
        // action replay: a low TV camera square of the wicket, then it swings round to chase the ball
        if ((play || tracking) && bp) {
          wantPos = T(-5.5, -3.2, 1.35);
          wantLook = bp.clone();
          wantLook.y = Math.min(wantLook.y, 9);
          vfov = 38;
          rate = 5;
        } else if (aspect < 1) {
          // upright phones: closer in, so the batter fills the narrow frame
          wantPos = T(STRIKER.x - 4.6, STRIKER.y + 3.4, 1.35);
          wantLook = T(STRIKER.x + 0.1, STRIKER.y + 0.5, 1.0);
          vfov = 34;
          rate = 4;
        } else {
          wantPos = T(-7.2, 5.4, 1.45);
          wantLook = bp && bp.z < 9 ? bp.clone().lerp(T(0, 0.4, 1.0), 0.5) : T(0, 2.2, 1.0);
          vfov = 34;
          rate = 4;
        }
      } else if (play && bp) {
        const far = Math.hypot(bp.x, bp.z - 2);
        wantPos = T(bp.x * 0.42, Math.min(bp.z * 0.42 - 15, -6), 17 + far * 0.18);
        wantLook = bp.clone();
        wantLook.y = Math.min(wantLook.y, 6);
        vfov = 46;
        rate = 3.2;
      } else if (view === "behind") {
        // broadcast batting camera: behind and above the batter, the whole pitch and bowler in view
        wantPos = T(0.85, -7.4, 3.7);
        // upright phones: aim nearer the batter so they sit above the controls
        wantLook = tracking && bp ? bp.clone() : aspect < 1 ? T(0, 4.2, -0.6) : T(0, 8.6, 0.2);
        vfov = 33;
        rate = tracking ? 6 : 8;
      } else if (view === "pov") {
        const lean = foot * 0.18;
        wantPos = T(0.18, -1.25 + lean, 1.72 - Math.abs(foot) * 0.06);
        wantLook = tracking && bp ? bp.clone() : T(-0.04, 9.5, 0);
        vfov = 50;
        rate = tracking ? 7 : 8;
      } else if (view === "bowler") {
        // high behind the bowler's arm, looking over the umpire's head
        wantPos = T(-0.25, 30, 4.7);
        wantLook = tracking && bp ? bp.clone() : T(0, 2.5, 0.4);
        vfov = 22;
      } else {
        wantPos = T(0, 52, 6.5);
        wantLook = tracking && bp ? bp.clone() : T(0, 0, 1.2);
        vfov = 11.5;
      }
      const k = camReady ? 1 - Math.exp(-dt * rate) : 1;
      camPos.lerp(wantPos, k);
      camLook.lerp(wantLook, camReady ? 1 - Math.exp(-dt * (tracking || play ? 6 : rate)) : 1);
      camReady = true;
      cam.position.copy(camPos);
      if (s.shake > 0) {
        const m = s.shake * 0.04;
        cam.position.x += (Math.random() - 0.5) * m;
        cam.position.y += (Math.random() - 0.5) * m;
      }
      cam.lookAt(camLook);
      const fv = fovFor(vfov, aspect);
      if (Math.abs(cam.fov - fv) > 0.01 || Math.abs(cam.aspect - aspect) > 0.001) {
        cam.fov = fv;
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
      }
      if (stadium) {
        // keep the shadow map centred on the action
        const c = play && bp ? bp : T(0, PITCH_MID, 0);
        stadium.sun.target.position.set(c.x, 0, c.z);
        stadium.sun.position.set(c.x + 40, 70, c.z - 30);
      }

      gl.render(scene3, cam);

      // ---- overlay ----
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      octx.clearRect(0, 0, W, H);
      if (view === "pov" && !play && s.replay === undefined) {
        // helmet peak and a soft vignette: you are wearing the lid
        const peak = octx.createLinearGradient(0, 0, 0, H * 0.12);
        peak.addColorStop(0, "rgba(6,10,20,0.55)");
        peak.addColorStop(1, "rgba(6,10,20,0)");
        octx.fillStyle = peak;
        octx.fillRect(0, 0, W, H * 0.12);
        const vg = octx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.45, W / 2, H * 0.55, Math.max(W, H) * 0.8);
        vg.addColorStop(0, "rgba(0,0,0,0)");
        vg.addColorStop(1, "rgba(0,0,0,0.38)");
        octx.fillStyle = vg;
        octx.fillRect(0, 0, W, H);
      }
      if (!display) display = cssFont("--font-display", "Impact, sans-serif");
      drawFlash(octx, W, H, s.flash, now, display);
      if (s.replay !== undefined) drawReplayFrame(octx, W, H, s.replay, display);
      if (s.flash && (s.flash.text === "SIX" || s.time === "night")) drawSparks(octx, W, H, s.flash, now);
    },
    dispose() {
      offModels();
      envTex.dispose();
      stadium?.dispose();
      gl.dispose();
      overlay.remove();
    },
  };
}

