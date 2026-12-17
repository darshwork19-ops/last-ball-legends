// Skinned cricketers modelled in Blender (tools/blender/build_players.py -> public/models/players.glb).
// The game still animates people as joint points; this file turns those points into bone rotations,
// so every existing pose (stance, run, bowl, dive, umpire signals) drives the new model.
// Made by Darsh Shah and Vion Dsouza.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { HumanOpts, Joints } from "./people";

export const PLAYER_MODEL_URL = "/models/players.glb";

let template: THREE.Group | null = null;
let loading: Promise<THREE.Group | null> | null = null;
const listeners = new Set<() => void>();

/** Start loading the player models (safe to call many times). */
export function loadPlayerModels(): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!loading) {
    loading = new GLTFLoader()
      .loadAsync(PLAYER_MODEL_URL)
      .then((g) => {
        template = g.scene;
        template.updateMatrixWorld(true);
        listeners.forEach((f) => f());
        return template;
      })
      .catch(() => null);
  }
  return loading;
}

export function playerModelsReady(): boolean {
  return template !== null;
}

/** Call back once the models arrive (immediately if they already have). Returns an unsubscribe. */
export function onPlayerModels(f: () => void): () => void {
  if (template) {
    f();
    return () => {};
  }
  listeners.add(f);
  void loadPlayerModels();
  return () => listeners.delete(f);
}

// ---------- materials, shared between players with the same kit ----------
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function kitMat(base: THREE.MeshStandardMaterial, color: string | null, rough?: number): THREE.MeshStandardMaterial {
  const k = `${base.name}|${color ?? ""}|${rough ?? ""}`;
  let m = matCache.get(k);
  if (!m) {
    m = base.clone();
    if (color) m.color.set(color);
    if (rough !== undefined) m.roughness = rough;
    m.userData.shared = true;
    matCache.set(k, m);
  }
  return m;
}

const backCache = new Map<string, THREE.MeshStandardMaterial>();
function backMat(shirt: string, ink: string, n: number, tag: string): THREE.MeshStandardMaterial {
  const k = `${shirt}|${ink}|${n}|${tag}`;
  let m = backCache.get(k);
  if (m) return m;
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const c = cv.getContext("2d")!;
  c.clearRect(0, 0, 128, 128);
  c.fillStyle = ink;
  c.textAlign = "center";
  c.font = "bold 20px Arial, sans-serif";
  c.fillText(tag, 64, 26);
  c.font = "bold 78px Arial, sans-serif";
  c.fillText(String(n), 64, 106);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  m.userData.shared = true;
  backCache.set(k, m);
  return m;
}

function darken(hex: string, k: number): string {
  return "#" + new THREE.Color(hex).multiplyScalar(k).getHexString();
}

function inkFor(hex: string): string {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const l = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 150 ? "#111418" : "#ffffff";
}

// ---------- the rig ----------
type BoneName =
  | "hips" | "spine" | "chest" | "neck" | "head"
  | "shoulderL" | "upperarmL" | "forearmL" | "handL"
  | "shoulderR" | "upperarmR" | "forearmR" | "handR"
  | "thighL" | "shinL" | "footL" | "thighR" | "shinR" | "footR";
const ORDER: BoneName[] = [
  "hips", "spine", "chest", "neck", "head",
  "shoulderL", "upperarmL", "forearmL", "handL",
  "shoulderR", "upperarmR", "forearmR", "handR",
  "thighL", "shinL", "footL", "thighR", "shinR", "footR",
];
const clean = (n: string) => n.replace(/[.\s]/g, "");

interface Rest {
  pos: THREE.Vector3; // model space
  quat: THREE.Quaternion; // model space
}

const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const m1 = new THREE.Matrix4();

function basisQuat(right: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const y = v1.copy(up).normalize();
  const x = v2.copy(right).addScaledVector(y, -right.dot(y));
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  const z = v3.crossVectors(x, y).normalize();
  m1.makeBasis(x, y, z);
  return out.setFromRotationMatrix(m1);
}

const J = (a: [number, number, number], out = new THREE.Vector3()) => out.set(a[0], a[1], a[2]);

export class RiggedBody {
  object: THREE.Object3D;
  private bones = {} as Record<BoneName, THREE.Bone>;
  private rest = {} as Record<BoneName, Rest>;
  private parentInv = new THREE.Matrix4(); // model space -> hips' parent space
  private wp = {} as Record<BoneName, THREE.Vector3>;
  private wq = {} as Record<BoneName, THREE.Quaternion>;

