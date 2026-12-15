// Camera maths for the two views. World coordinates are described in src/lib/game/types.ts.
import type { Vec3 } from "@/lib/game/types";

export const PITCH_MID_Y = 10.06;
export const NEAR_CLIP = 1.5;

/** Broadcast camera: behind and above the bowler's end, looking down the pitch at the striker. */
export interface BroadcastCam {
  W: number;
  H: number;
  f: number;
  cx: number;
  cy: number;
  pos: Vec3;
  fwd: Vec3; // unit forward
  up: Vec3; // unit up (screen up)
  // right is world +x
}

// Telephoto from well behind the bowler, like a TV broadcast: the striker reads large, the near umpire doesn't fill the screen.
const CAM_POS: Vec3 = { x: 0, y: 52, z: 6.5 };
const CAM_TARGET: Vec3 = { x: 0, y: 0, z: 1.2 };

export function broadcastCam(W: number, H: number): BroadcastCam {
  const portrait = H > W;
  const f = Math.min(H * 4.6, W * 2.6);
  const dy = CAM_TARGET.y - CAM_POS.y;
  const dz = CAM_TARGET.z - CAM_POS.z;
  const len = Math.hypot(dy, dz);
  const fwd = { x: 0, y: dy / len, z: dz / len }; // (0, -a, -b)
  const up = { x: 0, y: fwd.z, z: -fwd.y }; // (0, -b, a): perpendicular, pointing up
  // A point at infinity down the ground (direction (0,-1,0)) lands at cy - f * b / a: put that horizon at a fixed height.
  const horizon = H * (portrait ? 0.2 : 0.2);
  const cy = horizon + f * (fwd.z / fwd.y);
  return { W, H, f, cx: W / 2, cy, pos: CAM_POS, fwd, up };
}

export interface Projected {
  x: number;
  y: number;
  depth: number;
  scale: number; // px per metre at that depth
}

export function project(cam: BroadcastCam, p: Vec3): Projected | null {
  const dx = p.x - cam.pos.x;
  const dy = p.y - cam.pos.y;
  const dz = p.z - cam.pos.z;
  const depth = dy * cam.fwd.y + dz * cam.fwd.z;
  if (depth < NEAR_CLIP) return null;
  const sy = dy * cam.up.y + dz * cam.up.z;
  const scale = cam.f / depth;
  return { x: cam.cx + dx * scale, y: cam.cy - sy * scale, depth, scale };
}

/** Projection without the near clip (for polygons that cross it; caller decides). */
export function projectRaw(cam: BroadcastCam, p: Vec3): Projected {
  const dx = p.x - cam.pos.x;
  const dy = p.y - cam.pos.y;
  const dz = p.z - cam.pos.z;
  const depth = Math.max(0.05, dy * cam.fwd.y + dz * cam.fwd.z);
  const sy = dy * cam.up.y + dz * cam.up.z;
  const scale = cam.f / depth;
  return { x: cam.cx + dx * scale, y: cam.cy - sy * scale, depth, scale };
}

export function depthOf(cam: BroadcastCam, p: { x: number; y: number; z?: number }): number {
  return (p.y - cam.pos.y) * cam.fwd.y + ((p.z ?? 0) - cam.pos.z) * cam.fwd.z;
}

export function horizonY(cam: BroadcastCam): number {
  return cam.cy - cam.f * (cam.fwd.z / cam.fwd.y);
}

/** CSS px -> ground point (z = 0) in world coordinates, or null above the horizon. */
export function unprojectGround(cam: BroadcastCam, px: number, py: number): { x: number; y: number } | null {
  const sx = (px - cam.cx) / cam.f;
  const sy = -(py - cam.cy) / cam.f;
  // ray direction = fwd + sx * right + sy * up
  const dir = { x: sx, y: cam.fwd.y + sy * cam.up.y, z: cam.fwd.z + sy * cam.up.z };
  if (dir.z >= -1e-4) return null;
  const t = -cam.pos.z / dir.z;
  return { x: cam.pos.x + dir.x * t, y: cam.pos.y + dir.y * t };
}

// ---------- aerial camera ----------

export interface AerialCam {
  W: number;
  H: number;
  cx: number; // world x at screen centre
  cy: number; // world y at screen centre
  k: number; // px per metre
}

export function aerialToScreen(cam: AerialCam, x: number, y: number): { x: number; y: number } {
  return { x: cam.W / 2 + (x - cam.cx) * cam.k, y: cam.H / 2 + (y - cam.cy) * cam.k };
}
