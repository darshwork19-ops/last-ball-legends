// Low-poly 3D cricketers. Each body is a set of limb meshes placed between joint points every frame,
// so one rig covers standing, running, bowling, diving, batting and umpire signals.
import * as THREE from "three";
import { RiggedBody, cloneBat, playerModelsReady } from "./rig";

export type J = [number, number, number]; // local x (right), y (up), z (forward)

export interface Joints {
  pelvis: J;
  neck: J;
  head: J;
  lSh: J; rSh: J;
  lEl: J; rEl: J;
  lHa: J; rHa: J;
  lHip: J; rHip: J;
  lKn: J; rKn: J;
  lFt: J; rFt: J;
}

export interface HumanOpts {
  shirt: string;
  trousers: string;
  skin: string;
  headwear: "cap" | "helmet" | "hat" | "none";
  headColor: string;
  pads?: boolean;
  gloves?: boolean;
  /** kit trim (collar, shoulder panels) */
  trim?: string;
  /** shirt number and the short team name printed on the back */
  number?: number;
  tag?: string;
}

const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
const TAPER = new THREE.CylinderGeometry(1, 0.78, 1, 16); // chest wider than the waist
const PLATE = new THREE.PlaneGeometry(1.25, 0.62);
const COLLAR = new THREE.TorusGeometry(1, 0.28, 6, 16);

const backCache = new Map<string, THREE.MeshStandardMaterial>();
/** Shirt number and team name for the back of the shirt, drawn once per kit and number. */
function backMat(shirt: string, ink: string, n: number, tag: string): THREE.MeshStandardMaterial {
  const k = `${shirt}|${ink}|${n}|${tag}`;
  let m = backCache.get(k);
  if (m) return m;
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const c = cv.getContext("2d")!;
  c.fillStyle = shirt;
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = ink;
  c.textAlign = "center";
  c.font = "bold 22px Arial, sans-serif";
  c.fillText(tag, 64, 30);
  c.font = "bold 74px Arial, sans-serif";
  c.fillText(String(n), 64, 104);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.75, transparent: false });
  m.userData.shared = true;
  backCache.set(k, m);
  return m;
}

/** Dark or light print, whichever reads on the shirt. */
function inkFor(hex: string): string {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const l = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 150 ? "#111418" : "#ffffff";
}
const SPHERE = new THREE.SphereGeometry(1, 14, 10);
const HALF = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const DISC = new THREE.CylinderGeometry(1, 1, 1, 16);

const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, rough = 0.75): THREE.MeshStandardMaterial {
  const k = `${color}|${rough}`;
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
    m.userData.shared = true;
    matCache.set(k, m);
  }
  return m;
}

const Y = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();

