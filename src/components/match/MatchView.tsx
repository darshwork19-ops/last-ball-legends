"use client";
/* eslint-disable react-hooks/refs, react-hooks/immutability, react-hooks/purity, react-hooks/set-state-in-effect */
// These React Compiler rules assume pure render-driven UI; this component is a real-time game loop whose
// handlers (called from rAF, timers and input, never during render) read the clock and mutate refs.
// The full-screen match. Game state lives in refs and is advanced by one requestAnimationFrame loop
// (deliberately outside React state so 60 fps updates never re-render); the HTML HUD re-renders on events.

import { useCallback, useEffect, useRef, useState } from "react";
import { createRenderer, type Renderer } from "@/components/render";
import { createRenderer3D } from "@/components/render3d";
import Dugout from "@/components/match/Dugout";
import type { AgentName, DugoutEntry, TraceStep } from "@/lib/ai/agentTypes";
import { decide, forgetMemory, heatMap, learn, loadMemory, markMatch, type Decision, type Memory } from "@/lib/ai/captainAgent";
import { callMoment } from "@/lib/ai/commentator";
import { useMystery } from "./Mystery";
import { SUSPECTS } from "@/lib/game/mystery";
import { READ_NAME, pickLine, readOf, rememberRead, rival as rivalById, rivalTell, type Read, type Tell } from "@/lib/game/lastOver";
import { ReadCard, RivalStrip } from "./LastOver";
import { rulePlan } from "@/lib/game/aiBowler";
import { aiAggression, aiBat, arrowFor, arrowShot, bestShot, classifyTiming, contact, idealContact, windows, type ArrowDir } from "@/lib/game/batting";
import { DELIVERY_NAME, FIELD_NAME, SHOTS_CONFIG, STYLE_DELIVERIES, STYLE_NAME, difficulty, ground } from "@/lib/game/config";
import { ballAt, buildDelivery, endTime, lengthCat, lineCat, stumpsCheck } from "@/lib/game/delivery";
import { fieldFor } from "@/lib/game/fielding";
import {
  aiChooseBowler,
  applyOutcome,
  ballsLeft,
  battingTeam,
  bowlingTeam,
  createMatch,
  currentInnings,
  eligibleBowlers,
  oversText,
  runsNeeded,
  setBowler,
  wicketsLeft,
  type ApplyResult,
} from "@/lib/game/match";
import { resolveBall } from "@/lib/game/resolve";
import { simulateInnings } from "@/lib/game/sim";
import { crowdSwell, say, setAudio, sfx, startCrowd, stopCrowd, unlockAudio } from "@/lib/game/sound";
import type {
  BallOutcome,
  BatterAnim,
  BowlPlan,
  BowlResponse,
  BowlStyle,
  Delivery,
  DeliveryType,
  FieldPreset,
  Fielder,
  Match,
  MatchConfig,
  RunningMode,
  SceneState,
  ShotId,
  Timing,
  Vec3,
} from "@/lib/game/types";
import type { Settings, ViewMode } from "@/lib/game/progress";
import { BallTracking, EventCard, PitchMap, Scorebar, SpeedGun, TimingMeter, type EventCardData } from "./Hud";
import styles from "./match.module.css";

type Phase = "ready" | "plan" | "read" | "runup" | "flight" | "follow" | "aerial" | "post" | "pause-over" | "break" | "end";

interface Runtime {
  clock: number;
  last: number;
  phase: Phase;
  phaseAt: number;
  plan: BowlPlan | null;
  style: BowlStyle;
  delivery: Delivery | null;
  releaseAt: number;
  contactT: number;
  swing: null | { shot: ShotId | null; deltaMs: number | null; at: number; aim?: number; auto?: boolean };
  aiSwing: null | { shot: ShotId | null; deltaMs: number | null };
  outcome: BallOutcome | null;
  applied: ApplyResult | null;
  resolved: boolean;
  fielders: Fielder[];
  batter: BatterAnim;
  trail: Vec3[];
  flash: SceneState["flash"];
  umpire: SceneState["umpireSignal"];
  stumps: SceneState["stumpsBroken"];
  shake: number;
  excitement: number;
  aim: { x: number; y: number };
  meterAt: number | null;
  accuracy: number | null;
  planPending: boolean;
  postHold: number;
  approved: BowlPlan | null;
  /** last few seconds of scenes, for the action replay */
  rec: SceneState[];
  replay: null | { frames: SceneState[]; t: number; dur: number; from: number; speed: number };
  replayDone: boolean;
}

/** Copy the parts of a scene that change in place, so a recorded frame stays as it was. */
const snapScene = (s: SceneState): SceneState => ({
  ...s,
  ball: s.ball && { ...s.ball },
  ballTrail: s.ballTrail.slice(),
  bowler: { ...s.bowler },
  batter: { ...s.batter },
  aerial: s.aerial && { ...s.aerial },
  fielders: s.fielders.map((f) => ({ ...f })),
  flash: null,
  timingRing: null,
  bounceMarker: null,
  aimMarker: null,
  shake: 0,
});
const REPLAY_SPEED = 0.5;
/** longest a replay may run (ms); longer clips play a little faster */
const REPLAY_MAX = 5200;

const RUNUP_MS = { pace: 1500, swing: 1400, offspin: 950, legspin: 1000 } as const;
const FOLLOW_MS = 420;
/** The shot keypad, laid out like a number pad and like the field from the crease: leg side left, off side right, straight up top. */
const KEYPAD: { key: string; shot: ShotId; label: string; dir: number | null }[] = [
  { key: "7", shot: "flick", label: "Flick", dir: -40 },
  { key: "8", shot: "lofted", label: "Loft", dir: 0 },
  { key: "9", shot: "cover", label: "Cover", dir: 40 },
  { key: "4", shot: "pull", label: "Pull/Hook", dir: -90 },
  { key: "5", shot: "straight", label: "Drive", dir: 0 },
  { key: "6", shot: "cut", label: "Cut", dir: 90 },
  { key: "1", shot: "sweep", label: "Sweep", dir: -140 },
  { key: "2", shot: "defend", label: "Block", dir: null },
  { key: "3", shot: "reverse", label: "Reverse", dir: 140 },
];
const KEY_SHOT: Record<string, ShotId> = Object.fromEntries(KEYPAD.map((k) => [k.key, k.shot]));
const VIEW_NAME: Record<ViewMode, string> = { behind: "Broadcast", pov: "Batter's eye", tv: "TV camera", classic: "Classic 2D" };
const NEXT_VIEW: Record<ViewMode, ViewMode> = { behind: "pov", pov: "tv", tv: "classic", classic: "behind" };
const FIELDS: FieldPreset[] = ["attacking", "balanced", "defensive", "legtrap", "spin"];

export interface MatchViewProps {
  config: MatchConfig;
  settings: Settings;
  onSettings: (s: Partial<Settings>) => void;
  onExit: () => void;
  onComplete: (m: Match) => void;
}

interface Toast {
  head: string;
  text: string;
  tone: "good" | "bad" | "neutral" | "big";
  key: number;
}