  constructor(o: HumanOpts) {
    const tpl = template!;
    const obj = cloneSkinned(tpl) as THREE.Group;
    this.object = obj;
    obj.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
    obj.traverse((n) => {
      if ((n as THREE.Bone).isBone) {
        const name = clean(n.name) as BoneName;
        if (ORDER.includes(name)) this.bones[name] = n as THREE.Bone;
      }
    });
    for (const b of ORDER) {
      const bone = this.bones[b];
      const m = new THREE.Matrix4().multiplyMatrices(rootInv, bone.matrixWorld);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      m.decompose(pos, quat, new THREE.Vector3());
      this.rest[b] = { pos, quat };
      this.wp[b] = pos.clone();
      this.wq[b] = quat.clone();
    }
    const hp = this.bones.hips.parent!;
    this.parentInv.multiplyMatrices(rootInv, hp.matrixWorld).invert();

    // Kit: keep what this player wears, pin rigid pieces to their bones
    const keep: Record<string, BoneName | null> = {
      Helmet: o.headwear === "helmet" ? "head" : null,
      Cap: o.headwear === "cap" ? "head" : null,
      SunHat: o.headwear === "hat" ? "head" : null,
      PadL: o.pads ? "shinL" : null,
      PadR: o.pads ? "shinR" : null,
      GloveL: o.gloves ? "handL" : null,
      GloveR: o.gloves ? "handR" : null,
      Bat: null,
    };
    for (const [name, bone] of Object.entries(keep)) {
      const piece = obj.getObjectByName(name);
      if (!piece) continue;
      if (bone) this.bones[bone].attach(piece);
      else piece.removeFromParent();
    }

    // Colours for this team
    const trim = o.trim ?? o.headColor;
    obj.traverse((n) => {
      const mesh = n as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      const swap = (mm: THREE.Material) => {
        const m = mm as THREE.MeshStandardMaterial;
        switch (m.name) {
          case "shirt": return kitMat(m, o.shirt);
          case "trousers": return kitMat(m, o.trousers === o.shirt ? darken(o.trousers, 0.42) : o.trousers);
          case "trim": return kitMat(m, trim);
          case "skin": return kitMat(m, o.skin);
          case "helmet": return kitMat(m, o.headColor);
          case "cap": return kitMat(m, o.headColor);
          case "sunhat": return kitMat(m, o.headColor);
          case "gloveTrim": return kitMat(m, trim);
          default: return kitMat(m, null);
        }
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });

    // Shirt number on the back, carried by the chest bone
    if (o.number !== undefined) {
      const back = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.19), backMat(o.shirt, inkFor(o.shirt), o.number, o.tag ?? ""));
      back.position.set(0, 1.3, -0.117);
      back.rotation.y = Math.PI;
      obj.add(back);
      obj.updateMatrixWorld(true);
      this.bones.chest.attach(back);
    }
  }

  pose(j: Joints) {
    const R = this.rest;
    const wp = this.wp;
    const wq = this.wq;
    const pelvis = J(j.pelvis, new THREE.Vector3());
    const neck = J(j.neck, new THREE.Vector3());
    const head = J(j.head, new THREE.Vector3());
    const lSh = J(j.lSh, new THREE.Vector3());
    const rSh = J(j.rSh, new THREE.Vector3());
    const right = new THREE.Vector3().subVectors(rSh, lSh);
    const spineDir = new THREE.Vector3().subVectors(neck, pelvis);
    const spineLen = spineDir.length();
    spineDir.normalize();

    // torso
    const chestQ = basisQuat(right, spineDir, new THREE.Quaternion());
    const hipRight = new THREE.Vector3(j.rHip[0] - j.lHip[0], j.rHip[1] - j.lHip[1], j.rHip[2] - j.lHip[2]);
    const hipUp = new THREE.Vector3().copy(UP).lerp(spineDir, 0.45);
    const hipsQ = basisQuat(hipRight, hipUp, new THREE.Quaternion());
    wp.hips.copy(pelvis);
    wq.hips.copy(hipsQ).multiply(R.hips.quat);
    wp.spine.copy(pelvis).addScaledVector(spineDir, spineLen * (0.15 / 0.55));
    wq.spine.copy(hipsQ).slerp(chestQ, 0.5).multiply(R.spine.quat);
    wp.chest.copy(pelvis).addScaledVector(spineDir, spineLen * (0.33 / 0.55));
    wq.chest.copy(chestQ).multiply(R.chest.quat);

    // neck and head
    const neckDir = new THREE.Vector3().subVectors(head, neck).normalize();
    const headQ = basisQuat(right, neckDir, new THREE.Quaternion());
    wp.neck.copy(neck);
    wq.neck.copy(chestQ).slerp(headQ, 0.5).multiply(R.neck.quat);
    wp.head.copy(neck).addScaledVector(neckDir, 0.1);
    wq.head.copy(headQ).multiply(R.head.quat);

    // arms: clavicle from the chest, then aim each segment at the next joint
    const chestP = wp.chest;
    const arm = (s: "L" | "R", sh: THREE.Vector3, el: [number, number, number], ha: [number, number, number]) => {
      const cl = `shoulder${s}` as BoneName;
      const up = `upperarm${s}` as BoneName;
      const fo = `forearm${s}` as BoneName;
      const hb = `hand${s}` as BoneName;
      wp[cl].copy(R[cl].pos).sub(R.chest.pos).applyQuaternion(chestQ).add(chestP);
      this.aim(cl, q1.copy(chestQ).multiply(R[cl].quat), sh);
      const elbow = J(el);
      const hand = J(ha);
      const fdir = new THREE.Vector3().subVectors(hand, elbow).normalize();
      const wrist = hand.clone().addScaledVector(fdir, -0.045);
      wp[up].copy(sh);
      this.aim(up, q1.copy(wq[cl]).multiply(q1.clone().copy(R[cl].quat).invert()).multiply(R[up].quat), elbow);
      wp[fo].copy(elbow);
      this.aim(fo, q1.copy(wq[up]).multiply(q1.clone().copy(R[up].quat).invert()).multiply(R[fo].quat), wrist);
      wp[hb].copy(wrist);
      wq[hb].copy(wq[fo]).multiply(q1.copy(R[fo].quat).invert()).multiply(R[hb].quat);
    };
    arm("L", lSh, j.lEl, j.lHa);
    arm("R", rSh, j.rEl, j.rHa);

    // legs
    const yaw = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-hipRight.z, hipRight.x));
    const leg = (s: "L" | "R", hip: [number, number, number], kn: [number, number, number], ft: [number, number, number]) => {
      const th = `thigh${s}` as BoneName;
      const sn = `shin${s}` as BoneName;
      const fb = `foot${s}` as BoneName;
      const knee = J(kn);
      const ankle = J(ft).add(new THREE.Vector3(0, 0.025, 0));
      wp[th].copy(J(hip));
      this.aim(th, q1.copy(hipsQ).multiply(R[th].quat), knee);
      wp[sn].copy(knee);
      this.aim(sn, q1.copy(wq[th]).multiply(q1.clone().copy(R[th].quat).invert()).multiply(R[sn].quat), ankle);
      wp[fb].copy(ankle);
      wq[fb].copy(yaw).multiply(R[fb].quat);
    };
    leg("L", j.lHip, j.lKn, j.lFt);
    leg("R", j.rHip, j.rKn, j.rFt);

    // model space -> each bone's local transform
    for (const b of ORDER) {
      const bone = this.bones[b];
      if (b === "hips") {
        m1.compose(wp.hips, wq.hips, new THREE.Vector3(1, 1, 1)).premultiply(this.parentInv);
        m1.decompose(bone.position, bone.quaternion, v1);
        continue;
      }
      const p = this.parentOf(b);
      const inv = q1.copy(wq[p]).invert();
      bone.quaternion.copy(inv).multiply(wq[b]);
      bone.position.copy(wp[b]).sub(wp[p]).applyQuaternion(inv);
    }
  }

  /** Rotate a bone (starting from orientation `base`) so its length points at `target`. */
  private aim(b: BoneName, base: THREE.Quaternion, target: THREE.Vector3) {
    const cur = new THREE.Vector3(0, 1, 0).applyQuaternion(base);
    const want = new THREE.Vector3().subVectors(target, this.wp[b]);
    if (want.lengthSq() < 1e-8) {
      this.wq[b].copy(base);
      return;
    }
    want.normalize();
    this.wq[b].setFromUnitVectors(cur, want).multiply(base);
  }

  private parentOf(b: BoneName): BoneName {
    switch (b) {
      case "spine": return "hips";
      case "chest": return "spine";
      case "neck": return "chest";
      case "head": return "neck";
      case "shoulderL": case "shoulderR": return "chest";
      case "upperarmL": return "shoulderL";
      case "upperarmR": return "shoulderR";
      case "forearmL": return "upperarmL";
      case "forearmR": return "upperarmR";
      case "handL": return "forearmL";
      case "handR": return "forearmR";
      case "thighL": case "thighR": return "hips";
      case "shinL": return "thighL";
      case "shinR": return "thighR";
      case "footL": return "shinL";
      case "footR": return "shinR";
      default: return "hips";
    }
  }
}

/** The Blender bat, or null before the models load. Handle top at the origin, blade hanging down -y. */
export function cloneBat(): THREE.Object3D | null {
  const b = template?.getObjectByName("Bat");
  if (!b) return null;
  const c = b.clone(true);
  c.position.set(0, 0, 0);
  c.quaternion.identity();
  c.scale.set(1, 1, 1);
  c.traverse((n) => {
    if ((n as THREE.Mesh).isMesh) (n as THREE.Mesh).castShadow = true;
  });
  return c;
}