/** Stretch a unit cylinder between two points (local space of its parent). */
export function limb(m: THREE.Mesh, a: J, b: J, r: number) {
  _a.set(a[0], a[1], a[2]);
  _b.set(b[0], b[1], b[2]);
  _d.subVectors(_b, _a);
  const len = Math.max(0.001, _d.length());
  m.position.addVectors(_a, _b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(Y, _d.normalize());
  m.scale.set(r, len, r);
}

export class Human {
  root = new THREE.Group();
  private body = new THREE.Group();
  private rig: RiggedBody | null = null;
  private torso!: THREE.Mesh;
  private hips!: THREE.Mesh;
  private head!: THREE.Mesh;
  private hat!: THREE.Object3D;
  private parts: Record<string, THREE.Mesh> = {};
  private feet: THREE.Mesh[] = [];
  private hands: THREE.Mesh[] = [];
  private joints: Record<string, THREE.Mesh> = {};
  private neck!: THREE.Mesh;
  private collar!: THREE.Mesh;
  private pads = false;

  /** True when this body is the Blender model (false: the simple fallback used until it loads). */
  get rigged() {
    return this.rig !== null;
  }

  constructor(o: HumanOpts) {
    if (playerModelsReady()) {
      this.rig = new RiggedBody(o);
      this.body.add(this.rig.object);
      this.root.add(this.body);
      return;
    }
    this.pads = Boolean(o.pads);
    this.root.add(this.body);
    const shirt = mat(o.shirt);
    const trousers = mat(o.trousers);
    const skin = mat(o.skin, 0.6);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const x = new THREE.Mesh(g, m);
      x.castShadow = true;
      this.body.add(x);
      return x;
    };
    this.torso = mk(TAPER, shirt);
    this.hips = mk(CYL, trousers);
    this.head = mk(SPHERE, skin);
    this.neck = mk(CYL, skin);
    const trim = mat(o.trim ?? o.headColor);
    this.collar = mk(COLLAR, trim);
    if (o.number !== undefined) {
      const back = new THREE.Mesh(PLATE, backMat(o.shirt, inkFor(o.shirt), o.number, o.tag ?? ""));
      // on the torso's back (its local -z); the torso is scaled per frame, so sizes here are in torso units
      back.position.set(0, 0.12, -1.02);
      back.rotation.y = Math.PI;
      this.torso.add(back);
    }
    // rounded joints so limbs read as one body instead of separate sticks
    for (const n of ["lSh", "rSh"]) {
      this.joints[n] = mk(SPHERE, trim);
      this.joints[n].scale.setScalar(0.068);
    }
    for (const n of ["lEl", "rEl"]) {
      this.joints[n] = mk(SPHERE, skin);
      this.joints[n].scale.setScalar(0.043);
    }
    for (const n of ["lKn", "rKn"]) {
      this.joints[n] = mk(SPHERE, o.pads ? mat("#f4f4f0", 0.6) : trousers);
      this.joints[n].scale.setScalar(o.pads ? 0.085 : 0.066);
    }
    for (const n of ["lUp", "rUp"]) this.parts[n] = mk(CYL, shirt);
    for (const n of ["lLo", "rLo"]) this.parts[n] = mk(CYL, skin);
    for (const n of ["lTh", "rTh"]) this.parts[n] = mk(CYL, trousers);
    for (const n of ["lSn", "rSn"]) this.parts[n] = mk(CYL, o.pads ? mat("#f4f4f0", 0.6) : trousers);
    for (let i = 0; i < 2; i++) {
      const f = mk(BOX, mat("#f2f2f2", 0.5));
      f.scale.set(0.1, 0.07, 0.26);
      const sole = new THREE.Mesh(BOX, mat("#2b2f36", 0.9));
      sole.scale.set(1.04, 0.3, 1.02);
      sole.position.y = -0.55;
      f.add(sole);
      this.feet.push(f);
      const h = mk(SPHERE, o.gloves ? mat("#f4f4f0", 0.6) : skin);
      h.scale.setScalar(o.gloves ? 0.06 : 0.045);
      this.hands.push(h);
    }
    // Headwear
    const hat = new THREE.Group();
    if (o.headwear === "helmet") {
      const shell = new THREE.Mesh(HALF, mat(o.headColor, 0.35));
      shell.scale.set(0.135, 0.13, 0.14);
      shell.position.y = 0.01;
      const peak = new THREE.Mesh(BOX, mat(o.headColor, 0.35));
      peak.scale.set(0.2, 0.015, 0.08);
      peak.position.set(0, 0.02, 0.13);
      const grille = new THREE.Mesh(BOX, mat("#9aa3ad", 0.3));
      grille.scale.set(0.16, 0.1, 0.01);
      grille.position.set(0, -0.06, 0.14);
      hat.add(shell, peak, grille);
    } else if (o.headwear === "cap") {
      const crown = new THREE.Mesh(HALF, mat(o.headColor));
      crown.scale.set(0.12, 0.09, 0.12);
      crown.position.y = 0.03;
      const peak = new THREE.Mesh(BOX, mat(o.headColor));
      peak.scale.set(0.15, 0.012, 0.11);
      peak.position.set(0, 0.035, 0.13);
      hat.add(crown, peak);
    } else if (o.headwear === "hat") {
      const crown = new THREE.Mesh(DISC, mat(o.headColor));
      crown.scale.set(0.11, 0.1, 0.11);
      crown.position.y = 0.07;
      const brim = new THREE.Mesh(DISC, mat(o.headColor));
      brim.scale.set(0.2, 0.012, 0.2);
      brim.position.y = 0.03;
      hat.add(crown, brim);
    } else {
      const hair = new THREE.Mesh(HALF, mat("#1b1410", 0.9));
      hair.scale.set(0.112, 0.1, 0.118);
      hair.position.y = 0.02;
      hat.add(hair);
    }
    hat.traverse((c) => ((c as THREE.Mesh).isMesh ? ((c as THREE.Mesh).castShadow = true) : null));
    this.hat = hat;
    this.body.add(hat);
  }

  /** Place in world: (x, y) ground position (game coords), heading = facing direction angle in the ground plane. */
  place(x: number, y: number, facingX: number, facingY: number) {
    this.root.position.set(x, 0, y);
    // local +z faces (facingX, facingY) in game coords = (X, Z) in three
    this.root.rotation.set(0, Math.atan2(facingX, facingY), 0);
  }

  setVisible(v: boolean) {
    this.root.visible = v;
  }

  /** Roll the whole body sideways (diving) and lower it. */
  tilt(roll: number, drop: number) {
    this.body.rotation.z = roll;
    this.body.position.y = -drop;
  }

  pose(j: Joints) {
    if (this.rig) {
      this.rig.pose(j);
      return;
    }
    limb(this.torso, j.pelvis, j.neck, 0.155);
    this.torso.scale.x = 0.19;
    this.torso.scale.z = 0.12;
    const hipTop: J = [j.pelvis[0], j.pelvis[1] + 0.06, j.pelvis[2]];
    const hipBot: J = [j.pelvis[0], j.pelvis[1] - 0.1, j.pelvis[2]];
    limb(this.hips, hipBot, hipTop, 0.15);
    this.hips.scale.z = 0.1;
    this.head.position.set(j.head[0], j.head[1], j.head[2]);
    this.head.scale.set(0.1, 0.118, 0.108);
    limb(this.neck, j.neck, [j.head[0], j.head[1] - 0.08, j.head[2]], 0.045);
    this.collar.position.set(j.neck[0], j.neck[1] - 0.01, j.neck[2]);
    this.collar.rotation.x = Math.PI / 2;
    this.collar.scale.setScalar(0.07);
    for (const k of ["lSh", "rSh", "lEl", "rEl", "lKn", "rKn"] as const) this.joints[k].position.set(j[k][0], j[k][1], j[k][2]);
    this.hat.position.set(j.head[0], j.head[1], j.head[2]);
    // face the neck->head tilt: keep it simple, hat follows head position only
    limb(this.parts.lUp, j.lSh, j.lEl, 0.05);
    limb(this.parts.rUp, j.rSh, j.rEl, 0.05);
    limb(this.parts.lLo, j.lEl, j.lHa, 0.04);
    limb(this.parts.rLo, j.rEl, j.rHa, 0.04);
    limb(this.parts.lTh, j.lHip, j.lKn, 0.075);
    limb(this.parts.rTh, j.rHip, j.rKn, 0.075);
    limb(this.parts.lSn, j.lKn, j.lFt, this.pads ? 0.08 : 0.058);
    limb(this.parts.rSn, j.rKn, j.rFt, this.pads ? 0.08 : 0.058);
    this.feet[0].position.set(j.lFt[0], Math.max(0.035, j.lFt[1] - 0.02), j.lFt[2] + 0.07);
    this.feet[1].position.set(j.rFt[0], Math.max(0.035, j.rFt[1] - 0.02), j.rFt[2] + 0.07);
    this.hands[0].position.set(j.lHa[0], j.lHa[1], j.lHa[2]);
    this.hands[1].position.set(j.rHa[0], j.rHa[1], j.rHa[2]);
  }
}

