"use client";
// MATCH FIXED on screen: the case HUD (flags, clues), the TV cutaways where the fixing signals show up,
// intercepted texts, the noir case board between overs (question suspects, connect evidence to catch
// a lie), the accusation, and the newspaper front page that tells you how it ended.
// Made by Darsh Shah and Vion Dsouza.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { sfx } from "@/lib/game/sound";
import {
  CULPRITS,
  caseLevel,
  SUSPECTS,
  SUSPECT_ORDER,
  findLie,
  flagClue,
  incidentText,
  makeCase,
  saveVerdict,
  verdictStars,
  type Case,
  type CaseLevel,
  type Clue,
  type Incident,
  type Statement,
  type Suspect,
  type SuspectId,
  type Verdict,
} from "@/lib/game/mystery";
import type { Delivery, MatchConfig } from "@/lib/game/types";
import styles from "./mystery.module.css";

// ---------- portraits ----------

export type Mood = "calm" | "nervous" | "caught" | "smirk";

export function SuspectFace({ s, size = 96, mood = "calm", className }: { s: Suspect; size?: number; mood?: Mood; className?: string }) {
  const L = s.look;
  const id = `bg-${s.id}`;
  const brow = mood === "nervous" ? "M33 47l9-3 M58 44l9 3" : mood === "caught" ? "M33 45l9 2 M58 47l9-2" : mood === "smirk" ? "M33 46l9-1 M58 44l9 1" : "M33 46l9-1 M58 45l9 1";
  const mouth =
    mood === "nervous" ? "M43 72q7-3 14 0" : mood === "caught" ? "M42 74q8-6 16 0" : mood === "smirk" ? "M42 71q9 4 16-3" : "M43 71q7 3 14 0";
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 100 120" aria-hidden className={className}>
      <defs>
        <radialGradient id={id} cx="50%" cy="35%" r="75%">
          <stop offset="0" stopColor="#3a3d47" />
          <stop offset="1" stopColor="#101116" />
        </radialGradient>
      </defs>
      <rect width="100" height="120" fill={`url(#${id})`} />
      {/* shoulders */}
      <path d="M8 120c3-20 18-30 42-30s39 10 42 30z" fill={L.kit} />
      {L.tie ? (
        <>
          <path d="M40 90l10 12 10-12z" fill="#f2efe6" />
          <path d="M47 94h6l2 22-5 4-5-4z" fill={L.tie} />
        </>
      ) : (
        <path d="M38 91q12 10 24 0" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="2" />
      )}
      {L.hat === "umpire" ? <path d="M34 98l6-6h20l6 6" fill="none" stroke="#1d1d1d" strokeWidth="2" /> : null}
      {/* neck + head */}
      <rect x="43" y="74" width="14" height="18" rx="4" fill={L.skin} />
      {L.style === "long" ? <path d="M24 60c0-24 11-36 26-36s26 12 26 36v26H24z" fill={L.hair} /> : null}
      <ellipse cx="50" cy="56" rx="19" ry="23" fill={L.skin} />
      <ellipse cx="31" cy="58" rx="3" ry="5" fill={L.skin} />
      <ellipse cx="69" cy="58" rx="3" ry="5" fill={L.skin} />
      {/* hair */}
      {L.style === "short" ? <path d="M31 50c0-15 8-22 19-22s19 7 19 22c-4-6-11-9-19-9s-15 3-19 9z" fill={L.hair} /> : null}
      {L.style === "side" ? <path d="M31 52c-1-16 8-24 20-24 10 0 18 6 18 20-6-7-12-10-22-9 2 3 1 6-2 8-4-1-10 0-14 5z" fill={L.hair} /> : null}
      {L.style === "bald" ? <path d="M31 58c0-5 1-8 3-10 M69 58c0-5-1-8-3-10" stroke={L.hair} strokeWidth="4" fill="none" strokeLinecap="round" /> : null}
      {L.style === "long" ? <path d="M30 52c1-15 9-23 20-23s19 8 20 23c-5-7-11-11-20-11s-15 4-20 11z" fill={L.hair} /> : null}
      {/* face */}
      <path d={brow} stroke="#1a1410" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <ellipse cx="42" cy="54" rx="2.2" ry={mood === "caught" ? 2.8 : 2.3} fill="#141414" />
      <ellipse cx="58" cy="54" rx="2.2" ry={mood === "caught" ? 2.8 : 2.3} fill="#141414" />
      <path d="M50 56q-2 7 1 9" stroke="rgba(0,0,0,.25)" strokeWidth="1.5" fill="none" />
      {L.beard ? <path d="M32 62c2 14 9 20 18 20s16-6 18-20c-3 5-8 7-18 7s-15-2-18-7z" fill={L.hair} opacity=".85" /> : null}
      <path d={mouth} stroke="#4a1f14" strokeWidth="2" strokeLinecap="round" fill="none" />
      {mood === "nervous" || mood === "caught" ? <path d="M66 44q2 4 0 7q-2-3 0-7z" fill="#bfe3ff" opacity=".85" /> : null}
      {L.glasses ? (
        <g fill="rgba(200,220,255,.12)" stroke="#121212" strokeWidth="1.8">
          <rect x="35" y="49" width="13" height="10" rx="3" />
          <rect x="52" y="49" width="13" height="10" rx="3" />
          <path d="M48 53h4" />
        </g>
      ) : null}
      {/* hats */}
      {L.hat === "cap" ? (
        <>
          <path d="M30 44c0-13 9-19 20-19s20 6 20 19z" fill={L.kit} />
          <path d="M28 44h44l12 4H28z" fill={L.kit} stroke="rgba(0,0,0,.35)" strokeWidth="1" />
        </>
      ) : null}
      {L.hat === "umpire" ? (
        <>
          <ellipse cx="50" cy="40" rx="32" ry="6" fill="#ece6d4" stroke="rgba(0,0,0,.25)" />
          <path d="M33 40c0-11 7-17 17-17s17 6 17 17z" fill="#f4efe0" />
          <rect x="33" y="35" width="34" height="4" fill="#20232c" />
        </>
      ) : null}
      {L.hat === "helmet" ? (
        <>
          <path d="M28 52c0-18 10-28 22-28s22 10 22 28l-4 2H32z" fill="#17306b" />
          <path d="M30 50h40" stroke="#c9ced8" strokeWidth="2" />
          <g stroke="#c9ced8" strokeWidth="1.6" fill="none">
            <path d="M32 60q18 30 36 0" />
            <path d="M33 66h34 M36 72h28" />
            <path d="M44 60v20 M56 60v20" />
          </g>
        </>
      ) : null}
      {L.phones ? (
        <g>
          <rect x="68" y="50" width="9" height="16" rx="2" fill="#0c0c0c" stroke="#5b8cff" strokeWidth="1" />
          <rect x="14" y="98" width="10" height="17" rx="2" fill="#0c0c0c" stroke="#62d48a" strokeWidth="1" transform="rotate(-12 19 106)" />
          <rect x="74" y="100" width="10" height="17" rx="2" fill="#0c0c0c" stroke="#ff6b6b" strokeWidth="1" transform="rotate(14 79 108)" />
        </g>
      ) : null}
    </svg>
  );
}

