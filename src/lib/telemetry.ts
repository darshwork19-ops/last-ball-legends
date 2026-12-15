// Play-testing data: who signed in, what they thought, how their matches went.
// Sent to /api/track, which writes a line to the server log and, when TESTER_SHEET_URL is set,
// adds a row to the team's Google Sheet. Nothing is sent before the tester has signed in.
import type { Profile } from "@/lib/game/progress";

export type TrackKind = "signin" | "feedback" | "match";

export function device(): string {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent;
  const kind = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "phone" : "computer";
  const os = /iPhone|iPad|iOS/i.test(ua) ? "iOS" : /Android/i.test(ua) ? "Android" : /Mac/i.test(ua) ? "Mac" : /Win/i.test(ua) ? "Windows" : /Linux/i.test(ua) ? "Linux" : "other";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "other";
  return `${kind} · ${os} · ${browser} · ${window.innerWidth}x${window.innerHeight}`;
}

export function newTesterId(): string {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return "T-" + Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function track(profile: Profile | null, kind: TrackKind, data: Record<string, string | number | boolean | null>) {
  const t = profile?.tester;
  if (!t) return;
  const body = JSON.stringify({ kind, testerId: t.id, name: t.name, device: device(), at: new Date().toISOString(), data });
  try {
    if (navigator.sendBeacon && navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }))) return;
  } catch {
    // fall through to fetch
  }
  fetch("/api/track", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => undefined);
}