export default function MatchView({ config, settings, onSettings, onExit, onComplete }: MatchViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  // batting: how close the ball is to you, as a bar that fills to the gold "hit now" zone
  const approachRef = useRef<HTMLDivElement>(null);
  // Legend meter (0-100): fills with well-timed shots you choose yourself; full = next good hit becomes perfect
  const legendRef = useRef(0);
  const [legend, setLegend] = useState(0);

  // ---------- AI agents (Captain, Commentator) and the AI Dugout that shows their work ----------
  const [dugout, setDugout] = useState<DugoutEntry[]>([]);
  const [dugoutOpen, setDugoutOpen] = useState(false);
  // The agents run on this device: no API key, no server. The Captain's scouting report on you is saved locally.
  const memRef = useRef<Memory | null>(null);
  const [brain, setBrain] = useState<ReturnType<typeof heatMap> | null>(null);
  const [brainBalls, setBrainBalls] = useState(0);
  useEffect(() => {
    const mem = loadMemory();
    memRef.current = mem;
    if (!tutorial) markMatch(mem);
    setBrain(heatMap(mem));
    setBrainBalls(mem.balls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const forgetMe = () => {
    const mem = forgetMemory();
    memRef.current = mem;
    setBrain(heatMap(mem));
    setBrainBalls(0);
  };
  const dugoutId = useRef(0);
  /** the Captain's decision behind the ball now in play, revealed in the Dugout once it has been bowled */
  const decisionRef = useRef<Decision | null>(null);
  const addDugout = (agent: AgentName, source: DugoutEntry["source"], title: string, steps: TraceStep[], ms?: number) => {
    const i = matchRef.current ? currentInnings(matchRef.current) : null;
    const when = i ? `Over ${Math.floor(i.balls / 6) + 1}` : "";
    setDugout((d) => [{ id: ++dugoutId.current, agent, source, when, title, steps, ms }, ...d].slice(0, 40));
  };
  const rendererRef = useRef<Renderer | null>(null);
  const matchRef = useRef<Match | null>(null);
  if (!matchRef.current) matchRef.current = createMatch(config);
  const rt = useRef<Runtime>(freshRuntime());
  const pausedRef = useRef(false);
  const runningRef = useRef<RunningMode>(settings.running);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => t + 1), []);
  const [paused, setPaused] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [commentary, setCommentary] = useState("");
  const [timingChip, setTimingChip] = useState<null | { timing: Timing; ms: number; key: number }>(null);
  const [hint, setHint] = useState<ShotId | null>(null);
  // Loft: the next arrow shot goes in the air (Shift / L on a keyboard, the LOFT button on a phone)
  const [loft, setLoftState] = useState(false);
  const loftRef = useRef(false);
  const setLoft = (v: boolean | ((p: boolean) => boolean)) => {
    const next = typeof v === "function" ? v(loftRef.current) : v;
    loftRef.current = next;
    setLoftState(next);
  };
  const [running, setRunning] = useState<RunningMode>(settings.running);
  const [banner, setBanner] = useState<null | { title: string; sub: string; key: number }>(null);
  const [breakInfo, setBreakInfo] = useState<null | { title: string; lines: string[]; button: string }>(null);
  const [pickBowler, setPickBowler] = useState(false);
  const [delType, setDelType] = useState<DeliveryType>("stock");
  const [field, setField] = useState<FieldPreset>("balanced");
  const [tutStep, setTutStep] = useState(0);
  const [fs, setFs] = useState(false);
  const [nets, setNets] = useState({ balls: 0, runs: 0, outs: 0, perfect: 0 });
  const [speedGun, setSpeedGun] = useState<null | { kmh: number; name: string; style: BowlStyle }>(null);
  const [replaying, setReplaying] = useState(false);
  const [review, setReview] = useState<null | { d: Delivery; kind: "map" | "track"; out: boolean }>(null);
  const [card, setCard] = useState<EventCardData | null>(null);
  const overCardRef = useRef("");
  // Coach mode: the AI captain's plan for YOUR bowling waits here until you approve, edit or skip it
  const [advice, setAdvice] = useState<null | { status: "loading" } | { status: "ready"; plan: BowlResponse; ball: number }>(null);
  const adviceSeq = useRef(0);

  // One stable copy of the difficulty for this match, so a single ball can be made slower or kinder
  // (Last Over: reading the bowler right) without touching the shared settings.
  const baseDiff = difficulty(config.difficulty);
  const diffRef = useRef<ReturnType<typeof difficulty> | null>(null);
  if (!diffRef.current) diffRef.current = { ...baseDiff };
  const diff = diffRef.current;
  // the human batter gets a more forgiving timing window than the computer batters
  const bdiffRef = useRef<ReturnType<typeof difficulty> | null>(null);
  if (!bdiffRef.current) bdiffRef.current = { ...baseDiff, window: baseDiff.window * baseDiff.assist };
  const bdiff = bdiffRef.current;
  const setBallMod = (time: number, win: number) => {
    diff.timeScale = baseDiff.timeScale * time;
    bdiff.timeScale = diff.timeScale;
    bdiff.window = baseDiff.window * baseDiff.assist * win;
  };
  // ---------- Last Over: the rival captain's mind game ----------
  const rv = config.lastOver ? rivalById(config.lastOver.rivalId) : null;
  // Match Fixed: the case layer (clues, cutaways, case board). Its api is stable, so the game loop can call it.
  const mys = useMystery(config.mystery ? config : null);
  const mysApi = mys.api;
  const [rivalLine, setRivalLine] = useState<{ text: string; key: number } | null>(rv ? { text: rv.intro, key: 0 } : null);
  const [readCard, setReadCard] = useState<{ tell: Tell; ball: number } | null>(null);
  const [readResult, setReadResult] = useState<{ right: boolean; pick: Read | null; was: Read; key: number } | null>(null);
  const tellRef = useRef<Tell | null>(null);
  const pickRef = useRef<Read | null>(null);
  const g = ground(config.groundId);
  const practice = config.mode === "practice";
  const tutorial = config.mode === "tutorial";

  const m = () => matchRef.current!;
  const inn = () => currentInnings(m());
  const humanBatting = () => config.control[inn().team].who === "human";
  const humanBowling = () => !humanBatting() && config.control[1 - inn().team].who === "human";
  const bowlerStyle = (): BowlStyle => {
    const b = inn().bowlers[inn().bowler];
    if (practice && config.preset?.bowlerStyle) return config.preset.bowlerStyle;
    return b?.style ?? "pace";
  };

  // ---------- flow helpers ----------
  const setPhase = (p: Phase) => {
    rt.current.phase = p;
    rt.current.phaseAt = rt.current.clock;
  };

  const say2 = (text: string, urgent = false) => {
    if (settingsRef.current.voice) say(text, { urgent });
  };

  /** Start of every over: choose a bowler (human picks when bowling). Returns false while waiting on the picker. */
  const ensureBowler = (): boolean => {
    const i = inn();
    const overStart = i.thisOver.length === 0 && i.balls % 6 === 0;
    if (!overStart || i.complete) return true;
    if ((i as unknown as { _picked?: number })._picked === i.balls) return true;
    if (humanBowling()) {
      setPickBowler(true);
      return false;
    }
    let pick = aiChooseBowler(m());
    if (config.mystery && mysApi.captainOver(Math.floor(i.balls / 6) + 1)) {
      const team = bowlingTeam(m());
      const cap = i.bowlers.findIndex((b) => team.players[b.idx]?.name === SUSPECTS.captain.name);
      if (cap >= 0) pick = cap;
    }
    setBowler(m(), pick);
    (i as unknown as { _picked?: number })._picked = i.balls;
    return true;
  };

  /** Lower-third at the start of each over: who is bowling and their figures. */
  const showOverCard = () => {
    const i = inn();
    if (practice || i.complete || i.thisOver.length > 0 || i.balls % 6 !== 0) return;
    const key = `${m().current}-${i.balls}`;
    if (overCardRef.current === key) return;
    overCardRef.current = key;
    const b = i.bowlers[i.bowler];
    if (!b) return;
    const bt = config.teams[1 - i.team];
    setCard({
      kind: "over",
      title: `OVER ${Math.floor(i.balls / 6) + 1}`,
      name: b.name,
      detail: `${STYLE_NAME[b.style]} bowler · ${bt.name}`,
      stat: b.balls > 0 ? `${b.wickets}-${b.runs} (${oversText(b.balls)})` : "FIRST OVER",
      color: bt.primary,
      ink: bt.secondary,
      key: Date.now(),
    });
  };

  const nextBall = useCallback(() => {
    const R = rt.current;
    R.delivery = null;
    R.outcome = null;
    R.applied = null;
    R.resolved = false;
    R.swing = null;
    R.aiSwing = null;
    R.trail = [];
    R.plan = null;
    R.accuracy = null;
    R.meterAt = null;
    R.batter = { kind: "stance" };
    R.stumps = null;
    R.umpire = null;
    R.rec = [];
    R.replay = null;
    R.replayDone = false;
    setBallMod(1, 1);
    setReadResult(null);
    setHint(null);
    setSpeedGun(null);
    setReview(null);
    if (!ensureBowler()) {
      setPhase("ready");
      return;
    }
    R.style = bowlerStyle();
    R.approved = null;
    showOverCard();
    if (humanBowling() && settingsRef.current.coach && !tutorial) void fetchAdvice();
    else setAdvice(null);
    R.fielders = fieldFor(config.preset?.field ?? field, R.style, diff, g.boundary);
    setPhase("ready");
    bump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field]);

  /** What the captain needs to know about the batter and the match. */
  const situation = (style: BowlStyle) => {
    const i = inn();
    return {
      style,
      difficulty: diff,
      history: [...i.overs.flat(), ...i.thisOver].slice(-12),
      ballsLeft: practice ? 30 : ballsLeft(m()),
      totalBalls: practice ? 60 : config.overs * 6,
      runsNeeded: runsNeeded(m()),
      wicketsLeft: wicketsLeft(m()),
      pitch: config.pitch,
    };
  };

  /** Ask the AI captain (Claude via /api/bowl, 2.6 s budget); the rule-based captain answers if that fails. */
  const requestPlan = async (style: BowlStyle, useServer: boolean): Promise<BowlResponse> => {
    const sit = situation(style);
    const i = inn();
    if (useServer) {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 2600);
        const res = await fetch("/api/bowl", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...sit, difficulty: config.difficulty, score: `${i.runs}/${i.wickets} in ${oversText(i.balls)} overs` }),
          signal: ctl.signal,
        });
        clearTimeout(timer);
        if (res.ok) return (await res.json()) as BowlResponse;
      } catch {
        /* fall through to the rule captain */
      }
    }
    return { ...rulePlan(sit, Math.random), source: "rules", tipsUsed: [], pressure: 1 };
  };

  const startAiDelivery = async () => {
    const R = rt.current;
    if (R.planPending) return;
    R.planPending = true;
    setPhase("plan");
    decisionRef.current = null;
    let plan: BowlPlan | null = null;
    const mem = memRef.current;
    if (!tutorial && mem) {
      // Captain agent: observe, recall, think, decide (it learns once the ball is played)
      const i = inn();
      const dec = decide(mem, { ...situation(R.style), batter: i.batters[i.striker]?.name ?? "The batter" });
      decisionRef.current = dec;
      plan = { ...dec.plan, commentary: pickOne(BUILD_UP) };
    }
    plan ??= await requestPlan(R.style, false);
    if (config.preset?.field) plan = { ...plan, field: config.preset.field };
    R.plan = plan;
    R.fielders = fieldFor(plan.field, R.style, diff, g.boundary);
    R.planPending = false;
    setCommentary(plan.commentary);
    if (rv && humanBatting()) {
      // the rival says something about this ball, true or not, and you guess before it's bowled
      const tell = rivalTell(rv, readOf(plan.length));
      tellRef.current = tell;
      pickRef.current = null;
      setRivalLine({ text: tell.line, key: Date.now() });
      setReadCard({ tell, ball: inn().balls });
      setPhase("read");
      bump();
      return;
    }
    startRunup();
  };

  /** Last Over: the player's guess at the ball (null = no guess). The ball is bowled straight after. */
  const pickRead = (pick: Read | null) => {
    if (rt.current.phase !== "read") return;
    unlockAudio();
    pickRef.current = pick;
    setReadCard(null);
    startRunup();
    bump();
  };

  /** Coach mode: fetch a suggested plan for the human's own bowling. Nothing is bowled until the player decides. */
  const fetchAdvice = async () => {
    const seq = ++adviceSeq.current;
    const ball = inn().balls + inn().thisOver.length * 0.01;
    setAdvice({ status: "loading" });
    const plan = await requestPlan(rt.current.style, false);
    if (seq !== adviceSeq.current || rt.current.phase !== "ready" || !humanBowling()) return;
    if (!STYLE_DELIVERIES[rt.current.style].includes(plan.type)) plan.type = STYLE_DELIVERIES[rt.current.style][0];
    setAdvice({ status: "ready", plan, ball });
  };

  /** Copy an approved plan into the bowling controls (delivery, field and aim). */
  const applyAdvice = (plan: BowlPlan) => {
    setDelType(plan.type);
    setField(plan.field);
    rt.current.aim = { x: LINE_AIM[plan.line], y: LENGTH_AIM[plan.length] };
    rt.current.approved = plan;
    bump();
  };

  const startRunup = () => {
    setPhase("runup");
    sfx.runUp();
  };

  const humanBowl = (override?: BowlPlan) => {
    const R = rt.current;
    if (R.phase === "ready" && humanBowling() && !pickBowler) {
      unlockAudio();
      const type = override?.type ?? delType;
      const fieldNow = override?.field ?? field;
      const len = type === "yorker" ? "yorker" : type === "bouncer" ? "bouncer" : lengthCat(R.aim.y);
      const ap = R.approved;
      R.plan = {
        type,
        line: lineCat(R.aim.x),
        length: len,
        pace: override?.pace ?? (type === "slower" ? 6 : 8),
        field: fieldNow,
        reason: ap?.reason ?? "",
        commentary: ap?.commentary ?? "",
      };
      if (ap?.commentary) setCommentary(ap.commentary);
      setAdvice(null);
      adviceSeq.current++;
      R.fielders = fieldFor(fieldNow, R.style, diff, g.boundary);
      R.meterAt = R.clock;
      startRunup();
      bump();
    } else if (R.phase === "runup" && humanBowling() && R.accuracy === null && R.meterAt !== null) {
      const v = meterValue(R.clock - R.meterAt);
      R.accuracy = Math.max(0, 1 - Math.abs(v - 0.5) * 2);
      sfx.click();
      bump();
    }
  };

  const release = () => {
    const R = rt.current;
    const i = inn();
    const bowler = i.bowlers[i.bowler];
    const bowlTeam = bowlingTeam(m());
    const skill = bowlTeam.players[bowler.idx]?.bowl ?? 70;
    let accuracy = diff.aiAccuracy;
    let overstep = false;
    if (humanBowling()) {
      const a = R.accuracy ?? 0.35;
      accuracy = 0.35 + 0.65 * a;
      overstep = a < 0.08 && Math.random() < 0.6;
    }
    const d = buildDelivery(R.plan!, { style: R.style, skill, difficulty: diff, pitch: config.pitch, time: config.time, accuracy, overstep, r: Math.random });
    R.delivery = d;
    if (config.mystery && humanBatting()) mysApi.onRelease(d, Math.floor(i.balls / 6) + 1, bowlTeam.players[bowler.idx]?.name ?? "");
    if (rv && humanBatting()) {
      const was = d.bounce === null ? "full" : readOf(d.lengthCat);
      const pick = pickRef.current;
      const right = pick === was;
      const mm = m();
      mm.reads = { right: (mm.reads?.right ?? 0) + (right ? 1 : 0), total: (mm.reads?.total ?? 0) + (pick ? 1 : 0) };
      // Read it right: the ball seems to come slower and the timing window opens up. Fooled: it tightens.
      if (pick) setBallMod(right ? 1.22 : 1, right ? 1.5 : 0.85);
      setReadResult({ right, pick, was, key: Date.now() });
      if (right) setHint(bestShot(d));
    }
    setSpeedGun({ kmh: d.kmh, name: DELIVERY_NAME[d.plan.type], style: R.style });
    R.contactT = idealContact(d);
    R.releaseAt = R.clock;
    if (!humanBatting()) {
      const batT = battingTeam(m());
      const batSkill = batT.players[i.batters[i.striker].idx]?.bat ?? 60;
      const aggression = aiAggression({ ballsLeft: ballsLeft(m()), runsNeeded: runsNeeded(m()), wicketsLeft: wicketsLeft(m()), overs: config.overs, ballsBowled: i.balls });
      R.aiSwing = aiBat(d, { aggression, skill: Math.min(1, (batSkill / 100) * 0.5 + diff.aiBat * 0.5) }, diff, Math.random);
    } else if (diff.bounceMarker) {
      setHint(bestShot(d));
    }
    setPhase("flight");
    bump();
  };

  const swing = (shot: ShotId | null, aim = 0) => {
    const R = rt.current;
    if (pausedRef.current || R.phase !== "flight" || R.swing || !R.delivery || !humanBatting()) return;
    unlockAudio();
    const tGame = (R.clock - R.releaseAt) / 1000 / diff.timeScale;
    const deltaMs = (tGame - R.contactT) * 1000;
    let s = shot ?? bestShot(R.delivery);
    // one key for the leg-side cross-bat shot: hook the bouncers, pull the rest
    if (s === "pull" && R.delivery.lengthCat === "bouncer") s = "hook";
    R.swing = { shot: s, deltaMs, at: R.clock, aim, auto: shot === null };
    R.batter = { kind: "shot", shot: s, start: R.clock, timing: classifyTiming(deltaMs, shot === null ? diff : bdiff) };
    setLoft(false);
  };

  /** Arrow-key / arrow-pad batting: direction plus Loft, the game picks the shot for this ball. */
  const arrowSwing = (dir: ArrowDir, loftIt: boolean) => {
    const d = rt.current.delivery;
    if (!d) return;
    const { shot, aim } = arrowShot(dir, loftIt, d);
    swing(shot, aim);
  };

  const resolve = () => {
    const R = rt.current;
    if (R.resolved || !R.delivery) return;
    R.resolved = true;
    if (config.mystery) mysApi.onResolved();
    const i = inn();
    const d = R.delivery;
    const human = humanBatting();
    const sw = human ? R.swing : R.aiSwing;
    const auto = !!(human && R.swing?.auto);
    let swingDelta = sw?.deltaMs ?? null;
    // Legend shot: a full Legend meter turns any good-or-better chosen shot into a perfect one
    let legendShot = false;
    if (human && !auto && legendRef.current >= 100 && swingDelta !== null && sw?.shot && sw.shot !== "defend") {
      const t0 = classifyTiming(swingDelta, bdiff);
      if (t0 === "perfect" || t0 === "good") {
        swingDelta = 0;
        legendShot = true;
      }
    }
    const k = contact(d, sw?.shot ?? null, swingDelta, { diff: human && !auto ? bdiff : diff, batSkill: battingTeam(m()).players[i.batters[i.striker].idx]?.bat ?? 70, r: Math.random, aim: human ? (R.swing?.aim ?? 0) : 0, human: human && !auto });
    if (!human && sw?.shot) R.batter = { kind: "shot", shot: sw.shot, start: R.clock, timing: k.timing };
    const aggression = human ? 0 : aiAggression({ ballsLeft: ballsLeft(m()), runsNeeded: runsNeeded(m()), wicketsLeft: wicketsLeft(m()), overs: config.overs, ballsBowled: i.balls });
    const o = resolveBall({
      delivery: d,
      contact: k,
      fielders: R.fielders,
      boundary: g.boundary,
      running: human ? runningRef.current : aggression > 0.72 ? "aggressive" : "safe",
      difficulty: diff,
      freeHit: i.freeHit,
      batterName: i.batters[i.striker].name,
      bowlerName: i.bowlers[i.bowler].name,
      r: Math.random,
    });
    R.outcome = o;
    // Contact sounds and feedback
    if (k.kind === "middle") sfx.bat(k.timing === "perfect" ? "perfect" : "good");
    else if (k.kind === "edge") sfx.bat("edge");
    else if (k.kind === "defended") sfx.bat("defend");
    if (human && sw?.shot && k.timing) setTimingChip({ timing: k.timing, ms: Math.round(sw.deltaMs ?? k.deltaMs), key: Date.now() });
    if (human) {
      // Legend meter: rewards choosing your own shot and timing it; AUTO and mistakes don't fill it
      let lv = legendRef.current;
      if (legendShot) {
        lv = 0;
        R.flash = { text: "LEGEND SHOT", color: "#f5c542", start: R.clock };
        sfx.bat("perfect");
      } else if (!sw?.shot || k.kind === "miss" || k.kind === "edge" || o.wicket) lv = Math.max(0, lv - 50);
      else if (!auto && sw.shot !== "defend") lv = Math.min(100, lv + (k.timing === "perfect" ? 34 : k.timing === "good" ? 20 : 0));
      legendRef.current = lv;
      setLegend(lv);
    }
    if (o.wicket?.kind === "bowled") {
      R.stumps = { end: "striker", start: R.clock };
      sfx.stumps();
      R.shake = settingsRef.current.reduceMotion ? 0 : 0.6;
    }
    if (o.play) {
      setPhase("follow");
    }
  };

  /** Last Over: the rival's tell for this ball, revealed in the Dugout (truth or bluff), and remembered. */
  const mindGame = (): TraceStep[] => {
    const tell = tellRef.current;
    if (!rv || !tell) return [];
    tellRef.current = null;
    rememberRead(rv, tell, pickRef.current);
    return [{ kind: "answer", name: "6 · Mind game", detail: `Said "${tell.line}" (${READ_NAME[tell.claimed]}). ${tell.bluff ? "That was a BLUFF." : "That was the truth."} ${tell.why}` }];
  };

  const finishBall = () => {
    const R = rt.current;
    const o = R.outcome!;
    const before = inn();
    const wasHumanBatting = humanBatting();
    const strikerCard = before.batters[before.striker];
    const outCard = o.wicket ? (o.wicket.who === "striker" ? strikerCard : before.batters[before.nonStriker]) : null;
    const batKit = config.teams[before.team];
    const res = applyOutcome(m(), o);
    R.applied = res;
    // Captain agent: learn from this ball, then show its whole loop in the Dugout (never before the ball, so it can't give it away)
    const dec = decisionRef.current;
    const mem = memRef.current;
    if (dec && mem) {
      decisionRef.current = null;
      const step = learn(mem, dec, { wicket: Boolean(o.wicket), batRuns: o.batRuns, timing: o.contact.kind === "edge" || o.contact.kind === "miss" ? "miss" : o.contact.timing }, dec.plan.type);
      const p = dec.plan;
      addDugout("Captain", "device", `${DELIVERY_NAME[p.type]}, ${p.length} on ${p.line} → ${o.wicket ? "WICKET" : `${o.batRuns} run${o.batRuns === 1 ? "" : "s"}`}`, [...dec.trace, step, ...mindGame()]);
      setBrain(heatMap(mem));
      setBrainBalls(mem.balls);
    }
    if (rv && wasHumanBatting) {
      const lines = o.wicket ? rv.onWicket : o.batRuns === 6 ? rv.onSix : o.batRuns >= 4 ? rv.onFour : o.batRuns === 0 ? rv.onDot : null;
      if (lines) setTimeout(() => setRivalLine({ text: pickLine(lines), key: Date.now() }), 900);
    }
    // Commentator agent: calls the big moments from what it reads of the match
    if (!tutorial && (o.wicket || o.batRuns >= 4)) {
      const after = inn();
      const scoreNow = (o.wicket?.who === "nonstriker" ? before.batters[before.nonStriker] : strikerCard).runs + (o.wicket ? 0 : o.batRuns);
      const call = callMoment({
        kind: o.wicket ? "wicket" : o.batRuns === 6 ? "six" : "four",
        how: o.wicket?.kind,
        batter: (outCard ?? strikerCard).name,
        bowler: before.bowlers[before.bowler]?.name ?? "the bowler",
        shot: o.contact.shot,
        delivery: DELIVERY_NAME[o.delivery.plan.type]?.toLowerCase(),
        batterScore: scoreNow,
        need: after.target ? Math.max(0, after.target - after.runs) : null,
        ballsLeft: practice ? 0 : ballsLeft(m()),
      });
      setCommentary(call.line);
      addDugout("Commentator", "device", call.line, call.trace);
    }
    // Effects
    const reduce = settingsRef.current.reduceMotion;
    if (o.wicket) {
      R.flash = { text: o.wicket.kind === "runout" ? "RUN OUT" : "OUT", color: "#ff4d4d", start: R.clock };
      R.umpire = { kind: "out", start: R.clock };
      R.batter = { kind: "out", start: R.clock };
      R.excitement = wasHumanBatting ? 0.3 : 1;
      R.shake = reduce ? 0 : 0.5;
      sfx.appeal();
      setTimeout(() => (wasHumanBatting ? sfx.groan() : sfx.cheer(0.9)), 450);
      sfx.wicket();
      say2(o.wicket.kind === "bowled" ? "Bowled him!" : o.wicket.kind === "lbw" ? "That's out. L B W." : o.wicket.kind === "runout" ? "Run out!" : "Caught! He's gone.", true);
    } else if (o.batRuns === 6) {
      R.flash = { text: "SIX", color: "#f5c542", start: R.clock };
      R.umpire = { kind: "six", start: R.clock };
      R.batter = { kind: "celebrate", start: R.clock };
      R.excitement = 1;
      R.shake = reduce ? 0 : 0.35;
      sfx.cheer(1);
      sfx.six();
      say2(pickOne(["That's huge! Six!", "Into the stands! Six!", "Maximum!"]), true);
    } else if (o.batRuns === 4) {
      R.flash = { text: "FOUR", color: "#4dd2ff", start: R.clock };
      R.umpire = { kind: "four", start: R.clock };
      R.excitement = 0.8;
      sfx.cheer(0.7);
      say2(pickOne(["Four!", "Cracking shot, four runs.", "Races away to the rope!"]), true);
    } else if (o.extras.kind === "wd") {
      R.umpire = { kind: "wide", start: R.clock };
      say2("Wide ball.");
    } else if (o.extras.kind === "nb") {
      R.umpire = { kind: "noball", start: R.clock };
      say2("No ball! Free hit.");
    } else if (o.notOutAppeal) {
      sfx.appeal();
      say2("Not out, says the umpire.");
    } else if (o.batRuns >= 2) {
      crowdSwell(0.35, 1.5);
    }
    const tone: Toast["tone"] = o.wicket ? (wasHumanBatting ? "bad" : "good") : o.batRuns >= 4 ? (wasHumanBatting ? "big" : "bad") : "neutral";
    const shotName = o.contact.shot ? SHOTS_CONFIG.find((s) => s.id === o.contact.shot)?.name : null;
    if (o.wicket && outCard) {
      const c: EventCardData = { kind: "wicket", title: "OUT", name: outCard.name, detail: outCard.out ?? DISMISSAL_WORD[o.wicket.kind], stat: `${outCard.runs} (${outCard.balls})`, color: "#e23b3b", ink: "#fff", key: Date.now() };
      setTimeout(() => setCard(c), CARD_DELAY);
    } else if (o.batRuns >= 4 && !o.extras.kind) {
      const six = o.batRuns === 6;
      const c: EventCardData = {
        kind: six ? "six" : "four",
        title: six ? "SIX" : "FOUR",
        name: strikerCard.name,
        detail: [shotName ?? "Shot", o.contact.timing === "perfect" ? "perfect timing" : null, plural(strikerCard.fours, "four"), plural(strikerCard.sixes, "six")].filter(Boolean).join(" · "),
        stat: `${strikerCard.runs} (${strikerCard.balls})`,
        color: six ? "#8b3fe0" : "#1f7ae0",
        ink: "#fff",
        key: Date.now(),
      };
      setTimeout(() => setCard(c), CARD_DELAY);
    } else {
      setToast({ head: o.headline, text: o.text, tone, key: Date.now() });
    }
    setHint(null);
    // Replay graphics: ball tracking for LBW calls, otherwise the pitch map
    const sc = stumpsCheck(o.delivery);
    const lbwLook = o.wicket?.kind === "lbw" || (o.notOutAppeal && sc.pad && o.contact.kind !== "edge");
    if (!o.extras.kind || o.extras.kind === "nb" || o.extras.kind === "lb") setReview({ d: o.delivery, kind: lbwLook ? "track" : "map", out: o.wicket?.kind === "lbw" });
    setCommentary(o.text);
    if (practice && wasHumanBatting) {
      setNets((n) => ({ balls: n.balls + 1, runs: n.runs + o.batRuns, outs: n.outs + (o.wicket ? 1 : 0), perfect: n.perfect + (o.contact.timing === "perfect" && o.contact.shot ? 1 : 0) }));
    }
    if (res.milestone)
      setTimeout(
        () => setCard({ kind: "milestone", title: res.milestone!.replace(/!$/, ""), name: strikerCard.name, detail: "Raises the bat to the crowd", stat: `${strikerCard.runs} (${strikerCard.balls})`, color: "#f5c542", ink: "#0c1428", key: Date.now() }),
        1600,
      );
    void batKit;
    if (res.hatTrick) setTimeout(() => setToast({ head: "HAT-TRICK!", text: "Three in three. Unbelievable scenes.", tone: wasHumanBatting ? "bad" : "big", key: Date.now() }), 1300);
    if (tutorial) setTutStep((s) => s + 1);
    R.postHold = o.wicket ? 2300 : o.batRuns >= 4 ? 2000 : 1300;
    void before;
    setPhase("post");
    bump();
  };

  const afterPost = () => {
    const R = rt.current;
    const res = R.applied!;
    const mm = m();
    if (practice && (res.inningsComplete || res.matchComplete)) {
      // Nets never end: fresh innings, same settings
      matchRef.current = createMatch(config);
      setBanner({ title: "Nets reset", sub: "New batter, same bowler. Keep going.", key: Date.now() });
      nextBall();
      return;
    }
    if (res.matchComplete || mm.result) {
      setPhase("end");
      const r = mm.result;
      setBanner({ title: r ? (r.winner === null ? "MATCH TIED" : `${config.teams[r.winner].short} WIN`) : "MATCH OVER", sub: r?.text ?? "", key: Date.now() });
      const humanWon = r && r.winner !== null && config.control[r.winner].who === "human" && config.control[1 - r.winner].who !== "human";
      const humanLost = r && r.winner !== null && config.control[r.winner].who !== "human";
      if (rv) setRivalLine({ text: humanWon ? rv.onLose : rv.onWin, key: Date.now() });
      if (humanWon) sfx.win();
      else if (humanLost) sfx.lose();
      else sfx.cheer(0.8);
      say2(r?.text ?? "That's the match.", true);
      if (config.mystery) setTimeout(() => mysApi.matchEnd(Boolean(humanWon), r?.text ?? "", () => onComplete(mm)), 2600);
      else setTimeout(() => onComplete(mm), 2600);
      bump();
      return;
    }
    if (res.inningsComplete) {
      showInningsBreak();
      return;
    }
    if (res.newBatter && !practice) {
      const bt = battingTeam(mm);
      setCard({ kind: "batter", title: "NEW BATTER", name: res.newBatter, detail: `Walks out for ${bt.name}`, stat: `${inn().runs}-${inn().wickets}`, color: "#f2f5fb", ink: "#0c1428", key: Date.now() });
    }
    if (res.overComplete) {
      const last = inn().overs[inn().overs.length - 1] ?? [];
      const runs = last.reduce((t, b) => t + b.runs, 0);
      const i = inn();
      if (!res.newBatter)
        setCard({
          kind: "over",
          title: `END OF OVER ${i.overs.length}`,
          name: `${runs} run${runs === 1 ? "" : "s"} from the over${res.maiden ? " · maiden" : ""}`,
          detail: last.map((b) => (b.label === "0" ? "•" : b.label)).join("  "),
          stat: `${battingTeam(mm).short} ${i.runs}-${i.wickets}`,
          color: "#f5c542",
          ink: "#0c1428",
          key: Date.now(),
        });
      if (Math.random() < 0.5) say2(`End of the over. ${battingTeam(mm).name}, ${i.runs} for ${i.wickets}.`);
      if (config.mystery && humanBatting()) {
        // Match Fixed: the dressing room between overs, with the case board
        setPhase("break");
        const need = runsNeeded(mm);
        const status = `${battingTeam(mm).short} ${i.runs}-${i.wickets} · need ${need} off ${ballsLeft(mm)}`;
        setTimeout(() => mysApi.overBreak(i.overs.length, status, () => nextBall()), 1500);
        bump();
        return;
      }
      setPhase("pause-over");
      return;
    }
    nextBall();
  };

  const showInningsBreak = () => {
    const mm = m();
    const first = mm.innings[0];
    const second = mm.innings[1];
    setPhase("break");
    const t2 = config.teams[second.team];
    const twoP = config.control[0].who === "human" && config.control[1].who === "human";
    const nextHumanBats = config.control[second.team].who === "human";
    setBreakInfo({
      title: "Innings break",
      lines: [
        `${config.teams[first.team].name} ${first.runs}/${first.wickets} (${oversText(first.balls)} ov)`,
        `${t2.name} need ${second.target} to win from ${config.overs * 6} balls`,
        twoP ? `Pass the device to ${config.control[second.team].label}.` : nextHumanBats ? "Your turn to chase. Read the length, trust your timing." : "Your turn with the ball. Pick your bowler, set the field, aim and release.",
      ],
      button: twoP ? `${config.control[second.team].label} ready` : "Start second innings",
    });
    say2(`Innings break. ${t2.name} need ${second.target} to win.`, true);
    bump();
  };

  // ---------- renderer: 3D (batter's eye / TV) or classic 2D; a new canvas each time, since one canvas can't switch between WebGL and 2D ----------
  const classic = settings.view === "classic";
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let r: Renderer | null = null;
    if (!classic) {
      try {
        r = createRenderer3D(canvas, () => {
          const v = settingsRef.current.view;
          if (v === "tv") return "tv";
          if (!humanBatting()) return "bowler";
          return v === "pov" ? "pov" : "behind";
        });
      } catch {
        r = null;
      }
    }
    if (!r) {
      try {
        r = createRenderer(canvas);
      } catch {
        r = null;
      }
    }
    rendererRef.current = r;
    return () => {
      r?.dispose();
      if (rendererRef.current === r) rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classic]);

  // ---------- main loop ----------
  useEffect(() => {
    startCrowd();
    nextBall();
    // Development-only hook for automated play-testing
    if (process.env.NODE_ENV !== "production") (window as unknown as { __lbl?: unknown }).__lbl = { rt, matchRef, swing: (s: ShotId | null) => swing(s), diff, ui: { setReview, setCard } };
    let raf = 0;
    const R = rt.current;
    R.last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(100, now - R.last);
      R.last = now;
      if (!pausedRef.current) step(dt);
      const scene = buildScene();
      if (!pausedRef.current && !R.replay && (R.phase === "runup" || R.phase === "flight" || R.phase === "follow" || R.phase === "aerial")) {
        R.rec.push(snapScene(scene));
        if (R.rec.length > 420) R.rec.shift();
      }
      const W = window.innerWidth;
      const H = window.innerHeight;
      try {
        rendererRef.current?.draw(scene, W, H, Math.min(window.devicePixelRatio || 1, 2));
      } catch (e) {
        console.error(e);
      }
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => {
      if (document.hidden) doPause(true);
    };
    document.addEventListener("visibilitychange", onVis);
    const onFs = () => setFs(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    onFs();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("fullscreenchange", onFs);
      stopCrowd();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setAudio({ master: settings.master, sfx: settings.sfx, crowd: settings.crowd, voice: settings.voice, muted: settings.muted });
  }, [settings]);

  const step = (dt: number) => {
    const R = rt.current;
    R.clock += dt;
    const el = R.clock - R.phaseAt;
    R.shake = Math.max(0, R.shake - dt / 600);
    R.excitement = Math.max(0, R.excitement - dt / 3000);

    switch (R.phase) {
      case "ready":
        if (!humanBowling() && !pickBowler && el > (tutorial && tutStep === 0 ? 1600 : 650) && !R.planPending && !mysApi.holding()) void startAiDelivery();
        break;
      case "runup": {
        const dur = RUNUP_MS[R.style];
        if (approachRef.current) {
          approachRef.current.style.setProperty("--pos", "0");
          approachRef.current.dataset.live = "0";
        }
        if (meterRef.current && R.meterAt !== null) {
          const v = R.accuracy === null ? meterValue(R.clock - R.meterAt) : null;
          if (v !== null) meterRef.current.style.left = `${v * 100}%`;
        }
        if (el >= dur) release();
        break;
      }
      case "flight": {
        const d = R.delivery!;
        const tGame = (R.clock - R.releaseAt) / 1000 / diff.timeScale;
        const p = ballAt(d, tGame);
        R.trail.push(p);
        if (R.trail.length > 10) R.trail.shift();
        if (!R.resolved) {
          const w = windows(bdiff);
          const bar = approachRef.current;
          if (bar && humanBatting()) {
            const S = R.contactT + w.late / 1000;
            bar.style.setProperty("--pos", String(Math.min(1, Math.max(0, tGame / S))));
            bar.style.setProperty("--c", String(R.contactT / S));
            bar.style.setProperty("--p", String(w.perfect / 1000 / S));
            bar.style.setProperty("--g", String(w.good / 1000 / S));
            bar.dataset.live = "1";
          }
          if (humanBatting()) {
            // An early swing resolves as the ball arrives; a late one resolves at once
            if (R.swing && tGame >= R.contactT - 0.01) resolve();
            else if (!R.swing && tGame > R.contactT + w.late / 1000) resolve();
          } else {
            const sw = R.aiSwing;
            const swingT = R.contactT + (sw?.deltaMs ?? 0) / 1000;
            if (sw?.shot && !R.swing && tGame >= swingT - 0.12) {
              R.swing = { shot: sw.shot, deltaMs: sw.deltaMs, at: R.clock };
              R.batter = { kind: "shot", shot: sw.shot, start: R.clock, timing: "good" };
            }
            if (tGame >= Math.max(R.contactT, swingT)) resolve();
          }
        } else if (R.phase === "flight") {
          // Not hit into the field: let the ball carry to the keeper / stumps
          const bowled = R.outcome?.wicket?.kind === "bowled";
          if ((bowled && p.y <= 0.05) || tGame >= endTime(d) || (R.outcome?.contact.kind === "defended" && tGame > R.contactT + 0.35)) {
            if (R.outcome?.contact.kind !== "defended" && !bowled) sfx.catch();
            finishBall();
          }
        }
        break;
      }
      case "follow":
        if (el >= FOLLOW_MS) setPhase("aerial");
        break;
      case "aerial": {
        const play = R.outcome!.play!;
        const speed = Math.max(1, play.duration / 5.5);
        const t = (el / 1000) * speed;
        if (play.catchAttempt && !(R as unknown as { _ca?: boolean })._ca && t >= play.catchAttempt.t) {
          (R as unknown as { _ca?: boolean })._ca = true;
          sfx.catch();
        }
        if (t >= play.duration + 0.5) {
          (R as unknown as { _ca?: boolean })._ca = false;
          finishBall();
        }
        break;
      }
      case "post": {
        if (R.replay) {
          R.replay.t += dt;
          if (R.replay.t >= R.replay.dur) endReplay();
          break;
        }
        if (!R.replayDone && el > 1100) {
          R.replayDone = true;
          if (shouldReplay()) {
            startReplay();
            break;
          }
        }
        if (el >= R.postHold && !mysApi.holding()) afterPost();
        break;
      }
      case "pause-over":
        if (el >= 1700) nextBall();
        break;
      default:
        break;
    }
  };

  /** Sixes and the dramatic wickets get a slow-motion replay (not in the tutorial or a 2-player game's quick flow). */
  const shouldReplay = () => {
    const R = rt.current;
    const o = R.outcome;
    if (!o || tutorial || !settings.replays === false || R.rec.length < 30 || mysApi.holding()) return false;
    if (o.batRuns === 6) return true;
    const k = o.wicket?.kind;
    return k === "bowled" || k === "caught" || k === "stumped";
  };

  const startReplay = () => {
    const R = rt.current;
    const frames = R.rec;
    const from = Math.max(frames[0].now, R.releaseAt - 300);
    // from just before release to ~1.6s after the ball was struck or passed the bat
    const hitAt = R.swing?.at ?? R.releaseAt + R.contactT * 1000 * diff.timeScale;
    const to = Math.min(frames[frames.length - 1].now, hitAt + 1600);
    if (to - from < 400) return;
    const speed = Math.max(REPLAY_SPEED, (to - from) / REPLAY_MAX);
    R.replay = { frames, t: 0, dur: (to - from) / speed, from, speed };
    setReplaying(true);
    sfx.whoosh();
  };

  const endReplay = () => {
    const R = rt.current;
    R.replay = null;
    // a short beat after the replay before the next ball
    R.phaseAt = R.clock - Math.max(0, R.postHold - 800);
    setReplaying(false);
  };

  /** The recorded scene at the replay's current moment, with the ball and clock interpolated for smooth slow motion. */
  const replayScene = (): SceneState => {
    const rp = rt.current.replay!;
    const t = rp.from + rp.t * rp.speed;
    const f = rp.frames;
    let i = 0;
    while (i < f.length - 2 && f[i + 1].now <= t) i++;
    const a = f[i];
    const b = f[Math.min(f.length - 1, i + 1)];
    const k = b.now > a.now ? Math.max(0, Math.min(1, (t - a.now) / (b.now - a.now))) : 0;
    const lerp = (x: number, y: number) => x + (y - x) * k;
    const ball = a.ball && b.ball ? { ...a.ball, x: lerp(a.ball.x, b.ball.x), y: lerp(a.ball.y, b.ball.y), z: lerp(a.ball.z, b.ball.z) } : a.ball;
    const aerial = a.aerial && b.aerial ? { ...a.aerial, t: lerp(a.aerial.t, b.aerial.t), runnerProgress: lerp(a.aerial.runnerProgress, b.aerial.runnerProgress) } : a.aerial;
    return {
      ...a,
      ball,
      aerial,
      bowler: { ...a.bowler, runUp: lerp(a.bowler.runUp, b.bowler.runUp), followThrough: lerp(a.bowler.followThrough, b.bowler.followThrough) },
      now: lerp(a.now, b.now),
      crowdExcitement: Math.max(a.crowdExcitement, 0.6),
      replay: Math.min(1, rp.t / rp.dur),
    };
  };

  const buildScene = (): SceneState => {
    const R = rt.current;
    if (R.replay) return replayScene();
    const i = inn();
    const batTeam = config.teams[i.team];
    const bowlTeam = config.teams[1 - i.team];
    const now = R.clock;
    let ball: SceneState["ball"] = null;
    let camera: SceneState["camera"] = "broadcast";
    let aerial: SceneState["aerial"] = null;
    let timingRing: SceneState["timingRing"] = null;
    let bounceMarker: SceneState["bounceMarker"] = null;
    const d = R.delivery;
    const el = now - R.phaseAt;

    if (d && R.phase === "flight") {
      const tGame = (now - R.releaseAt) / 1000 / diff.timeScale;
      const p = ballAt(d, tGame);
      ball = { ...p, visible: true };
      if (humanBatting() && !R.resolved && diff.ring !== "none") {
        const c = ballAt(d, R.contactT);
        const span = Math.max(0.32, windows(bdiff).perfect / 0.15 / 1000);
        timingRing = { x: c.x, y: c.y, z: c.z, t: Math.max(-1, Math.min(1, (tGame - R.contactT) / span)), style: diff.ring };
      }
      if (humanBatting() && diff.bounceMarker && d.bounce && tGame < d.airTime) bounceMarker = { ...d.bounce };
    } else if (R.phase === "follow" && R.outcome?.play) {
      const p = pathAt(R.outcome.play.ballPath, el / 1000);
      ball = { ...p, visible: true };
    } else if ((R.phase === "aerial" || (R.phase === "post" && R.outcome?.play)) && R.outcome?.play) {
      const play = R.outcome.play;
      const speed = Math.max(1, play.duration / 5.5);
      const t = R.phase === "aerial" ? Math.min(play.duration, (el / 1000) * speed) : play.duration;
      camera = R.phase === "aerial" || el < 900 ? "aerial" : "broadcast";
      aerial = { play, t, runnerProgress: runnerProgress(play, t) };
    }
    if (R.phase === "follow" || R.phase === "aerial") R.trail = [];

    let runUp = 0;
    let follow = 0;
    if (R.phase === "runup") runUp = Math.min(1, el / RUNUP_MS[R.style]);
    else if (R.phase === "flight" || R.phase === "follow") {
      runUp = 1;
      follow = Math.min(1, (now - R.releaseAt) / 900);
    }
    return {
      camera,
      groundId: config.groundId,
      time: config.time,
      pitch: config.pitch,
      battingKit: { primary: batTeam.primary, secondary: batTeam.secondary },
      fieldingKit: { primary: bowlTeam.primary, secondary: bowlTeam.secondary },
      fielders: R.fielders,
      bowler: { runUp, style: R.style, followThrough: follow },
      batter: R.batter,
      ball,
      ballTrail: R.phase === "flight" ? R.trail : [],
      bounceMarker,
      timingRing,
      stumpsBroken: R.stumps,
      aerial,
      flash: R.flash,
      crowdExcitement: R.excitement,
      umpireSignal: R.umpire,
      aimMarker: humanBowling() && (R.phase === "ready" || R.phase === "runup") ? R.aim : null,
      shake: R.shake,
      now,
    };
  };

  // ---------- input ----------
  const doPause = (p: boolean) => {
    if (rt.current.phase === "end") return;
    pausedRef.current = p;
    setPaused(p);
    if (p) window.speechSynthesis?.cancel();
  };

  const cycleView = () => {
    const next = NEXT_VIEW[settingsRef.current.view] ?? "behind";
    onSettings({ view: next });
  };

  const toggleRunning = () => {
    const next: RunningMode = runningRef.current === "safe" ? "aggressive" : "safe";
    runningRef.current = next;
    setRunning(next);
    onSettings({ running: next });
  };

  /** Aim pad: the lower part of the screen maps to the pitch (up = fuller/towards the batter is the top). */
  const aimAt = (clientX: number, clientY: number) => {
    const R = rt.current;
    if (!humanBowling() || (R.phase !== "ready" && R.phase !== "runup")) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const v = clamp((clientY - H * 0.4) / (H * 0.5), 0, 1); // 0 at the top of the zone = yorker, 1 = bouncer
    R.aim = { x: clamp(((clientX - W / 2) / (W * 0.3)) * 1.1 - 0.12, -1.3, 1.0), y: 0.5 + v * 11 };
    bump();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === "Escape" || e.key === "p" || e.key === "P") {
        doPause(!pausedRef.current);
        return;
      }
      if (pausedRef.current) return;
      if (mysApi.blocking()) return;
      if (config.mystery && mysApi.holding()) {
        // a clue card or intercepted text is on screen: F flags, N passes, Enter dismisses a text
        if (e.key === "f" || e.key === "F") mysApi.flag();
        else if (e.key === "n" || e.key === "N") mysApi.pass();
        else if (e.key === "Enter" || e.key === " ") mysApi.ack();
        e.preventDefault();
        return;
      }
      if (rt.current.replay) {
        // any key skips the replay
        rt.current.replay.t = rt.current.replay.dur;
        return;
      }
      if (e.key === "r" || e.key === "R") toggleRunning();
      if (e.key === "c" || e.key === "C") cycleView();
      if (e.key === "g" || e.key === "G") setDugoutOpen((v) => !v);
      if (rt.current.phase === "read") {
        const r: Record<string, Read> = { "1": "full", "2": "good", "3": "short" };
        if (r[e.key]) pickRead(r[e.key]);
        else if (e.key === "Enter" || e.key === " ") pickRead(null);
        e.preventDefault();
        return;
      }
      if (humanBatting()) {
        const ARROWS: Record<string, ArrowDir> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", a: "left", d: "right", w: "up", s: "down", A: "left", D: "right", W: "up", S: "down" };
        const dir = ARROWS[e.key];
        if (dir) {
          e.preventDefault();
          arrowSwing(dir, e.shiftKey || loftRef.current);
          return;
        }
        if (e.key === "Shift" || e.key === "l" || e.key === "L") {
          setLoft((v) => !v);
          return;
        }
        const n = /^Numpad([1-9])$/.exec(e.code)?.[1] ?? (/^[1-9]$/.test(e.key) ? e.key : null);
        if (n && KEY_SHOT[n]) {
          e.preventDefault();
          swing(KEY_SHOT[n]);
        }
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          swing(null);
        }
      } else if (humanBowling()) {
        const R = rt.current;
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          humanBowl();
        }
        if (R.phase === "ready") {
          if (e.key === "ArrowLeft") R.aim.x = clamp(R.aim.x - 0.1, -1.3, 1);
          if (e.key === "ArrowRight") R.aim.x = clamp(R.aim.x + 0.1, -1.3, 1);
          if (e.key === "ArrowUp") R.aim.y = clamp(R.aim.y + 0.5, 0.4, 11.5);
          if (e.key === "ArrowDown") R.aim.y = clamp(R.aim.y - 0.5, 0.4, 11.5);
          const opts = STYLE_DELIVERIES[R.style];
          const n = Number(e.key);
          if (n >= 1 && n <= opts.length) setDelType(opts[n - 1]);
          bump();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await document.documentElement.requestFullscreen({ navigationUI: "hide" });
        await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape").catch(() => undefined);
      }
    } catch {
      /* not supported (e.g. iPhone Safari) */
    }
  };

  const restart = () => {
    matchRef.current = createMatch(config);
    rt.current = freshRuntime();
    rt.current.last = performance.now();
    setNets({ balls: 0, runs: 0, outs: 0, perfect: 0 });
    setToast(null);
    setBanner(null);
    setBreakInfo(null);
    setPickBowler(false);
    setTutStep(0);
    setCard(null);
    setReview(null);
    setSpeedGun(null);
    overCardRef.current = "";
    doPause(false);
    nextBall();
  };

  const simulate = () => {
    const mm = m();
    const start = mm.current;
    simulateInnings(mm);
    doPause(false);
    rt.current.applied = { overComplete: false, inningsComplete: mm.current !== start || Boolean(mm.result), matchComplete: Boolean(mm.result), newBatter: null, milestone: null, maiden: false, hatTrick: false };
    afterPost();
  };

  // Keep the bowling-style deliveries valid when the bowler changes
  const styleNow = rt.current.style;
  useEffect(() => {
    const opts = STYLE_DELIVERIES[styleNow];
    if (!opts.includes(delType)) setDelType(opts[0]);
  }, [styleNow, delType]);

  // ---------- HUD ----------
  const mm = m();
  const i = inn();
  const bt = config.teams[i.team];
  const need = runsNeeded(mm);
  const left = ballsLeft(mm);
  const phase = rt.current.phase;
  const batting = humanBatting();
  const bowling = humanBowling();
  const canSim = !practice && !tutorial && !config.challengeId && !config.mystery && phase !== "end";
  const twoP = config.control[0].who === "human" && config.control[1].who === "human";

  return (
    <div
      className={styles.root}
      data-replay={replaying ? "1" : undefined}
      onPointerDown={(e) => {
        unlockAudio();
        if (e.target === canvasRef.current) aimAt(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.buttons && e.target === canvasRef.current) aimAt(e.clientX, e.clientY);
      }}
    >
      <canvas key={classic ? "2d" : "3d"} ref={canvasRef} className={styles.canvas} />

      {/* Broadcast scorebar */}
      <Scorebar
        team={bt}
        opp={config.teams[1 - i.team]}
        inn={i}
        overs={config.overs}
        need={need}
        ballsLeft={left}
        practice={practice}
        diffName={diff.name}
      />

      {rv && phase !== "end" ? (
        <RivalStrip rival={rv} line={rivalLine} need={need} ballsLeft={config.overs * 6 - i.balls} wickets={config.wickets - i.wickets} level={config.lastOver!.level} read={readResult} />
      ) : null}
      {mys.ui}
      {readCard && phase === "read" ? <ReadCard rival={rv!} tell={readCard.tell} first={config.lastOver?.level === 1 && readCard.ball < 2} onPick={pickRead} /> : null}

      {/* Top-right controls */}
      <div className={styles.topRight}>
        {!tutorial && (
          <button className={`${styles.chip} ${styles.chipSm} ${styles.dugoutBtn} ${dugoutOpen ? styles.dugoutBtnOn : ""}`} onClick={() => setDugoutOpen((v) => !v)} aria-pressed={dugoutOpen} aria-label="AI Dugout: see what the AI agents are doing (G)">
            <span className={`${styles.aiDot} ${styles.aiDotOn}`} aria-hidden />
            <span className={styles.viewName}>AI Dugout</span>
            <span className={styles.dugoutShort}>AI</span>
            {dugout.length ? <b className={styles.dugoutCount}>{dugout.length}</b> : null}
          </button>
        )}
        <button className={`${styles.chip} ${styles.chipSm} ${styles.viewBtn}`} onClick={cycleView} aria-label={`Camera: ${VIEW_NAME[settings.view] ?? "Broadcast"}. Change camera (C)`}>
          <IconCam /> <span className={styles.viewName}>{VIEW_NAME[settings.view] ?? "Broadcast"}</span>
        </button>
        <button className={styles.iconBtn} aria-label={settings.muted ? "Unmute" : "Mute"} onClick={() => onSettings({ muted: !settings.muted })}>
          {settings.muted ? <IconMute /> : <IconSound />}
        </button>
        <button className={styles.iconBtn} aria-label={fs ? "Exit full screen" : "Full screen"} onClick={toggleFullscreen}>
          <IconFs exit={fs} />
        </button>
        <button className={styles.iconBtn} aria-label="Pause" onClick={() => doPause(true)}>
          <IconPause />
        </button>
      </div>

      {/* Commentary + toast */}
      {commentary && !rv && <div className={styles.commentary}>{commentary}</div>}
      {toast && (
        <div key={toast.key} className={`${styles.toast} ${styles["tone_" + toast.tone]}`}>
          <b>{toast.head}</b>
          <span>{toast.text}</span>
        </div>
      )}
      {timingChip && batting && <TimingMeter key={timingChip.key} timing={timingChip.timing} ms={timingChip.ms} win={windows(bdiff)} />}
      {speedGun && phase !== "ready" && phase !== "plan" && <SpeedGun kmh={speedGun.kmh} name={speedGun.name} style={speedGun.style} />}
      {replaying && (
        <button
          className={styles.replaySkip}
          aria-label="Skip the replay"
          onClick={() => {
            const rp = rt.current.replay;
            if (rp) rp.t = rp.dur;
          }}
        />
      )}
      {review && (phase === "post" || phase === "pause-over") && (review.kind === "track" ? <BallTracking d={review.d} out={review.out} /> : <PitchMap d={review.d} />)}
      {card && <EventCard key={card.key} c={card} onDone={() => setCard(null)} />}
      {banner && (
        <div key={banner.key} className={styles.banner} onAnimationEnd={() => setBanner(null)}>
          <b>{banner.title}</b>
          <span>{banner.sub}</span>
        </div>
      )}

      {practice && batting && (
        <div className={styles.netsCard}>
          <b>NETS</b> {nets.runs} runs · {nets.balls} balls · {nets.outs} out · {nets.perfect} perfect
        </div>
      )}

      <Dugout entries={dugout} brain={brain} brainBalls={brainBalls} onForget={forgetMe} open={dugoutOpen} onClose={() => setDugoutOpen(false)} />

      {tutorial && <TutorialTip step={tutStep} />}

      {/* Batting controls */}
      {batting && phase !== "end" && phase !== "break" && (
        <div className={styles.batPad}>
          <div className={styles.meters}>
            <div className={`${styles.legend} ${legend >= 100 ? styles.legendFull : ""}`} aria-label={`Legend meter ${legend} percent`}>
              <span className={styles.legendFill} style={{ width: `${legend}%` }} />
              <b>{legend >= 100 ? "LEGEND SHOT READY" : "LEGEND METER"}</b>
            </div>
            {diff.ring !== "none" && (
              <div ref={approachRef} className={styles.approach} aria-hidden>
                <span className={styles.approachGood} />
                <span className={styles.approachPerfect} />
                <span className={styles.approachBall} />
                <small className={styles.approachLabel}>HIT IN THE GOLD</small>
              </div>
            )}
          </div>
          <ArrowPad loft={loft} onLoft={() => setLoft(!loftRef.current)} hint={hint ? arrowFor(hint) : null} onArrow={(dir) => arrowSwing(dir, loftRef.current)} />
          <button
            className={styles.hitBtn}
            onPointerDown={(e) => {
              e.preventDefault();
              swing(null);
            }}
          >
            <span className={styles.hitRing} aria-hidden />
            SAFE
            <small>auto shot, no bonus · Space</small>
          </button>
          <button className={`${styles.runBtn} ${running === "aggressive" ? styles.runAgg : ""}`} onClick={toggleRunning}>
            Running: <b>{running === "safe" ? "Safe" : "Aggressive"}</b> <small>R</small>
          </button>
        </div>
      )}

      {/* Bowling controls */}
      {bowling && phase !== "end" && phase !== "break" && (
        <div className={styles.bowlPad}>
          <div className={styles.delCol}>
            {STYLE_DELIVERIES[rt.current.style].map((t, k) => (
              <button key={t} className={`${styles.chip} ${delType === t ? styles.chipOn : ""}`} onClick={() => setDelType(t)} disabled={phase !== "ready"}>
                <small>{k + 1}</small> {DELIVERY_NAME[t]}
              </button>
            ))}
          </div>
          <div className={styles.aimInfo}>
            <span>
              <b>{lengthCat(rt.current.aim.y)}</b> length · <b>{lineCat(rt.current.aim.x)}</b> line
            </span>
            <small>Drag on the field to aim: up fuller, down shorter · arrows</small>
          </div>
          <div className={styles.bowlRight}>
            <button
              className={`${styles.chip} ${styles.chipSm} ${settings.coach ? styles.coachOn : ""}`}
              onClick={() => {
                const on = !settings.coach;
                onSettings({ coach: on });
                if (on && phase === "ready") void fetchAdvice();
                else {
                  adviceSeq.current++;
                  setAdvice(null);
                }
              }}
              aria-pressed={settings.coach}
            >
              Coach mode: <b>{settings.coach ? "On" : "Off"}</b>
            </button>
            <button
              className={`${styles.chip} ${styles.chipSm}`}
              onClick={() => setField(FIELDS[(FIELDS.indexOf(field) + 1) % FIELDS.length])}
              disabled={phase !== "ready"}
            >
              Field: <b>{FIELD_NAME[field]}</b> <small>change</small>
            </button>
            <button
              className={styles.bowlBtn}
              onPointerDown={(e) => {
                e.preventDefault();
                humanBowl();
              }}
              disabled={!(phase === "ready" || (phase === "runup" && rt.current.accuracy === null))}
            >
              {phase === "runup" ? "RELEASE" : "BOWL"}
              <small>{phase === "runup" ? "stop the needle in the gold" : "Space"}</small>
            </button>
          </div>
        </div>
      )}
      {bowling && phase === "ready" && advice && !pickBowler && (
        <div className={styles.advice} role="dialog" aria-label="AI captain's suggestion">
          <div className={styles.adviceHead}>
            <span>AI CAPTAIN SUGGESTS</span>
            {advice.status === "ready" && <small>{advice.plan.source === "claude" ? "Claude" : "Rule captain"} · needs your OK</small>}
          </div>
          {advice.status === "loading" ? (
            <p className={styles.adviceWait}>Reading the batter...</p>
          ) : (
            <>
              <p className={styles.advicePlan}>
                <b>{DELIVERY_NAME[advice.plan.type]}</b>
                {!["yorker", "bouncer", "stock"].includes(advice.plan.type) ? ` · ${LENGTH_WORD[advice.plan.length]}` : ""} · {LINE_WORD[advice.plan.line]} · <b>{FIELD_NAME[advice.plan.field]}</b> field
              </p>
              {advice.plan.reason && <p className={styles.adviceWhy}>{advice.plan.reason}</p>}
              <div className={styles.adviceBtns}>
                <button
                  className={styles.adviceYes}
                  onClick={() => {
                    const plan = advice.plan;
                    applyAdvice(plan);
                    humanBowl(plan);
                  }}
                >
                  Approve &amp; bowl
                </button>
                <button
                  className={styles.adviceEdit}
                  onClick={() => {
                    applyAdvice(advice.plan);
                    setAdvice(null);
                  }}
                >
                  Edit first
                </button>
                <button
                  className={styles.adviceNo}
                  onClick={() => {
                    rt.current.approved = null;
                    setAdvice(null);
                  }}
                >
                  Skip
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {bowling && phase === "runup" && rt.current.meterAt !== null && (
        <div className={styles.meter}>
          <div className={styles.meterSweet} />
          <div ref={meterRef} className={styles.meterNeedle} />
        </div>
      )}

      {/* Bowler picker */}
      {pickBowler && (
        <div className={styles.modalWrap}>
          <div className={styles.modal}>
            <h2>Who bowls over {Math.floor(i.balls / 6) + 1}?</h2>
            <div className={styles.pickList}>
              {eligibleBowlers(mm).map((bi) => {
                const b = i.bowlers[bi];
                return (
                  <button
                    key={bi}
                    className={styles.pickRow}
                    onClick={() => {
                      setBowler(mm, bi);
                      (i as unknown as { _picked?: number })._picked = i.balls;
                      setPickBowler(false);
                      nextBall();
                    }}
                  >
                    <b>{b.name}</b>
                    <span>{STYLE_NAME[b.style]}</span>
                    <span>
                      {b.wickets}-{b.runs} ({oversText(b.balls)})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Innings break */}
      {breakInfo && (
        <div className={styles.modalWrap}>
          <div className={styles.modal}>
            <h2>{breakInfo.title}</h2>
            {breakInfo.lines.map((l, k) => (
              <p key={k}>{l}</p>
            ))}
            <button
              className={styles.primary}
              onClick={() => {
                setBreakInfo(null);
                nextBall();
              }}
            >
              {breakInfo.button}
            </button>
          </div>
        </div>
      )}

      {/* Pause */}
      {paused && (
        <div className={styles.modalWrap}>
          <div className={styles.modal}>
            <h2>Paused</h2>
            <p className={styles.dim}>
              {config.teams[0].name} v {config.teams[1].name} · {diff.name}
              {twoP ? " · 2 players" : ""}
            </p>
            <button className={styles.primary} onClick={() => doPause(false)}>
              Resume
            </button>
            <button className={styles.secondary} onClick={restart}>
              Restart
            </button>
            {canSim && (
              <button className={styles.secondary} onClick={simulate}>
                Simulate this innings
              </button>
            )}
            <div className={styles.sliders}>
              <label>
                Volume
                <input type="range" min={0} max={1} step={0.05} value={settings.master} onChange={(e) => onSettings({ master: Number(e.target.value) })} />
              </label>
              <label>
                Crowd
                <input type="range" min={0} max={1} step={0.05} value={settings.crowd} onChange={(e) => onSettings({ crowd: Number(e.target.value) })} />
              </label>
              <label className={styles.check}>
                <input type="checkbox" checked={settings.voice} onChange={(e) => onSettings({ voice: e.target.checked })} /> Umpire and commentary voice
              </label>
            </div>
            <div className={styles.keys}>
              Batting: arrows or WASD to hit · Shift to loft · Space auto shot · 1-9 pro shots | Bowling: arrows aim · Space bowl | C camera · R running · Esc pause
            </div>
            <button className={styles.danger} onClick={onExit}>
              Quit to menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- pieces ----------

const ARROW_UI: { dir: ArrowDir; label: string; key: string; rot: number }[] = [
  { dir: "up", label: "Straight", key: "↑", rot: 0 },
  { dir: "left", label: "Leg side", key: "←", rot: -90 },
  { dir: "down", label: "Block", key: "↓", rot: 180 },
  { dir: "right", label: "Off side", key: "→", rot: 90 },
];

function ArrowPad({ loft, onLoft, hint, onArrow }: { loft: boolean; onLoft: () => void; hint: { dir: ArrowDir; loft: boolean } | null; onArrow: (d: ArrowDir) => void }) {
  return (
    <div className={styles.arrowPad} role="group" aria-label="Batting: pick a direction; Loft hits it in the air">
      {ARROW_UI.map((a) => (
        <button
          key={a.dir}
          className={`${styles.arrowKey} ${styles["arrow_" + a.dir]} ${hint?.dir === a.dir ? styles.shotHint : ""}`}
          aria-label={`${a.label}${loft && a.dir !== "down" ? ", lofted" : ""} (${a.key} key)`}
          onPointerDown={(e) => {
            e.preventDefault();
            onArrow(a.dir);
          }}
        >
          <svg viewBox="0 0 20 20" aria-hidden style={{ transform: `rotate(${a.rot}deg)` }}>
            {a.dir === "down" ? (
              <rect x="6" y="4" width="8" height="12" rx="1.5" fill="currentColor" />
            ) : (
              <path d="M10 17 V4 M4.5 9.5 L10 3.5 L15.5 9.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={loft ? "3 2.4" : undefined} />
            )}
          </svg>
          <span>{a.label}</span>
        </button>
      ))}
      <button className={`${styles.loftKey} ${loft ? styles.loftOn : ""} ${hint?.loft ? styles.shotHint : ""}`} aria-pressed={loft} onPointerDown={(e) => { e.preventDefault(); onLoft(); }}>
        LOFT {loft ? "ON" : "off"}
        <small>Shift · goes for six</small>
      </button>
    </div>
  );
}

function IconCam() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
      <path d="M3 7h12a2 2 0 0 1 2 2v1.5L21 8v8l-4-2.5V15a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" fill="currentColor" />
    </svg>
  );
}

/** Lower-third cards wait for the big in-stadium FOUR / SIX / OUT flash to clear. */
const CARD_DELAY = 1250;
const plural = (n: number, w: string) => (n > 0 ? `${n} ${w}${n === 1 ? "" : w === "six" ? "es" : "s"}` : null);

const LINE_AIM: Record<string, number> = { wide: -0.7, off: -0.3, stumps: 0, leg: 0.3 };
const LENGTH_AIM: Record<string, number> = { yorker: 0.8, full: 2.6, good: 5.2, short: 8.2, bouncer: 10.4 };
const LENGTH_WORD: Record<string, string> = { yorker: "yorker length", full: "full", good: "good length", short: "short", bouncer: "bouncer" };
const LINE_WORD: Record<string, string> = { wide: "wide of off", off: "off stump", stumps: "at the stumps", leg: "on the pads" };

const BUILD_UP = [
  "Runs in, the field set exactly as the captain wants…",
  "The captain has a plan for this over. Here it comes…",
  "Fielders walking in as the bowler charges in…",
  "A quick word with the captain, and away we go…",
];

const DISMISSAL_WORD: Record<string, string> = { bowled: "bowled", caught: "caught", lbw: "lbw", runout: "run out", stumped: "stumped" };

const TUTORIAL = [
  { t: "Welcome to the middle", b: "Watch the ball out of the bowler's hand. A ring closes on the ball as it reaches you: play your shot as it turns gold." },
  { t: "Pick a direction", b: "Press an arrow as the ball arrives: ↑ straight, ← leg side, → off side, ↓ block. The game plays the right shot for that ball. The glowing arrow suits this ball." },
  { t: "Timing is everything", b: "Perfect timing threads the gaps. Early or late, and the ball goes in the air or misses." },
  { t: "Go big", b: "Hold Shift (or tap LOFT) with an arrow to hit it in the air. Time it perfectly and it's six. Shift + ← pulls short balls and hooks bouncers." },
  { t: "Run smart", b: "Toggle Running: Safe takes easy runs, Aggressive steals extra ones but risks a run-out." },
  { t: "You're ready", b: "Finish the over. Higher difficulties remove the guides: no landing marker, smaller timing ring, smarter bowlers." },
];

function TutorialTip({ step }: { step: number }) {
  const s = TUTORIAL[Math.min(step, TUTORIAL.length - 1)];
  return (
    <div className={styles.tutorial}>
      <small>
        Tutorial {Math.min(step + 1, TUTORIAL.length)}/{TUTORIAL.length}
      </small>
      <b>{s.t}</b>
      <span>{s.b}</span>
    </div>
  );
}

const IconSound = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
    <path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" />
  </svg>
);
const IconMute = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
    <path d="M16 9l5 6M21 9l-5 6" />
  </svg>
);
const IconPause = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
);
const IconFs = ({ exit }: { exit: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
    {exit ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
  </svg>
);

// ---------- helpers ----------

function freshRuntime(): Runtime {
  return {
    clock: 0,
    last: 0,
    phase: "ready",
    phaseAt: 0,
    plan: null,
    style: "pace",
    delivery: null,
    releaseAt: 0,
    contactT: 0,
    swing: null,
    aiSwing: null,
    outcome: null,
    applied: null,
    resolved: false,
    fielders: [],
    batter: { kind: "stance" },
    trail: [],
    flash: null,
    umpire: null,
    stumps: null,
    shake: 0,
    excitement: 0,
    aim: { x: -0.12, y: 5.2 },
    meterAt: null,
    accuracy: null,
    planPending: false,
    postHold: 1300,
    approved: null,
    rec: [],
    replay: null,
    replayDone: false,
  };
}

/** Release meter: needle sweeps 0..1..0; 0.5 is perfect. */
const meterValue = (ms: number) => 0.5 - 0.5 * Math.cos((ms / 520) * Math.PI);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const pickOne = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function pathAt(path: { t: number; x: number; y: number; z: number }[], t: number): Vec3 {
  if (!path.length) return { x: 0, y: 0.5, z: 1 };
  if (t <= path[0].t) return path[0];
  for (let k = 1; k < path.length; k++) {
    if (path[k].t >= t) {
      const a = path[k - 1];
      const b = path[k];
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
    }
  }
  return path[path.length - 1];
}

function runnerProgress(play: NonNullable<BallOutcome["play"]>, t: number): number {
  let prev = 0;
  const times = play.runTimes;
  for (let k = 0; k < times.length; k++) {
    if (t < times[k]) return k + (t - prev) / Math.max(0.01, times[k] - prev);
    prev = times[k];
  }
  if (play.runOut) return times.length + Math.min(0.9, (t - prev) / 3);
  return times.length;
}