// ---------- small bits ----------

function Type({ text, speed = 22, onDone, className }: { text: string; speed?: number; onDone?: () => void; className?: string }) {
  const [n, setN] = useState(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    let i = 0;
    const t = window.setInterval(() => {
      i += 1;
      setN(i);
      if (i % 3 === 0) sfx.typeTick();
      if (i >= text.length) {
        window.clearInterval(t);
        done.current?.();
      }
    }, speed);
    return () => window.clearInterval(t);
  }, [text, speed]);
  return (
    <span className={className}>
      {text.slice(0, n)}
      {n < text.length ? <i className={styles.caret} aria-hidden /> : null}
    </span>
  );
}

const first = (id: SuspectId) => (id === "fan" ? "Phone Man" : SUSPECTS[id].name.split(" ")[0]);
const CLUE_ICON: Record<Clue["icon"], string> = { text: "✉", flag: "⚑", cam: "◉", panic: "!" };

// ---------- the hook MatchView uses ----------

interface Board {
  mode: "break" | "final";
  over: number;
  status: string;
  last: boolean;
  done: () => void;
}

export interface MysteryApi {
  onRelease: (d: Delivery, over: number, bowlerName: string) => void;
  onResolved: () => void;
  flag: () => void;
  /** is this over the one where the captain must bowl (his signal is a no-ball)? */
  captainOver: (over: number) => boolean;
  overBreak: (over: number, status: string, done: () => void) => void;
  matchEnd: (won: boolean, status: string, done: () => void) => void;
  blocking: () => boolean;
  /** a clue card or intercepted text is waiting for the player: the next ball must wait too */
  holding: () => boolean;
  /** "Nothing odd": pass on the clue card */
  pass: (timedOut?: boolean) => void;
  /** dismiss the intercepted text */
  ack: () => void;
}