// ---------- poses ----------

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function standing(crouch = 0): Joints {
  const c = crouch;
  const py = 0.95 - c * 0.32;
  return {
    pelvis: [0, py, -c * 0.06],
    neck: [0, py + 0.55 - c * 0.08, c * 0.2],
    head: [0, py + 0.73 - c * 0.08, c * 0.26],
    lSh: [-0.2, py + 0.5 - c * 0.08, c * 0.18], rSh: [0.2, py + 0.5 - c * 0.08, c * 0.18],
    lEl: [-0.25, py + 0.24 - c * 0.05, c * 0.3], rEl: [0.25, py + 0.24 - c * 0.05, c * 0.3],
    lHa: [-0.24 + c * 0.08, py - 0.02 + c * 0.05, 0.05 + c * 0.42], rHa: [0.24 - c * 0.08, py - 0.02 + c * 0.05, 0.05 + c * 0.42],
    lHip: [-0.1, py - 0.03, 0], rHip: [0.1, py - 0.03, 0],
    lKn: [-0.12 - c * 0.08, 0.5 - c * 0.08, 0.03 + c * 0.3], rKn: [0.12 + c * 0.08, 0.5 - c * 0.08, 0.03 + c * 0.3],
    lFt: [-0.14 - c * 0.12, 0.06, 0.02], rFt: [0.14 + c * 0.12, 0.06, 0.02],
  };
}

