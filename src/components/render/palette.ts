// Colours and lighting by time of day, plus small colour helpers.
import type { TimeOfDay } from "@/lib/game/types";

export interface Palette {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  grassMul: number; // brightness multiplier for the outfield
  standMul: number;
  crowdMul: number;
  shadowAlpha: number;
  shadowDx: number; // shadow direction (metres per metre of height, screen-x)
  floodlights: boolean; // lamps lit + glow
  tint: string | null; // overall colour wash
  tintAlpha: number;
  sightscreen: string;
  clouds: number; // 0-1
  stars: boolean;
}

export const PALETTES: Record<TimeOfDay, Palette> = {
  day: {
    skyTop: "#3f7fcf", skyMid: "#7fb2e6", skyHorizon: "#d4e9f7",
    grassMul: 1, standMul: 1, crowdMul: 1, shadowAlpha: 0.32, shadowDx: 0.35,
    floodlights: false, tint: null, tintAlpha: 0, sightscreen: "#1b1d22", clouds: 0.35, stars: false,
  },
  dusk: {
    skyTop: "#251c4d", skyMid: "#b5486a", skyHorizon: "#ffb36b",
    grassMul: 0.86, standMul: 0.78, crowdMul: 0.8, shadowAlpha: 0.38, shadowDx: -0.9,
    floodlights: true, tint: "#ff9a4a", tintAlpha: 0.08, sightscreen: "#151515", clouds: 0.25, stars: false,
  },
  night: {
    skyTop: "#03060f", skyMid: "#0a1430", skyHorizon: "#1d2d52",
    grassMul: 0.92, standMul: 0.55, crowdMul: 0.65, shadowAlpha: 0.42, shadowDx: 0.15,
    floodlights: true, tint: "#1a2a6a", tintAlpha: 0.08, sightscreen: "#0d0d0d", clouds: 0, stars: true,
  },
  overcast: {
    skyTop: "#6d7682", skyMid: "#949ca6", skyHorizon: "#c4c9ce",
    grassMul: 0.88, standMul: 0.85, crowdMul: 0.85, shadowAlpha: 0.14, shadowDx: 0.1,
    floodlights: true, tint: "#9aa3ad", tintAlpha: 0.1, sightscreen: "#1b1d22", clouds: 1, stars: false,
  },
};

function parse(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");

/** Multiply brightness (0.5 = darker, 1.2 = lighter). */
export function shade(hex: string, m: number): string {
  const [r, g, b] = parse(hex);
  return toHex(r * m, g * m, b * m);
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = parse(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Deterministic pseudo-random for static layers (same stadium every time). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const CROWD_COLORS = [
  "#f2f2f2", "#1f4fa8", "#f5c542", "#d9412b", "#2a9d8f", "#f28c28", "#6a4c93", "#e9c46a",
  "#264653", "#e76f51", "#ffffff", "#3a86ff", "#ff006e", "#8ecae6", "#fb8500", "#9b2226",
];

export const SKIN = ["#f1c9a5", "#d9a37a", "#b97d53", "#8d5a3b", "#6b4429"];
