// Overlay effects shared by both cameras.
import type { SceneState } from "@/lib/game/types";

export const FLASH_MS = 1300;

/** Broadcast-style word sweep ("FOUR", "SIX", "OUT") across the centre. */
export function drawFlash(ctx: CanvasRenderingContext2D, W: number, H: number, flash: SceneState["flash"], now: number, font: string) {
  if (!flash) return;
  const t = (now - flash.start) / FLASH_MS;
  if (t < 0 || t > 1) return;
  const inT = Math.min(1, t / 0.14);
  const outT = t > 0.82 ? (t - 0.82) / 0.18 : 0;
  const ease = (x: number) => 1 - Math.pow(1 - x, 3);
  const slide = (1 - ease(inT)) * -W + ease(outT) * W;
  const bandH = Math.min(H * 0.2, 120);
  const cy = H * 0.42;
  const skew = bandH * 0.45;
  ctx.save();
  ctx.translate(slide, 0);
  ctx.globalAlpha = 1 - outT * 0.6;
  // dark backing band
  ctx.fillStyle = "rgba(8,12,24,0.78)";
  ctx.beginPath();
  ctx.moveTo(-skew, cy - bandH / 2);
  ctx.lineTo(W + skew, cy - bandH / 2);
  ctx.lineTo(W - skew, cy + bandH / 2);
  ctx.lineTo(-skew * 2, cy + bandH / 2);
  ctx.closePath();
  ctx.fill();
  // coloured edges
  ctx.fillStyle = flash.color;
  ctx.fillRect(-skew, cy - bandH / 2, W + skew * 2, Math.max(3, bandH * 0.06));
  ctx.fillRect(-skew, cy + bandH / 2 - Math.max(3, bandH * 0.06), W + skew * 2, Math.max(3, bandH * 0.06));
  // word
  const size = Math.min(bandH * 0.72, W / Math.max(4, flash.text.length * 0.75));
  const pulse = 1 + Math.max(0, 0.12 - t) * 1.6;
  ctx.translate(W / 2, cy + size * 0.04);
  ctx.scale(pulse, pulse);
  ctx.font = `${size}px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = flash.color;
  ctx.fillText(flash.text, 3, 3);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(flash.text, 0, 0);
  ctx.restore();
}

/** Sparkle particles for big moments (sixes at night, wickets). Cheap and stateless: seeded by start time. */
export function drawSparks(ctx: CanvasRenderingContext2D, W: number, H: number, flash: SceneState["flash"], now: number) {
  if (!flash) return;
  const t = (now - flash.start) / 1000;
  if (t < 0 || t > 1.6) return;
  let seed = Math.floor(flash.start) % 9973;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 4; i++) {
    const ox = W * (0.15 + r() * 0.7);
    const oy = H * (0.08 + r() * 0.25);
    const lt = t - i * 0.25;
    if (lt < 0 || lt > 1.1) continue;
    for (let k = 0; k < 26; k++) {
      const a = r() * Math.PI * 2;
      const sp = 40 + r() * 70;
      const x = ox + Math.cos(a) * sp * lt;
      const y = oy + Math.sin(a) * sp * lt + 30 * lt * lt;
      ctx.fillStyle = `hsla(${(r() * 60 + (i * 70)) % 360},95%,65%,${Math.max(0, 1 - lt)})`;
      ctx.fillRect(x, y, 2.2, 2.2);
    }
  }
  ctx.restore();
}