export function useMystery(config: MatchConfig | null): { api: MysteryApi; ui: ReactNode } {
  const on = Boolean(config?.mystery);
  const levelN = config?.mystery?.level ?? 1;
  const [L] = useState<CaseLevel>(() => caseLevel(levelN));
  const [kase] = useState<Case>(() => makeCase(config?.seed ?? 1, levelN));
  const FLAGS = L.flags;
  const [clues, setClues] = useState<Clue[]>([]);
  const [notes, setNotes] = useState<Statement[]>([]);
  const [exposed, setExposed] = useState<string[]>([]);
  const [flagsLeft, setFlagsLeft] = useState(FLAGS);
  const [cutaway, setCutaway] = useState<{ inc: Incident; key: number; ball: number } | null>(null);
  const [phone, setPhone] = useState<{ clue: Clue; to: string; key: number; hold?: boolean } | null>(null);
  const [toast, setToast] = useState<{ text: string; good: boolean; key: number } | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [qLeft, setQLeft] = useState(L.questions);
  const [ending, setEnding] = useState<{ v: Verdict; done: () => void; status: string } | null>(null);

  const R = useRef({
    count: { over: 0, n: 0 },
    pending: null as Incident | null,
    flaggable: null as Incident | null,
    found: new Set<SuspectId>(),
    flags: FLAGS,
    open: false,
    // the first intercepted text holds the first ball until it's read
    hold: Boolean(config?.mystery),
    card: false,
    phoneHold: false,
    decideTimer: 0,
    panicSent: false,
    won: false,
    timers: [] as number[],
  });

  const later = (fn: () => void, ms: number) => {
    R.current.timers.push(window.setTimeout(fn, ms));
  };
  useEffect(() => {
    const timers = R.current.timers;
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  const addClue = (c: Clue) => setClues((cs) => (cs.some((x) => x.id === c.id) ? cs : [...cs, c]));
  const say = (text: string, good: boolean) => setToast({ text, good, key: Date.now() });

  // The first intercepted text arrives as you walk out, and the first ball waits until you've read it
  useEffect(() => {
    if (!on) return;
    const t = window.setTimeout(() => {
      addClue(kase.texts.first);
      R.current.phoneHold = true;
      setPhone({ clue: kase.texts.first, to: "Unknown → Phone #2", key: Date.now(), hold: true });
      sfx.buzz();
    }, 500);
    return () => window.clearTimeout(t);
  }, [on, kase]);

  const sendPanic = () => {
    if (R.current.panicSent) return;
    R.current.panicSent = true;
    later(() => {
      addClue(kase.texts.panic);
      setPhone({ clue: kase.texts.panic, to: "Unknown → Phone #2", key: Date.now() });
      sfx.buzz();
    }, 1600);
  };

  const [api] = useState<MysteryApi>(() => {
    const self: MysteryApi = {
    onRelease: (d, over, bowlerName) => {
      const S = R.current;
      if (S.count.over !== over) S.count = { over, n: 0 };
      S.count.n += 1;
      S.flaggable = null;
      let inc = kase.incidents.find((x) => x.over === over && x.delivery === S.count.n) ?? null;
      if (inc?.kind === "noball") {
        if (bowlerName === SUSPECTS.captain.name) d.noBall = true;
        else inc = null;
      }
      S.pending = inc;
    },
    onResolved: () => {
      const S = R.current;
      const inc = S.pending;
      S.pending = null;
      if (!inc) return;
      S.flaggable = inc;
      S.hold = true;
      S.card = true;
      later(() => {
        setCutaway({ inc, key: Date.now(), ball: inc.delivery });
        sfx.whoosh();
        if (L.cutMs > 0) {
          window.clearTimeout(S.decideTimer);
          S.decideTimer = window.setTimeout(() => self.pass(true), L.cutMs);
        }
      }, inc.kind === "noball" ? 500 : 900);
    },
    flag: () => {
      const S = R.current;
      if (S.open || !S.card) return;
      window.clearTimeout(S.decideTimer);
      if (S.flags <= 0) {
        say("No flags left. The match referee has stopped listening.", false);
        return;
      }
      S.flags -= 1;
      setFlagsLeft(S.flags);
      const inc = S.flaggable;
      if (inc && !S.found.has(inc.who)) {
        S.found.add(inc.who);
        S.flaggable = null;
        addClue(flagClue(inc));
        sfx.stamp();
        say(`Flagged! Evidence logged: ${incidentText(inc.kind, inc.who).head} (over ${inc.over}, ball ${inc.delivery}). You can question ${SUSPECTS[inc.who].name.split(" ")[0]} about it in the dressing room.`, true);
      } else {
        sfx.groan();
        say(`Already logged. ${S.flags} flag${S.flags === 1 ? "" : "s"} left.`, false);
      }
      S.card = false;
      S.hold = S.phoneHold;
      setCutaway(null);
    },
    pass: (timedOut = false) => {
      const S = R.current;
      if (!S.card) return;
      window.clearTimeout(S.decideTimer);
      S.card = false;
      S.flaggable = null;
      S.hold = S.phoneHold;
      setCutaway(null);
      if (timedOut) say("Too slow. The camera cut away, and that moment is gone.", false);
    },
    ack: () => {
      const S = R.current;
      if (!S.phoneHold) return;
      S.phoneHold = false;
      S.hold = S.card;
      setPhone(null);
    },
    holding: () => R.current.hold || R.current.open,
    captainOver: (over) => kase.incidents.some((x) => x.who === "captain" && x.over === over),
    overBreak: (over, status, done) => {
      const S = R.current;
      S.open = true;
      const last = over === (config?.overs ?? 3) - 1;
      setQLeft(L.questions);
      setBoard({ mode: "break", over, status, last, done });
      sfx.sting();
      if (last) sendPanic();
    },
    matchEnd: (won, status, done) => {
      const S = R.current;
      S.open = true;
      S.won = won;
      setCutaway(null);
      setQLeft(L.finalQuestions);
      setBoard({ mode: "final", over: 0, status, last: true, done });
      sfx.sting();
      sendPanic();
    },
    blocking: () => R.current.open,
    };
    return self;
  });

  const ask = (qid: string) => {
    const q = kase.questions.find((x) => x.id === qid);
    if (!q || qLeft <= 0 || notes.some((n) => n.id === q.answer.id)) return;
    setNotes((ns) => [...ns, q.answer]);
    setQLeft((n) => n - 1);
  };

  const connect = (a: string, b: string): { ok: boolean; text: string } => {
    const lie = findLie(kase, a, b);
    if (!lie) return { ok: false, text: "Those two don't contradict each other." };
    const key = `${lie.a}|${lie.b}`;
    if (!exposed.includes(key)) setExposed((e) => [...e, key]);
    return { ok: true, text: lie.reveal };
  };

  const closeBoard = () => {
    const b = board;
    setBoard(null);
    R.current.open = false;
    setPhone(null);
    b?.done();
  };

  const accuse = (id: SuspectId) => {
    const proof = exposed.length > 0 && id === kase.culprit;
    const v: Verdict = { accused: id, correct: id === kase.culprit, proof, won: R.current.won };
    saveVerdict(v, levelN);
    const b = board!;
    setBoard(null);
    setEnding({ v, done: b.done, status: b.status });
  };

  const liars = new Set(kase.lies.filter((l) => exposed.includes(`${l.a}|${l.b}`)).map((l) => l.who));

  const ui = on ? (
    <>
      {!board && !ending ? (
        <div className={styles.caseChip}>
          <span className={styles.caseNo}>{L.boss ? "BOSS CASE" : `CASE ${L.n}`}</span>
          <span className={styles.flags} aria-label={`${flagsLeft} flags left`}>
            {Array.from({ length: FLAGS }, (_, i) => (
              <i key={i} className={i < flagsLeft ? styles.flagOn : styles.flagOff}>
                ⚑
              </i>
            ))}
          </span>
          <span className={styles.clueCount}>{clues.length} {clues.length === 1 ? "clue" : "clues"}</span>
        </div>
      ) : null}

      {cutaway && !board && !ending ? (
        <div className={styles.clueWrap} role="dialog" aria-label="Suspicious moment on camera">
          <div key={cutaway.key} className={styles.clueCard}>
            <div className={styles.cutTop}>
              <span className={styles.rec}>● LIVE</span>
              <span>{cutaway.inc.kind === "torch" ? "CAM 7 · OWNER'S BOX" : cutaway.inc.kind === "noball" ? "CAM 2 · FRONT FOOT" : "CAM 4 · CLOSE-UP"}</span>
              <span className={styles.ballTag}>
                Over {cutaway.inc.over} · ball {cutaway.ball}
              </span>
            </div>
            <div className={styles.clueBody}>
              <SuspectFace s={SUSPECTS[cutaway.inc.who]} size={96} mood="nervous" className={styles.cutFace} />
              <div>
                <small className={styles.clueWho}>{SUSPECTS[cutaway.inc.who].name}</small>
                <b>{incidentText(cutaway.inc.kind, cutaway.inc.who).head}</b>
                <p>{incidentText(cutaway.inc.kind, cutaway.inc.who).text}</p>
              </div>
            </div>
            {L.hint ? (
              <p className={styles.coachLine}>
                <span>Coach</span>
                {L.textClue === "exact"
                  ? `The intercepted text said the signal comes on ball ${kase.signalDelivery}. This was ball ${cutaway.ball}. If it matches, flag it. If not, it's probably innocent.`
                  : `The text said the signal comes on an even-numbered ball. This was ball ${cutaway.ball}.`}
              </p>
            ) : null}
            <p className={styles.clueAsk}>Is this the fixer&apos;s signal?</p>
            <div className={styles.clueBtns}>
              <button className={styles.clueFlag} onClick={() => api.flag()} disabled={flagsLeft <= 0}>
                ⚑ Flag it <kbd>F</kbd>
                <small>{flagsLeft} flag{flagsLeft === 1 ? "" : "s"} left</small>
              </button>
              <button className={styles.cluePass} onClick={() => api.pass()}>
                Nothing odd <kbd>N</kbd>
                <small>Keep your flag</small>
              </button>
            </div>
            {L.cutMs > 0 ? <span className={styles.clueClock} style={{ ["--cut" as string]: `${L.cutMs}ms` }} aria-hidden /> : null}
          </div>
        </div>
      ) : null}

      {phone && !ending ? (
        <div key={phone.key} className={`${styles.phone} ${board ? styles.phoneOnBoard : ""} ${phone.hold ? styles.phoneHold : ""}`} role="status" onAnimationEnd={(e) => !phone.hold && e.animationName.includes("phoneOut") && setPhone(null)}>
          <div className={styles.phoneHead}>
            <span>{phone.clue.id === "text-2" ? "INTERCEPTED · AGAIN" : "INTERCEPTED TEXT"}</span>
            <small>{phone.to}</small>
          </div>
          <p>{phone.clue.text.replace(/^To: phone #2 · /, "")}</p>
          {phone.hold ? (
            <>
              {L.hint ? (
                <p className={styles.coachLine}>
                  <span>Coach</span>
                  Remember that ball number. During the over, the camera will show odd moments. Flag the one that matches.{L.n === 1 ? " Bat with the arrow keys or the arrow buttons; hold Shift or tap LOFT to go for six." : ""}
                </p>
              ) : null}
              <button className={styles.phoneOk} onClick={() => api.ack()}>
                Got it, let&apos;s bat ▶ <kbd>Enter</kbd>
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {toast && !board && !ending ? (
        <div key={toast.key} className={`${styles.toast} ${toast.good ? styles.toastGood : styles.toastBad}`}>
          {toast.text}
        </div>
      ) : null}

      {board ? (
        <CaseBoard
          kase={kase}
          board={board}
          clues={clues}
          notes={notes}
          exposed={exposed}
          liars={liars}
          qLeft={qLeft}
          qMax={board.mode === "final" ? L.finalQuestions : L.questions}
          onAsk={ask}
          onConnect={connect}
          onClose={closeBoard}
          onAccuse={accuse}
          coach={L.hint}
        />
      ) : null}

      {ending ? <Ending kase={kase} v={ending.v} status={ending.status} onDone={ending.done} /> : null}
    </>
  ) : null;

  return { api, ui };
}

// ---------- the case board ----------

function CaseBoard({
  kase,
  board,
  clues,
  notes,
  exposed,
  liars,
  qLeft,
  qMax,
  onAsk,
  onConnect,
  onClose,
  onAccuse,
  coach = false,
}: {
  kase: Case;
  board: Board;
  clues: Clue[];
  notes: Statement[];
  exposed: string[];
  liars: Set<SuspectId>;
  qLeft: number;
  qMax: number;
  onAsk: (id: string) => void;
  onConnect: (a: string, b: string) => { ok: boolean; text: string };
  onClose: () => void;
  onAccuse: (id: SuspectId) => void;
  coach?: boolean;
}) {
  const [sel, setSel] = useState<SuspectId>("captain");
  const [lastAnswer, setLastAnswer] = useState<Statement | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [verdict, setVerdict] = useState<{ ok: boolean; text: string; key: number } | null>(null);
  const seq = useRef(0);
  const [threat, setThreat] = useState(board.mode === "break" && board.last);
  const [accusing, setAccusing] = useState<SuspectId | null>(null);
  const [scene, setScene] = useState<null | { id: SuspectId; step: 0 | 1 }>(null);
  const s = SUSPECTS[sel];
  const found = new Set(clues.map((c) => c.id));
  const qs = kase.questions.filter((q) => q.who === sel);

  useEffect(() => {
    if (!threat) return;
    sfx.buzz();
  }, [threat]);

  const evidence: { id: string; kind: "clue" | "note"; title: string; text: string; who?: SuspectId; icon: string }[] = [
    ...clues.map((c) => ({ id: c.id, kind: "clue" as const, title: c.title, text: c.text, who: c.who, icon: CLUE_ICON[c.icon] })),
    ...notes.map((n) => ({ id: n.id, kind: "note" as const, title: SUSPECTS[n.who].name, text: n.short, who: n.who, icon: "❝" })),
  ];

  const togglePick = (id: string) => {
    setVerdict(null);
    if (pick.includes(id)) {
      setPick(pick.filter((x) => x !== id));
      return;
    }
    const next = [...pick, id].slice(-2);
    setPick(next);
    if (next.length < 2) return;
    const r = onConnect(next[0], next[1]);
    seq.current += 1;
    setVerdict({ ...r, key: seq.current });
    if (r.ok) {
      sfx.stamp();
      setTimeout(() => sfx.reveal(), 180);
    } else sfx.click();
    setTimeout(() => setPick([]), r.ok ? 300 : 700);
  };

  const doAsk = (qid: string) => {
    const q = kase.questions.find((x) => x.id === qid)!;
    onAsk(qid);
    setLastAnswer(q.answer);
  };

  const confirmAccuse = (id: SuspectId) => {
    setAccusing(null);
    setScene({ id, step: 0 });
    if (id === kase.culprit) sfx.reveal();
    else sfx.wrongMan();
    setTimeout(() => setScene({ id, step: 1 }), id === kase.culprit ? 3400 : 2600);
    setTimeout(() => onAccuse(id), id === kase.culprit ? 6200 : 5600);
  };

  return (
    <div className={styles.board} role="dialog" aria-label="Case board">
      <div className={styles.grain} aria-hidden />
      <header className={styles.boardHead}>
        <div>
          <span className={styles.kicker}>CASE FILE · THE FINAL · {board.mode === "final" ? "FULL TIME" : `END OF OVER ${board.over}`}</span>
          <h2 className={styles.boardTitle}>{board.mode === "final" ? "Name the fixer" : "The dressing room"}</h2>
          <span className={styles.status}>{board.status}</span>
        </div>
        <div className={styles.qPips} aria-label={`${qLeft} questions left`}>
          <small>Questions</small>
          {Array.from({ length: qMax }, (_, i) => (
            <i key={i} className={i < qLeft ? styles.pipOn : styles.pipOff} />
          ))}
        </div>
        {board.mode === "break" ? (
          <button className={styles.backBtn} onClick={onClose}>
            Back to the crease ▶
          </button>
        ) : null}
      </header>

      {coach ? (
        <p className={`${styles.coachLine} ${styles.boardCoach}`}>
          <span>Coach</span>
          {board.mode === "final"
            ? exposed.length
              ? "Accuse the suspect stamped LIED: that's your fixer. Tap their name in the bar at the bottom."
              : "No lie caught yet? Ask your last question, then accuse the suspect whose odd moment matched the ball number in the text."
            : notes.length === 0
              ? "Step 1: tap a suspect's photo, then tap a question. Their answer is added to your evidence on the right."
              : exposed.length === 0
                ? "Step 2: find two pieces of evidence that disagree, like where someone says they were and what a witness saw. Tap both to catch a lie."
                : "You caught a lie! Remember who it was. Tap Back to the crease to keep batting."}
        </p>
      ) : null}

      <div className={styles.boardGrid}>
        {/* suspects */}
        <section className={styles.suspects} aria-label="Suspects">
          <h3 className={styles.colHead}>Suspects</h3>
          <div className={styles.polaroids}>
            {SUSPECT_ORDER.map((id, i) => (
              <button
                key={id}
                className={`${styles.polaroid} ${sel === id ? styles.polSel : ""}`}
                style={{ ["--tilt" as string]: `${[-3, 2, -1.5, 3, -2][i]}deg` }}
                onClick={() => {
                  setSel(id);
                  setLastAnswer(null);
                  sfx.click();
                }}
              >
                <SuspectFace s={SUSPECTS[id]} size={74} mood={liars.has(id) ? "caught" : "calm"} />
                <b>{first(id)}</b>
                <small>{SUSPECTS[id].role.split(" · ")[0]}</small>
                {liars.has(id) ? <span className={styles.liarStamp}>LIED</span> : null}
              </button>
            ))}
          </div>
        </section>

        {/* interrogation */}
        <section className={styles.interro} aria-label={`Questioning ${s.name}`}>
          <div className={styles.interroHead}>
            <SuspectFace s={s} size={110} mood={liars.has(sel) ? "caught" : lastAnswer ? "nervous" : "calm"} className={styles.bigFace} />
            <div>
              <h3>{s.name}</h3>
              <span className={styles.role}>{s.role}</span>
              <p className={styles.motive}>
                <b>Motive?</b> {s.motive}
              </p>
            </div>
          </div>
          <div className={styles.speech} aria-live="polite">
            {lastAnswer && lastAnswer.who === sel ? <Type key={lastAnswer.id} text={`“${lastAnswer.text}”`} /> : <span className={styles.hello}>“{liars.has(sel) ? s.voice.nervous : s.voice.hello}”</span>}
          </div>
          <ul className={styles.questions}>
            {qs.map((q) => {
              const asked = notes.some((n) => n.id === q.answer.id);
              const locked = q.needs && !found.has(q.needs);
              return (
                <li key={q.id}>
                  <button
                    className={`${styles.qBtn} ${asked ? styles.qAsked : ""}`}
                    disabled={Boolean(locked) || (!asked && qLeft <= 0)}
                    onClick={() => (asked ? setLastAnswer(q.answer) : doAsk(q.id))}
                  >
                    <span>{locked ? "🔒 Find the evidence first" : q.ask}</span>
                    <small>{asked ? "asked · replay" : locked ? (q.needs === "text-1" ? "needs the intercepted text" : "flag their signal during play") : qLeft > 0 ? "ask" : "no questions left"}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* evidence */}
        <section className={styles.evidence} aria-label="Evidence">
          <h3 className={styles.colHead}>
            Evidence <small>Tap two that clash to catch a lie</small>
          </h3>
          {evidence.length === 0 ? <p className={styles.empty}>Nothing yet. Flag suspicious moments during play, and ask questions.</p> : null}
          <ul className={styles.evList}>
            {evidence.map((e) => (
              <li key={e.id}>
                <button className={`${styles.evCard} ${e.kind === "note" ? styles.evNote : ""} ${pick.includes(e.id) ? styles.evPicked : ""}`} onClick={() => togglePick(e.id)} aria-pressed={pick.includes(e.id)}>
                  <span className={styles.evIcon}>{e.icon}</span>
                  <span>
                    <b>{e.title}</b>
                    <small>{e.text}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {exposed.length ? (
            <div className={styles.breaks}>
              <h4>Breakthroughs</h4>
              {kase.lies
                .filter((l) => exposed.includes(`${l.a}|${l.b}`))
                .map((l) => (
                  <p key={l.a + l.b}>
                    <span className={styles.string} aria-hidden />
                    {l.reveal}
                  </p>
                ))}
            </div>
          ) : null}
        </section>
      </div>

      {board.mode === "final" ? (
        <footer className={styles.accuseBar}>
          <span>Who fixed the final?</span>
          <div className={styles.accuseRow}>
            {CULPRITS.map((id) => (
              <button key={id} className={styles.accuseBtn} onClick={() => setAccusing(id)}>
                <SuspectFace s={SUSPECTS[id]} size={34} />
                {first(id)}
              </button>
            ))}
          </div>
        </footer>
      ) : null}

      {verdict ? (
        <div key={verdict.key} className={`${styles.stampWrap} ${verdict.ok ? "" : styles.stampMiss}`} onAnimationEnd={(e) => e.animationName.includes("stampOut") && setVerdict(null)}>
          <span className={styles.stamp}>{verdict.ok ? "CONTRADICTION!" : "NO MATCH"}</span>
          <p>{verdict.text}</p>
        </div>
      ) : null}

      {threat ? (
        <div className={styles.threatWrap} role="alertdialog" aria-label="A threat">
          <div className={styles.threat}>
            <small>UNKNOWN NUMBER · to you</small>
            <p>
              <Type text="Get out this over. Walk off, nobody gets hurt. Keep batting, and you'll find out who's really running this ground." speed={28} />
            </p>
            <button className={styles.threatBtn} onClick={() => setThreat(false)}>
              Keep batting. Find them.
            </button>
          </div>
        </div>
      ) : null}

      {accusing ? (
        <div className={styles.threatWrap} role="alertdialog" aria-label="Confirm accusation">
          <div className={`${styles.threat} ${styles.confirm}`}>
            <SuspectFace s={SUSPECTS[accusing]} size={120} mood="nervous" />
            <p>
              Accuse <b>{SUSPECTS[accusing].name}</b> of fixing the final? There&apos;s no going back.
            </p>
            <div className={styles.confirmRow}>
              <button className={styles.threatBtn} onClick={() => confirmAccuse(accusing)}>
                I&apos;m sure
              </button>
              <button className={styles.ghostBtn} onClick={() => setAccusing(null)}>
                Not yet
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {scene ? (
        <div className={styles.scene}>
          <div className={styles.sceneFace}>
            <SuspectFace s={SUSPECTS[scene.step === 1 && scene.id !== kase.culprit ? kase.culprit : scene.id]} size={220} mood={scene.step === 0 ? (scene.id === kase.culprit ? "caught" : "nervous") : scene.id === kase.culprit ? "caught" : "smirk"} />
          </div>
          <p className={styles.sceneLine}>
            {scene.step === 0 ? (
              <Type text={scene.id === kase.culprit ? `“${SUSPECTS[scene.id].voice.caught}”` : `“Me?! I've done nothing! You've got the wrong person!”`} speed={30} />
            ) : scene.id === kase.culprit ? (
              <Type text="Security closes in. The bookie's runner drops all three phones." speed={30} />
            ) : (
              <Type text={`Behind you, ${SUSPECTS[kase.culprit].name} smiles, and slips out of the stadium.`} speed={30} />
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}

// ---------- the ending: tomorrow's front page ----------

function Ending({ kase, v, status, onDone }: { kase: Case; v: Verdict; status: string; onDone: () => void }) {
  const C = SUSPECTS[kase.culprit];
  const A = SUSPECTS[v.accused];
  const stars = verdictStars(v);
  const head = v.correct ? (v.proof ? kase.headline.solved : `FINAL FIXER NAMED, BUT WHERE'S THE PROOF?`) : kase.headline.wrong;
  const sub = `${v.won ? "Star batter wins the final" : "Final lost"} · ${status}`;
  const tag = v.correct ? (v.proof ? "CASE CLOSED" : "HUNCH, NO PROOF") : "COLD CASE";
  const story = v.correct
    ? v.proof
      ? `${kase.story} Caught in a lie in front of the match referee, ${first(kase.culprit)} confessed before the trophy was even lifted.`
      : `${C.name} denies everything. Our star batter named the right person, but without catching them in a lie, the case goes to a hearing. "I know what I saw," the batter told us.`
    : `${A.name} was questioned for three hours and released without charge. Investigators now believe the real fixer was ${C.name}, who had met the bookie's runner in ${kase.meetPlace} before the toss, and left the stadium before anyone could stop them.`;
  useEffect(() => {
    sfx.stamp();
  }, []);
  return (
    <div className={styles.ending} role="dialog" aria-label="How it ended">
      <article className={styles.paper}>
        <header className={styles.mast}>
          <span>Final edition · Late extra</span>
          <h1>The Legends Daily</h1>
          <span>Harbour Lights · the morning after the final</span>
        </header>
        <h2 className={styles.headline}>{head}</h2>
        <p className={styles.subhead}>{sub}</p>
        <div className={styles.paperBody}>
          <figure className={styles.photo}>
            <SuspectFace s={v.correct ? C : A} size={160} mood={v.correct ? "caught" : "nervous"} />
            <figcaption>{v.correct ? `${C.name}, leaving the ground under escort.` : `${A.name}: wrongly accused.`}</figcaption>
          </figure>
          <div className={styles.story}>
            <p>{story}</p>
            <p className={styles.motiveLine}>
              <b>Motive:</b> {C.motive}
            </p>
          </div>
          <aside className={styles.verdictBox}>
            <span className={`${styles.tag} ${v.correct ? (v.proof ? styles.tagGood : styles.tagMid) : styles.tagBad}`}>{tag}</span>
            <ul>
              <li className={v.correct ? styles.got : ""}>{v.correct ? "★" : "☆"} Named the fixer</li>
              <li className={v.correct && v.proof ? styles.got : ""}>{v.correct && v.proof ? "★" : "☆"} Caught them in a lie</li>
              <li className={v.won ? styles.got : ""}>{v.won ? "★" : "☆"} Won the final</li>
            </ul>
            <b className={styles.starCount}>{stars} / 3</b>
          </aside>
        </div>
        <button className={styles.paperBtn} onClick={onDone}>
          See the scorecard ▶
        </button>
      </article>
    </div>
  );
}
