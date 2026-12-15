// Public renderer API. See docs/DESIGN.md ("Renderer spec").
import type { SceneState, Vec3 } from "@/lib/game/types";
import { drawAerial, buildAerialLayer, type AerialLayer, type AerialState } from "./aerial";
import { drawBroadcast } from "./broadcast";
import { buildBroadcastLayer, type BroadcastLayer } from "./broadcastStatic";
import { broadcastCam, project, unprojectGround } from "./camera";

export interface Renderer {
  draw(scene: SceneState, cssW: number, cssH: number, dpr: number): void;
  dispose(): void;
}

const MAX_LAYERS = 4;

function cssFont(varName: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

export function createRenderer(canvas: HTMLCanvasElement): Renderer {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const broadcastLayers = new Map<string, BroadcastLayer>();
  const aerialLayers = new Map<string, AerialLayer>();
  const aerialState: AerialState = { cam: null, play: "", lastT: 0, lastNow: 0 };
  let display = "";
  let body = "";

  const remember = <T,>(map: Map<string, T>, key: string, make: () => T): T => {
    let v = map.get(key);
    if (v) {
      map.delete(key);
      map.set(key, v); // most recent last
      return v;
    }
    v = make();
    map.set(key, v);
    while (map.size > MAX_LAYERS) map.delete(map.keys().next().value as string);
    return v;
  };

  return {
    draw(scene, W, H, dpr) {
      if (W < 2 || H < 2) return;
      if (!display) {
        display = cssFont("--font-display", "Impact, sans-serif");
        body = cssFont("--font-body", "system-ui, sans-serif");
      }
      const pw = Math.round(W * dpr);
      const ph = Math.round(H * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (scene.camera === "aerial") {
        const layer = remember(aerialLayers, `${scene.groundId}|${scene.time}|${scene.pitch}`, () => buildAerialLayer(scene.groundId, scene.time, scene.pitch));
        drawAerial(ctx, layer, scene, aerialState, W, H, display);
      } else {
        const key = `${scene.groundId}|${scene.time}|${scene.pitch}|${W}x${H}@${dpr}`;
        const layer = remember(broadcastLayers, key, () => buildBroadcastLayer(W, H, dpr, scene.groundId, scene.time, scene.pitch, body));
        drawBroadcast(ctx, layer, scene, W, H, display);
      }
    },
    dispose() {
      broadcastLayers.clear();
      aerialLayers.clear();
    },
  };
}

/** Broadcast camera ground hit test: CSS px -> world {x, y} on the ground, or null above the horizon. */
export function screenToGround(px: number, py: number, cssW: number, cssH: number): { x: number; y: number } | null {
  return unprojectGround(broadcastCam(cssW, cssH), px, py);
}

/** World -> CSS px in the broadcast camera (for placing HTML overlays). */
export function projectBroadcast(p: Vec3, cssW: number, cssH: number): { x: number; y: number; scale: number } | null {
  const r = project(broadcastCam(cssW, cssH), p);
  return r ? { x: r.x, y: r.y, scale: r.scale } : null;
}

export { demoScene, demoAerialScene, demoPlay } from "./demo";
