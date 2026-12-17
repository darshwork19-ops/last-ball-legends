// The static 3D ground: sky, outfield, pitch, stumps, boundary, boards, stands, crowd and floodlights.
// Built once per ground / time of day / pitch and reused between balls.
import * as THREE from "three";
import { ground as groundCfg } from "@/lib/game/config";
import { PITCH_LENGTH, type PitchType, type TimeOfDay } from "@/lib/game/types";
import { CROWD_COLORS, PALETTES, seeded, shade } from "../render/palette";
import { mat } from "./people";

export const PITCH_MID = PITCH_LENGTH / 2;

export interface Stadium {
  group: THREE.Group;
  strikerStumps: THREE.Mesh[];
  strikerBails: THREE.Mesh[];
  crowd: THREE.Texture[];
  /** 3D fans in the stands: set time (s) and excite (0-1) every frame */
  fans: { time: { value: number }; excite: { value: number }; wave: { value: number } };
  sun: THREE.DirectionalLight;
  ballColor: string;
  dispose(): void;
}

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const PITCH_COLOR: Record<PitchType, string> = { flat: "#cdb88c", green: "#a3ae72", dry: "#d9c391" };

export function buildStadium(groundId: string, time: TimeOfDay, pitch: PitchType): Stadium {
  const g = groundCfg(groundId);
  const pal = PALETTES[time];
  const rnd = seeded(groundId.length * 977 + time.length * 31 + pitch.length);
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const keep = <T extends THREE.BufferGeometry>(x: T) => (geos.push(x), x);
  const tex = <T extends THREE.Texture>(x: T) => (textures.push(x), x);
  const bx = g.boundary.x;
  const by = g.boundary.y;
  const sx = bx / by; // ellipse squash for round things built on the y radius

  // ---------- sky ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(pal.skyTop) },
      mid: { value: new THREE.Color(pal.skyMid) },
      hor: { value: new THREE.Color(pal.skyHorizon) },
    },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader:
      "uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h < 0.18 ? mix(hor, mid, clamp(h / 0.18, 0.0, 1.0)) : mix(mid, top, clamp((h - 0.18) / 0.6, 0.0, 1.0)); gl_FragColor = vec4(c, 1.0); \n#include <colorspace_fragment>\n }",
  });
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(900, 32, 16)), skyMat);
  sky.position.z = PITCH_MID;
  group.add(sky);
  if (pal.stars) {
    const pts: number[] = [];
    for (let i = 0; i < 500; i++) {
      const a = rnd() * Math.PI * 2;
      const e = 0.25 + rnd() * 1.2;
      pts.push(Math.cos(a) * Math.cos(e) * 850, Math.sin(e) * 850, PITCH_MID + Math.sin(a) * Math.cos(e) * 850);
    }
    const sg = keep(new THREE.BufferGeometry());
    sg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: "#dfe8ff", size: 1.6, sizeAttenuation: false, fog: false })));
  }

  // ---------- lights ----------
  const night = time === "night";
  const hemi = new THREE.HemisphereLight(
    night ? "#7d95c9" : time === "dusk" ? "#f3c6a0" : time === "overcast" ? "#d6dde4" : "#d7ebff",
    night ? "#1d3a22" : "#3f6a35",
    night ? 0.75 : time === "overcast" ? 1.35 : time === "dusk" ? 0.8 : 1.05,
  );
  group.add(hemi);
  const sun = new THREE.DirectionalLight(
    night ? "#f4f7ff" : time === "dusk" ? "#ffc08a" : time === "overcast" ? "#e9edf2" : "#fff4e2",
    night ? 2.1 : time === "dusk" ? 1.9 : time === "overcast" ? 0.9 : 2.6,
  );
  if (night) sun.position.set(18, 80, PITCH_MID - 30);
  else if (time === "dusk") sun.position.set(-90, 32, PITCH_MID + 40);
  else sun.position.set(45, 70, PITCH_MID - 35);
  sun.target.position.set(0, 0, PITCH_MID);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -85;
  sc.right = 85;
  sc.top = 85;
  sc.bottom = -85;
  sc.near = 10;
  sc.far = 260;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  group.add(sun, sun.target);
  if (pal.floodlights) {
    const fill = new THREE.DirectionalLight("#eef3ff", night ? 0.9 : 0.4);
    fill.position.set(-30, 60, PITCH_MID + 40);
    fill.target.position.set(0, 0, PITCH_MID);
    group.add(fill, fill.target);
  }

  // ---------- outfield ----------
  const grassMul = pal.grassMul * (night ? 1.08 : 1);
  const [ga, gb] = g.outfield.map((c) => shade(c, grassMul));
  const grassTex = tex(
    canvasTex(512, 512, (c) => {
      c.fillStyle = ga;
      c.fillRect(0, 0, 256, 512);
      c.fillStyle = gb;
      c.fillRect(256, 0, 256, 512);
      const r = seeded(7);
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.04)";
        c.fillRect(r() * 512, r() * 512, 2, 2 + r() * 3);
      }
    }, true),
  );
  const R = by + 14;
  grassTex.repeat.set((R * 2 * sx) / 10, (R * 2) / 10);
  const field = new THREE.Mesh(keep(new THREE.CircleGeometry(R, 96)), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 }));
  field.rotation.x = -Math.PI / 2;
  field.scale.x = sx;
  field.position.set(0, 0, PITCH_MID);
  field.receiveShadow = true;
  group.add(field);
  // apron beyond the stands' wall
  const apron = new THREE.Mesh(keep(new THREE.CircleGeometry(R + 120, 48)), mat(shade(ga, 0.6), 1));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.05, PITCH_MID);
  group.add(apron);

  // 30-yard circle: white discs
  const discG = keep(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 12));
  const discM = mat("#f4f4f0", 0.6);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const d = new THREE.Mesh(discG, discM);
    d.position.set(Math.cos(a) * 27.4 * 1.05, 0.01, PITCH_MID + Math.sin(a) * 27.4);
    group.add(d);
  }

  // ---------- pitch ----------
  const PX = 84; // px per metre
  const pitchW = 3.05;
  const pitchL = 24.4;
  const y0 = PITCH_MID - pitchL / 2;
  const pTex = tex(
    canvasTex(256, 2048, (c) => {
      const base = shade(PITCH_COLOR[pitch], night ? 1.05 : 1);
      c.fillStyle = base;
      c.fillRect(0, 0, 256, 2048);
      const r = seeded(11);
      for (let i = 0; i < 7000; i++) {
        c.fillStyle = r() < 0.5 ? "rgba(90,60,30,0.08)" : "rgba(255,255,255,0.06)";
        c.fillRect(r() * 256, r() * 2048, 2, 2);
      }
      if (pitch === "green") {
        for (let i = 0; i < 6000; i++) {
          c.fillStyle = "rgba(70,120,40,0.12)";
          c.fillRect(r() * 256, r() * 2048, 1, 3);
        }
      }
      if (pitch === "dry") {
        c.strokeStyle = "rgba(80,55,30,0.35)";
        c.lineWidth = 1;
        for (let i = 0; i < 70; i++) {
          let x = r() * 256;
          let y = 300 + r() * 1450;
          c.beginPath();
          c.moveTo(x, y);
          for (let k = 0; k < 5; k++) {
            x += (r() - 0.5) * 30;
            y += (r() - 0.5) * 30;
            c.lineTo(x, y);
          }
          c.stroke();
        }
      }
      // worn footmarks at both ends
      for (const end of [0, PITCH_LENGTH]) {
        const cy = (end - y0) * PX;
        c.fillStyle = "rgba(110,80,45,0.25)";
        for (let i = 0; i < 6; i++) {
          c.beginPath();
          c.ellipse(128 + (r() - 0.5) * 120, cy + (end === 0 ? 1 : -1) * (60 + r() * 120), 14 + r() * 12, 10 + r() * 8, 0, 0, Math.PI * 2);
          c.fill();
        }
      }
      // creases
      c.fillStyle = "#fbfbf6";
      const line = (x0: number, yA: number, x1: number, yB: number) => c.fillRect((x0 + pitchW / 2) * PX, (yA - y0) * PX, Math.max(4, (x1 - x0) * PX), Math.max(4, (yB - yA) * PX));
      for (const [ys, dir] of [[0, 1], [PITCH_LENGTH, -1]] as const) {
        line(-1.32, ys - 0.025, 1.32, ys + 0.025); // bowling crease
        const pop = ys + dir * 1.22;
        line(-pitchW / 2, pop - 0.025, pitchW / 2, pop + 0.025); // popping crease
        for (const x of [-1.32, 1.32]) {
          const a = Math.min(pop, ys - dir * 1.22);
          const b = Math.max(pop, ys - dir * 1.22);
          line(x - 0.025, a, x + 0.025, b); // return creases
        }
      }
    }),
  );
  // Canvas row 0 is the striker's end (game y0): with the default flipY it lands on local +Y, which faces the striker once the plane lies flat.
  const pitchMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(pitchW, pitchL)), new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.92 }));
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.set(0, 0.012, PITCH_MID);
  pitchMesh.receiveShadow = true;
  group.add(pitchMesh);
  // the square: slightly lighter mown rectangle around the pitch
  const square = new THREE.Mesh(keep(new THREE.PlaneGeometry(16, 30)), mat(shade(gb, 1.07), 0.95));
  square.rotation.x = -Math.PI / 2;
  square.position.set(0, 0.004, PITCH_MID);
  square.receiveShadow = true;
  group.add(square);

  // ---------- stumps ----------
  const stumpG = keep(new THREE.CylinderGeometry(0.019, 0.019, 0.711, 10));
  const bailG = keep(new THREE.CylinderGeometry(0.008, 0.008, 0.112, 6));
  const stumpM = mat("#f1e7cf", 0.5);
  const strikerStumps: THREE.Mesh[] = [];
  const strikerBails: THREE.Mesh[] = [];
  for (const end of [0, PITCH_LENGTH]) {
    for (const x of [-0.114, 0, 0.114]) {
      const s = new THREE.Mesh(stumpG, stumpM);
      s.position.set(x, 0.3555, end);
      s.castShadow = true;
      group.add(s);
      if (end === 0) strikerStumps.push(s);
    }
    for (const x of [-0.057, 0.057]) {
      const b = new THREE.Mesh(bailG, stumpM);
      b.rotation.z = Math.PI / 2;
      b.position.set(x, 0.718, end);
      b.castShadow = true;
      group.add(b);
      if (end === 0) strikerBails.push(b);
    }
  }
  for (const m of [...strikerStumps, ...strikerBails]) m.userData.base = { p: m.position.clone(), r: m.rotation.clone() };

  // ---------- boundary rope and boards ----------
  const ellipse = (rx: number, rz: number, h: number, n = 160) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * rx, h, PITCH_MID + Math.sin(a) * rz));
    }
    return new THREE.CatmullRomCurve3(pts, true);
  };
  const rope = new THREE.Mesh(keep(new THREE.TubeGeometry(ellipse(bx, by, 0.09), 240, 0.09, 6, true)), mat("#f2f2f2", 0.5));
  rope.castShadow = true;
  group.add(rope);

  const ads = ["LAST BALL LEGENDS", "SIXER SODA", "GREEN TOP TYRES", "NIGHTWATCH BANK", "CREASE COFFEE", "FREE HIT FIBRE"];
  const adTex = tex(
    canvasTex(2048, 128, (c) => {
      const cols = ["#0f2a5c", "#c0392b", "#1b7a43", "#f5c542", "#3b2a6b", "#0e7490"];
      const w = 2048 / ads.length;
      ads.forEach((a, i) => {
        c.fillStyle = cols[i % cols.length];
        c.fillRect(i * w, 0, w, 128);
        c.fillStyle = cols[i % cols.length] === "#f5c542" ? "#111" : "#fff";
        c.font = "bold 52px Arial, sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(a, i * w + w / 2, 66, w - 30);
      });
    }, true),
  );
  adTex.repeat.set(-7, 1);
  const boardR = by + 3;
  const boards = new THREE.Mesh(
    keep(new THREE.CylinderGeometry(boardR, boardR, 0.95, 160, 1, true)),
    new THREE.MeshStandardMaterial({ map: adTex, side: THREE.DoubleSide, roughness: 0.5, emissive: new THREE.Color("#ffffff"), emissiveMap: adTex, emissiveIntensity: night ? 0.55 : 0.12 }),
  );
  boards.scale.x = (bx + 3) / boardR;
  boards.position.set(0, 0.48, PITCH_MID);
  group.add(boards);

  // ---------- sightscreens (behind the bowler, and behind the keeper) ----------
  const ssColor = night || time === "dusk" ? "#111317" : "#f3f3ef";
  for (const z of [PITCH_MID + by + 6, PITCH_MID - by - 6]) {
    const ss = new THREE.Mesh(keep(new THREE.BoxGeometry(14, 9, 0.4)), mat(ssColor, 0.9));
    ss.position.set(0, 4.5, z);
    group.add(ss);
  }

  // ---------- stands and crowd ----------
  const standBase = by + 8;
  const crowdTextures: THREE.Texture[] = [];
  const makeCrowd = (seed: number) => {
    const t = tex(
      canvasTex(512, 256, (c) => {
        c.fillStyle = shade(g.standColor, pal.standMul * 0.6);
        c.fillRect(0, 0, 512, 256);
        const r = seeded(seed);
        for (let row = 0; row < 16; row++) {
          for (let i = 0; i < 46; i++) {
            if (r() < 0.12) continue;
            const x = i * 11.1 + (row % 2) * 5 + r() * 2;
            const y = row * 16 + 4;
            c.fillStyle = shade(CROWD_COLORS[Math.floor(r() * CROWD_COLORS.length)], pal.crowdMul);
            c.fillRect(x, y + 5, 8, 9);
            c.fillStyle = shade(["#f1c9a5", "#d9a37a", "#b97d53", "#8d5a3b"][Math.floor(r() * 4)], pal.crowdMul);
            c.beginPath();
            c.arc(x + 4, y + 3, 3, 0, Math.PI * 2);
            c.fill();
          }
        }
      }, true),
    );
    t.repeat.set(70, 3);
    crowdTextures.push(t);
    return t;
  };
  const tiers: [number, number, number, number][] = [
    // inner radius, outer radius, bottom height, top height
    [standBase, standBase + 16, 1.6, 10],
    [standBase + 19, standBase + 36, 13, 24],
  ];
  // perimeter wall
  const wall = new THREE.Mesh(keep(new THREE.CylinderGeometry(standBase, standBase, 1.6, 120, 1, true)), mat(shade(g.standColor, pal.standMul * 0.5), 0.9));
  wall.material.side = THREE.DoubleSide;
  wall.scale.x = sx;
  wall.position.set(0, 0.8, PITCH_MID);
  group.add(wall);
  tiers.forEach(([r0, r1, h0, h1], i) => {
    const pts = [new THREE.Vector2(r0, h0), new THREE.Vector2(r1, h1)];
    const geo = keep(new THREE.LatheGeometry(pts, 120));
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: makeCrowd(100 + i), side: THREE.DoubleSide, roughness: 1 }));
    m.scale.x = sx;
    m.position.z = PITCH_MID;
    group.add(m);
    // the riser in front of the upper tier
    if (i > 0) {
      const riser = new THREE.Mesh(keep(new THREE.CylinderGeometry(r0, r0, h0 - tiers[i - 1][3], 120, 1, true)), mat(shade(g.standColor, pal.standMul * 0.8), 0.8));
      riser.material.side = THREE.DoubleSide;
      riser.scale.x = sx;
      riser.position.set(0, (h0 + tiers[i - 1][3]) / 2, PITCH_MID);
      group.add(riser);
    }
  });
  // 3D fans on the terraces: one instanced body and one instanced head per seat, bounced in the vertex shader
  const fans = { time: { value: 0 }, excite: { value: 0 }, wave: { value: 0 } };
  {
    const lite = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    const spacing = lite ? 1.0 : 0.78;
    const rowGap = lite ? 1.5 : 1.15;
    const seats: { x: number; y: number; z: number; a: number }[] = [];
    tiers.forEach(([r0, r1, h0, h1], ti) => {
      const rows = Math.floor((r1 - r0) / rowGap);
      for (let k = 0; k < rows; k++) {
        const f = (k + 0.5) / rows;
        const r = r0 + (r1 - r0) * f;
        const h = h0 + (h1 - h0) * f;
        const circ = Math.PI * 2 * r * ((1 + sx) / 2);
        const n = Math.floor(circ / spacing);
        for (let i = 0; i < n; i++) {
          if (rnd() < 0.22) continue; // empty seats
          const a = (i / n) * Math.PI * 2 + (k % 2) * (Math.PI / n);
          const x = Math.cos(a) * r * sx;
          const zz = Math.sin(a) * r;
          if (ti === 0 && Math.abs(x) < 9 && Math.abs(zz) > r * 0.9) continue; // sightscreens
          seats.push({ x, y: h, z: PITCH_MID + zz, a });
        }
      }
    });
    const bodyG = keep(new THREE.BoxGeometry(0.44, 0.56, 0.26).translate(0, 0.3, 0));
    const headG = keep(new THREE.OctahedronGeometry(0.13, 1).translate(0, 0.72, 0));
    const phase = new Float32Array(seats.length);
    for (let i = 0; i < seats.length; i++) phase[i] = rnd() * 6.283;
    const bounce = (m: THREE.Material) => {
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = fans.time;
        sh.uniforms.uExcite = fans.excite;
        sh.uniforms.uWave = fans.wave;
        sh.vertexShader = sh.vertexShader
          .replace("#include <common>", "#include <common>\nattribute float aPhase;\nuniform float uTime;\nuniform float uExcite;\nuniform float uWave;")
          .replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\nfloat jump = uExcite * max(0.0, sin(uTime * 9.0 + aPhase * 3.0)) * 0.45;\nfloat idle = sin(uTime * 1.3 + aPhase) * 0.02;\nfloat ang = atan(instanceMatrix[3].z - " + PITCH_MID.toFixed(2) + ", instanceMatrix[3].x);\nfloat wv = uWave * smoothstep(0.82, 1.0, cos(ang - uTime * 0.8));\ntransformed.y += jump + idle + wv * 0.55;",
          );
      };
      return m;
    };
    const mk = (g: THREE.BufferGeometry, colorOf: (i: number) => string) => {
      const m = bounce(new THREE.MeshLambertMaterial({ color: "#ffffff" }));
      const im = new THREE.InstancedMesh(g, m, seats.length);
      const o = new THREE.Object3D();
      const c = new THREE.Color();
      seats.forEach((p, i) => {
        o.position.set(p.x, p.y, p.z);
        o.rotation.set(0, Math.atan2(-p.x, PITCH_MID - p.z), 0);
        o.scale.setScalar(0.92 + ((i * 7919) % 17) / 100);
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        im.setColorAt(i, c.set(colorOf(i)));
      });
      g.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      group.add(im);
    };
    const shirt = (i: number) => shade(CROWD_COLORS[(i * 2654435761) % CROWD_COLORS.length], pal.crowdMul * 0.95);
    const skins = ["#f1c9a5", "#d9a37a", "#b97d53", "#8d5a3b"];
    mk(bodyG, shirt);
    mk(headG, (i) => shade(skins[(i * 40503) % 4], pal.crowdMul));
  }

  // back wall and roof
  const backR = standBase + 36;
  const back = new THREE.Mesh(keep(new THREE.CylinderGeometry(backR, backR, 10, 120, 1, true)), mat(shade(g.standColor, pal.standMul * 0.55), 0.9));
  back.material.side = THREE.DoubleSide;
  back.scale.x = sx;
  back.position.set(0, 29, PITCH_MID);
  group.add(back);
  if (g.roof) {
    const roof = new THREE.Mesh(keep(new THREE.LatheGeometry([new THREE.Vector2(standBase + 12, 33), new THREE.Vector2(backR + 2, 35)], 120)), mat(shade("#d9dde2", pal.standMul * 0.9), 0.6));
    roof.material.side = THREE.DoubleSide;
    roof.scale.x = sx;
    roof.position.z = PITCH_MID;
    group.add(roof);
  }

  // ---------- floodlights ----------
  const towerG = keep(new THREE.CylinderGeometry(0.6, 1.1, 58, 8));
  const headG = keep(new THREE.BoxGeometry(9, 6, 1.2));
  const glowTex = tex(
    canvasTex(128, 128, (c) => {
      const gr = c.createRadialGradient(64, 64, 2, 64, 64, 64);
      gr.addColorStop(0, "rgba(255,255,245,1)");
      gr.addColorStop(0.25, "rgba(255,250,225,0.55)");
      gr.addColorStop(1, "rgba(255,250,225,0)");
      c.fillStyle = gr;
      c.fillRect(0, 0, 128, 128);
    }),
  );
  const lampTex = tex(
    canvasTex(256, 160, (c) => {
      c.fillStyle = "#3a3f47";
      c.fillRect(0, 0, 256, 160);
      for (let r = 0; r < 5; r++)
        for (let i = 0; i < 8; i++) {
          const gr = c.createRadialGradient(16 + i * 32, 16 + r * 32, 1, 16 + i * 32, 16 + r * 32, 14);
          gr.addColorStop(0, "#ffffff");
          gr.addColorStop(0.6, "#f4f1e4");
          gr.addColorStop(1, "#8a8f96");
          c.fillStyle = gr;
          c.beginPath();
          c.arc(16 + i * 32, 16 + r * 32, 12, 0, Math.PI * 2);
          c.fill();
        }
    }),
  );
  lampTex.colorSpace = THREE.SRGBColorSpace;
  for (const a of [0.7, 2.44, 3.84, 5.58]) {
    const rx = (backR + 6) * sx;
    const rz = backR + 6;
    const x = Math.cos(a) * rx;
    const z = PITCH_MID + Math.sin(a) * rz;
    const tower = new THREE.Mesh(towerG, mat("#8a9099", 0.6));
    tower.position.set(x, 29, z);
    group.add(tower);
    const head = new THREE.Mesh(
      headG,
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        map: lampTex,
        emissive: new THREE.Color(pal.floodlights ? "#fffbe8" : "#000000"),
        emissiveMap: lampTex,
        emissiveIntensity: pal.floodlights ? 2.4 : 0,
      }),
    );
    head.position.set(x, 59, z);
    head.lookAt(0, 0, PITCH_MID);
    group.add(head);
    if (pal.floodlights) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      glow.scale.setScalar(night ? 46 : 30);
      glow.position.set(x, 59, z);
      group.add(glow);
    }
  }

  // ---------- umpire's and players' surroundings: the dugout-ish advertising sign over the far sightscreen ----------
  const ballColor = night || time === "dusk" ? "#f7f7f2" : "#b3171d";

  return {
    group,
    strikerStumps,
    strikerBails,
    crowd: crowdTextures,
    fans,
    sun,
    ballColor,
    dispose() {
      textures.forEach((t) => t.dispose());
      geos.forEach((x) => x.dispose());
      group.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m && !(m as THREE.MeshStandardMaterial).userData?.shared) m.dispose?.();
      });
    },
  };
}