/** Running cycle; phase in radians, speed 0..1 (jog .. sprint). */
export function running(phase: number, speed = 1): Joints {
  const j = standing(0);
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const stride = 0.22 + speed * 0.2;
  const bob = Math.abs(c) * 0.05 * speed;
  for (const k of ["pelvis", "neck", "head", "lSh", "rSh", "lHip", "rHip"] as const) j[k][1] += bob;
  j.neck[2] += 0.08 * speed;
  j.head[2] += 0.12 * speed;
  j.lSh[2] += 0.06 * speed;
  j.rSh[2] += 0.06 * speed;
  j.lFt = [-0.11, 0.07 + Math.max(0, -c) * 0.2 * speed, s * stride * 1.6];
  j.rFt = [0.11, 0.07 + Math.max(0, c) * 0.2 * speed, -s * stride * 1.6];
  j.lKn = [-0.11, 0.52 + bob, s * stride + 0.1];
  j.rKn = [0.11, 0.52 + bob, -s * stride + 0.1];
  j.lHa = [-0.22, 1.0 + bob + Math.max(0, -s) * 0.15, -s * 0.32 + 0.12];
  j.rHa = [0.22, 1.0 + bob + Math.max(0, s) * 0.15, s * 0.32 + 0.12];
  j.lEl = [-0.27, 1.2 + bob, -s * 0.12 - 0.05];
  j.rEl = [0.27, 1.2 + bob, s * 0.12 - 0.05];
  return j;
}

/** Bowling action: k 0 (gather) .. 1 (just after release). Right-arm bowler. */
export function bowling(k: number): Joints {
  const j = standing(0);
  // windmill: right hand travels on a circle around the right shoulder, from behind-low to over the top to in front-low
  const ang = lerp(-2.6, 1.9, Math.min(1, Math.max(0, k))); // 0 = straight up
  const r = 0.62;
  j.rHa = [0.24, j.rSh[1] + Math.cos(ang) * r, Math.sin(ang) * r];
  j.rEl = [0.24, j.rSh[1] + Math.cos(ang) * r * 0.5, Math.sin(ang) * r * 0.5];
  // front arm points at the batter, then pulls down
  const la = lerp(0.3, 2.4, Math.min(1, Math.max(0, k)));
  j.lHa = [-0.2, j.lSh[1] + Math.cos(la) * 0.6, Math.sin(Math.max(0.2, 2.6 - la)) * 0.5];
  j.lEl = [-0.24, j.lSh[1] + Math.cos(la) * 0.3, 0.2];
  // front leg braced, back leg dragging
  j.lFt = [-0.12, 0.06, 0.5];
  j.lKn = [-0.12, 0.52, 0.3];
  j.rFt = [0.12, 0.12, -0.45];
  j.rKn = [0.12, 0.48, -0.15];
  const lean = Math.max(0, k - 0.5) * 0.4;
  j.neck[2] += lean;
  j.head[2] += lean * 1.1;
  j.lSh[2] += lean;
  j.rSh[2] += lean;
  return j;
}

export type Signal = "out" | "four" | "six" | "wide" | "noball";

export function umpireSignal(kind: Signal | null, t: number): Joints {
  const j = standing(0.05);
  j.lHa = [-0.12, 1.0, 0.12];
  j.rHa = [0.12, 1.0, 0.12];
  j.lEl = [-0.24, 1.15, 0.05];
  j.rEl = [0.24, 1.15, 0.05];
  if (!kind) return j;
  const up = Math.min(1, t / 0.35);
  if (kind === "out") {
    j.rHa = [0.22, lerp(1.0, 2.25, up), 0.12];
    j.rEl = [0.24, lerp(1.15, 1.85, up), 0.08];
  } else if (kind === "six") {
    j.rHa = [0.3, lerp(1.0, 2.15, up), 0.05];
    j.lHa = [-0.3, lerp(1.0, 2.15, up), 0.05];
    j.rEl = [0.3, lerp(1.15, 1.8, up), 0];
    j.lEl = [-0.3, lerp(1.15, 1.8, up), 0];
  } else if (kind === "four") {
    const w = Math.sin(t * 9) * 0.35;
    j.rHa = [w, 1.25, 0.45];
    j.rEl = [0.2 + w * 0.4, 1.32, 0.25];
  } else if (kind === "wide") {
    j.rHa = [lerp(0.12, 0.85, up), 1.42, 0];
    j.lHa = [lerp(-0.12, -0.85, up), 1.42, 0];
    j.rEl = [0.5, 1.44, 0];
    j.lEl = [-0.5, 1.44, 0];
  } else if (kind === "noball") {
    j.rHa = [lerp(0.12, 0.85, up), 1.42, 0];
    j.rEl = [0.5, 1.44, 0];
  }
  return j;
}

export function handsUp(): Joints {
  const j = standing(0);
  j.lHa = [-0.16, 2.05, 0.15];
  j.rHa = [0.16, 2.05, 0.15];
  j.lEl = [-0.26, 1.75, 0.08];
  j.rEl = [0.26, 1.75, 0.08];
  return j;
}

// ---------- the bat ----------

/** Swap a bat built by makeBat for the Blender bat once the models have loaded. */
export function upgradeBat(g: THREE.Group): boolean {
  const b = cloneBat();
  if (!b) return false;
  g.clear();
  g.add(b);
  return true;
}

export function makeBat(): { group: THREE.Group; blade: THREE.Object3D } {
  const g = new THREE.Group();
  if (upgradeBat(g)) return { group: g, blade: g };
  const handle = new THREE.Mesh(CYL, mat("#1d1f24", 0.8));
  handle.scale.set(0.017, 0.3, 0.017);
  handle.position.y = -0.15;
  // willow: a touch of self-light so the back of the blade doesn't go muddy in shadow
  const blade = new THREE.Mesh(BOX, new THREE.MeshStandardMaterial({ color: "#ecd9ab", roughness: 0.55, emissive: new THREE.Color("#4a3c22") }));
  blade.scale.set(0.108, 0.56, 0.045);
  blade.position.y = -0.3 - 0.28;
  const grip = new THREE.Mesh(CYL, mat("#c0392b", 0.9));
  grip.scale.set(0.02, 0.2, 0.02);
  grip.position.y = -0.1;
  const sticker = new THREE.Mesh(BOX, mat("#1f4fa8", 0.6));
  sticker.scale.set(0.09, 0.16, 0.002);
  sticker.position.set(0, -0.45, -0.024);
  g.add(handle, grip, blade, sticker);
  g.traverse((c) => ((c as THREE.Mesh).isMesh ? ((c as THREE.Mesh).castShadow = true) : null));
  return { group: g, blade };
}
