// MATCH FIXED: a cricket mystery. The Legends Premier League final is being spot-fixed: someone is
// sending signals on the field to a bookie's runner in the stands. You bat in the final, spot the
// signals, question the suspects between overs, catch their lies, and accuse someone before the end.
//
// Every game is a new case: the case generator picks the culprit, where everyone really was, who saw
// what, which ball the signal comes on, and which innocent people do suspicious-looking things.
// The guilty suspect lies, but consistently, so the player can catch the lie with evidence.
// Made by Darsh Shah and Vion Dsouza. All characters are fictional.
import { KITS } from "./config";
import { rng } from "./random";
import { team, userTeam } from "./teams";
import type { DifficultyId, MatchConfig } from "./types";
import type { Profile } from "./progress";

export type SuspectId = "captain" | "umpire" | "mate" | "owner" | "fan";
export type IncidentKind = "noball" | "hattap" | "gloves" | "torch";

export interface Look {
  skin: string;
  hair: string;
  style: "short" | "long" | "bald" | "side";
  kit: string;
  hat?: "cap" | "umpire" | "helmet" | null;
  glasses?: boolean;
  beard?: boolean;
  tie?: string;
  phones?: boolean;
}

export interface Suspect {
  id: SuspectId;
  name: string;
  role: string;
  look: Look;
  motive: string;
  /** what they look like when they do their "thing" on the field */
  incident: IncidentKind | null;
  voice: { hello: string; nervous: string; caught: string };
}

export const SUSPECTS: Record<SuspectId, Suspect> = {
  captain: {
    id: "captain",
    name: "Vikram Singh",
    role: "Panthers captain · fast bowler",
    look: { skin: "#8d5b3e", hair: "#151515", style: "short", kit: "#00695c", hat: "cap", beard: true },
    motive: "Owes a fortune on a failed sports-bar chain.",
    incident: "noball",
    voice: { hello: "Make it quick, batter. I've got a final to win.", nervous: "Why are you looking at me like that?", caught: "...Fine. FINE. They had my debts. Every single one." },
  },
  umpire: {
    id: "umpire",
    name: "Harish Bose",
    role: "On-field umpire",
    look: { skin: "#b07a52", hair: "#9a9a9a", style: "side", kit: "#e9e4d4", hat: "umpire", glasses: true },
    motive: "Twenty years of umpiring, and a pension that barely pays rent.",
    incident: "hattap",
    voice: { hello: "I'm not supposed to talk to players mid-match. Two minutes.", nervous: "I have umpired four hundred matches. Four hundred.", caught: "Twenty years. Twenty years and they paid me less than one of your bats." },
  },
  mate: {
    id: "mate",
    name: "Rohan Menon",
    role: "Your batting partner",
    look: { skin: "#c08a5e", hair: "#2a1a10", style: "short", kit: "#1f4fbf", hat: "helmet" },
    motive: "Dropped from the national squad last month. Says he's 'fine'.",
    incident: "gloves",
    voice: { hello: "Mate, focus on the chase. What do you want?", nervous: "We're on the same team. Remember that.", caught: "They said nobody gets hurt. Just a few signals. I'm sorry." },
  },
  owner: {
    id: "owner",
    name: "Arjun Kapoor",
    role: "Your team's owner",
    look: { skin: "#d1a27a", hair: "#3b2a1e", style: "side", kit: "#20232c", tie: "#b3122e", glasses: false },
    motive: "His shipping company is quietly going under.",
    incident: "torch",
    voice: { hello: "My star batter, questioning me? Bold. Go on.", nervous: "Do you know how much this team costs me?", caught: "It was supposed to be one match. One." },
  },
  fan: {
    id: "fan",
    name: "The Man With Three Phones",
    role: "A 'fan' in the North Stand",
    look: { skin: "#a8724c", hair: "#111", style: "bald", kit: "#5a5f6b", glasses: true, phones: true },
    motive: "Not a suspect: the bookie's runner. But who is he working with?",
    incident: null,
    voice: { hello: "Arre, I'm just a fan, boss!", nervous: "Three phones is normal. Business, family, cricket.", caught: "I only pass the messages." },
  },
};

export const CULPRITS: SuspectId[] = ["captain", "umpire", "mate", "owner"];
export const SUSPECT_ORDER: SuspectId[] = ["captain", "umpire", "mate", "owner", "fan"];

// ---------- the ten cases and the boss ----------

export interface CaseLevel {
  n: number;
  title: string;
  blurb: string;
  diff: DifficultyId;
  target: number;
  wickets: number;
  flags: number;
  /** questions in each dressing-room break, and at full time */
  questions: number;
  finalQuestions: number;
  /** innocent suspects who also do something odd on camera (0-3) */
  decoys: number;
  /** the first intercepted text names the exact ball, or only "an even-numbered ball" */
  textClue: "exact" | "even";
  /** an innocent's odd moment lands on the same ball number as the real signal */
  mimic: boolean;
  /** time to decide on a clue card, in ms (0 = no clock) */
  cutMs: number;
  hint: boolean;
  boss?: boolean;
}

export const CASE_LEVELS: CaseLevel[] = [
  { n: 1, title: "Opening Night", blurb: "One strange moment, one lie. Learn the ropes.", diff: "rookie", target: 18, wickets: 4, flags: 4, questions: 4, finalQuestions: 3, decoys: 0, textClue: "exact", mimic: false, cutMs: 0, hint: true },
  { n: 2, title: "Floodlight Fumble", blurb: "Someone else acts oddly too. Don't flag the wrong ball.", diff: "rookie", target: 20, wickets: 3, flags: 4, questions: 3, finalQuestions: 3, decoys: 1, textClue: "exact", mimic: false, cutMs: 0, hint: true },
  { n: 3, title: "Dew Point", blurb: "A tougher chase, and a nervous dressing room.", diff: "amateur", target: 24, wickets: 3, flags: 3, questions: 3, finalQuestions: 2, decoys: 1, textClue: "exact", mimic: false, cutMs: 0, hint: true },
  { n: 4, title: "The Quiet Owner", blurb: "Two red herrings. Trust the ball numbers.", diff: "amateur", target: 26, wickets: 3, flags: 3, questions: 3, finalQuestions: 2, decoys: 2, textClue: "exact", mimic: false, cutMs: 0, hint: true },
  { n: 5, title: "Spot Fix", blurb: "No more hints on camera. You decide what's suspicious.", diff: "semipro", target: 28, wickets: 3, flags: 3, questions: 3, finalQuestions: 2, decoys: 2, textClue: "exact", mimic: false, cutMs: 12000, hint: false },
  { n: 6, title: "Rain Delay", blurb: "Everyone is acting strangely tonight.", diff: "semipro", target: 30, wickets: 3, flags: 3, questions: 3, finalQuestions: 2, decoys: 3, textClue: "exact", mimic: false, cutMs: 11000, hint: false },
  { n: 7, title: "Double Bluff", blurb: "The text only says it's an even-numbered ball.", diff: "pro", target: 30, wickets: 3, flags: 3, questions: 2, finalQuestions: 2, decoys: 3, textClue: "even", mimic: false, cutMs: 10000, hint: false },
  { n: 8, title: "Dead Rubber", blurb: "Two flags. Every one counts.", diff: "pro", target: 32, wickets: 3, flags: 2, questions: 2, finalQuestions: 2, decoys: 3, textClue: "even", mimic: false, cutMs: 9000, hint: false },
  { n: 9, title: "The Long Room", blurb: "An innocent signals on the same ball number. Ball numbers alone won't save you.", diff: "pro", target: 33, wickets: 3, flags: 2, questions: 2, finalQuestions: 2, decoys: 3, textClue: "even", mimic: true, cutMs: 8000, hint: false },
  { n: 10, title: "Final Final", blurb: "The hardest chase yet. Catch the lie, or the fixer walks.", diff: "legend", target: 35, wickets: 3, flags: 2, questions: 2, finalQuestions: 1, decoys: 3, textClue: "even", mimic: true, cutMs: 7000, hint: false },
  { n: 11, title: "The Syndicate", blurb: "The boss case. Every suspect acts, the clock is shortest, and you get one question at full time.", diff: "legend", target: 38, wickets: 2, flags: 2, questions: 2, finalQuestions: 1, decoys: 3, textClue: "even", mimic: true, cutMs: 5500, hint: false, boss: true },
];
export const BOSS_LEVEL = CASE_LEVELS.length;
export const caseLevel = (n: number) => CASE_LEVELS.find((l) => l.n === n) ?? CASE_LEVELS[0];

const PLACES = ["the nets", "the physio room", "the car park", "the commentary box", "the team hotel", "the owner's lounge"] as const;
type Place = (typeof PLACES)[number];

// ---------- the case ----------

export interface Incident {
  who: SuspectId;
  kind: IncidentKind;
  over: number; // 1-based
  delivery: number; // 1-based delivery of the over (extras count)
  guilty: boolean;
}

export type EvidenceId = string;

export interface Statement {
  id: EvidenceId;
  who: SuspectId;
  text: string;
  /** short form for the notebook */
  short: string;
}

export interface Question {
  id: string;
  who: SuspectId;
  ask: string;
  /** the answer: becomes a notebook statement */
  answer: Statement;
  /** only askable once this clue has been found */
  needs?: EvidenceId;
}

export interface Clue {
  id: EvidenceId;
  title: string;
  text: string;
  who?: SuspectId;
  icon: "text" | "flag" | "cam" | "panic";
}

export interface Case {
  seed: number;
  culprit: SuspectId;
  signalDelivery: number;
  /** the place the culprit really was before the match (with the runner) */
  meetPlace: Place;
  claimed: Place;
  witness: SuspectId;
  incidents: Incident[];
  questions: Question[];
  /** clue texts that are handed to you (not flagged) */
  texts: { first: Clue; panic: Clue };
  /** pairs of evidence ids that contradict each other: catching one exposes a lie */
  lies: { a: EvidenceId; b: EvidenceId; who: SuspectId; reveal: string }[];
  headline: { solved: string; wrong: string };
  story: string;
}

const INCIDENT_LINE: Record<IncidentKind, (n: string) => { head: string; text: string }> = {
  noball: (n) => ({ head: "NO BALL", text: `${n} oversteps by a full foot. A foot! From a bowler who hasn't bowled a no-ball all season.` }),
  hattap: (n) => ({ head: "HAT TAP", text: `${n} taps his hat twice, then stares straight at the North Stand.` }),
  gloves: (n) => ({ head: "GLOVE CHANGE", text: `${n} calls for new gloves. Nothing's wrong with the old ones. He's looking at the North Stand.` }),
  torch: (n) => ({ head: "OWNER'S BOX", text: `${n} flicks a phone torch on and off, on and off, towards the North Stand.` }),
};
export const incidentText = (kind: IncidentKind, who: SuspectId) => INCIDENT_LINE[kind](SUSPECTS[who].name.split(" ")[0]);

const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th"];

export function makeCase(seed: number, levelN = 1): Case {
  const L = caseLevel(levelN);
  const r = rng(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const shuffle = <T,>(a: T[]) => {
    const b = [...a];
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
    return b;
  };
  const culprit = pick(CULPRITS);
  const innocents = CULPRITS.filter((c) => c !== culprit);
  const signalDelivery = L.textClue === "even" ? pick([2, 4]) : pick([2, 3, 4, 5]);
  const meetPlace: Place = pick(["the car park", "the physio room", "the commentary box"] as const);
  const claimed: Place = pick(PLACES.filter((p) => p !== meetPlace));
  const witness = pick(innocents);

  // The culprit's signal lands on the signal ball, in over 1 or 2 so there's time to crack it.
  // Some innocents (more on harder levels) do odd-looking things too. The captain only acts while bowling (overs 1 and 3).
  const plan: Incident[] = [];
  const used = new Set<string>();
  const put = (inc: Incident) => {
    plan.push(inc);
    used.add(`${inc.over}-${inc.delivery}`);
  };
  const guiltyOver = culprit === "captain" ? 1 : pick([1, 2]);
  put({ who: culprit, kind: SUSPECTS[culprit].incident!, over: guiltyOver, delivery: signalDelivery, guilty: true });
  let mimicLeft = L.mimic;
  for (const who of shuffle(innocents).slice(0, Math.min(3, L.decoys))) {
    const overs = (who === "captain" ? [1, 3] : [1, 2, 3]).sort((a, b) => plan.filter((p) => p.over === a).length - plan.filter((p) => p.over === b).length || r() - 0.5);
    let over = overs[0];
    let delivery: number;
    const mimicOver = overs.find((o) => o !== guiltyOver && !used.has(`${o}-${signalDelivery}`));
    if (mimicLeft && mimicOver) {
      over = mimicOver;
      delivery = signalDelivery;
      mimicLeft = false;
    } else {
      const free = [1, 2, 3, 4, 5].filter((n) => n !== signalDelivery && !used.has(`${over}-${n}`));
      delivery = pick(free);
    }
    put({ who, kind: SUSPECTS[who].incident!, over, delivery, guilty: false });
  }
  plan.sort((a, b) => a.over - b.over || a.delivery - b.delivery);

  const N = (id: SuspectId) => SUSPECTS[id].name.split(" ")[0];
  const flagId = (who: SuspectId) => `flag-${who}`;
  const Q: Question[] = [];
  const st = (who: SuspectId, key: string, text: string, short: string): Statement => ({ id: `${who}-${key}`, who, text, short });

  // Where were you before the match? Innocents tell the truth; the culprit claims somewhere else.
  const truthPlace: Record<SuspectId, Place> = { captain: "the nets", umpire: "the physio room", mate: "the nets", owner: "the owner's lounge", fan: "the car park" };
  truthPlace[culprit] = meetPlace;
  const placeLine: Record<SuspectId, (p: Place) => string> = {
    captain: (p) => `Before the toss? I was at ${p}, warming up my shoulder. Like always.`,
    umpire: (p) => `I was in ${p}. My knee needs strapping before every match.`,
    mate: (p) => `I was at ${p}, hitting throwdowns. You saw me. ...Didn't you?`,
    owner: (p) => `In ${p}, with the sponsors. Very boring people. Very rich.`,
    fan: () => `Outside, getting chai. Then my seat. Ticket's real, boss!`,
  };
  for (const id of SUSPECT_ORDER) {
    const said = id === culprit ? claimed : truthPlace[id];
    Q.push({ id: `${id}-where`, who: id, ask: "Where were you before the match?", answer: st(id, "where", placeLine[id](said), `Says they were in ${said}`) });
  }

  // Did you see anything odd? One innocent saw the culprit where they really were.
  for (const id of SUSPECT_ORDER) {
    let text: string;
    let short: string;
    if (id === witness) {
      text = `Now you mention it... I saw ${SUSPECTS[culprit].name} in ${meetPlace} before the toss. Talking to some guy holding three phones.`;
      short = `Saw ${N(culprit)} in ${meetPlace} with the phone man`;
    } else if (id === "fan") {
      text = `Odd? Boss, I see nothing. I watch the cricket. Only the cricket. Very closely.`;
      short = `"Only watches the cricket. Very closely."`;
    } else {
      const other = pick(SUSPECT_ORDER.filter((x) => x !== id && x !== "fan" && x !== culprit));
      const herring: Record<SuspectId, string> = {
        captain: `${N(other)} looked jumpy all evening. Kept checking a phone.`,
        umpire: `${N(other)} was on the phone a lot. Very secretive.`,
        mate: `${N(other)} seemed nervous. More than usual for a final.`,
        owner: `${N(other)} was muttering to himself. Stressed, I suppose.`,
        fan: "",
      };
      text = id === culprit ? `Odd? No. Everyone was exactly where they should be. I didn't notice anything.` : herring[id];
      short = id === culprit ? `"Didn't notice anything."` : `Says ${N(other)} seemed nervous`;
    }
    Q.push({ id: `${id}-odd`, who: id, ask: "Did you see anything odd tonight?", answer: st(id, "odd", text, short) });
  }

  // About that moment on the field (needs the flag)
  const explain: Record<IncidentKind, { truth: string; lie: string }> = {
    noball: { truth: "My front foot's been slipping all night. Wet crease. Ask the groundsman.", lie: "That no-ball? First ball of the over, I was still loosening up. Happens." },
    hattap: { truth: "Sweat in my eyes. The floodlights are brutal tonight. I was looking at nothing.", lie: "The hat? That was the very first ball of the over. An itch. Nothing more." },
    gloves: { truth: "The grip was soaked. Feel them yourself, they're in my kit bag.", lie: "Gloves? That was the first ball of the over, before I'd even settled. Normal." },
    torch: { truth: "I was finding my reading glasses in the dark! The lounge lights blew.", lie: "The torch? That was before the over even started. Finding my keys." },
  };
  for (const inc of plan) {
    const e = explain[inc.kind];
    Q.push({
      id: `${inc.who}-why`,
      who: inc.who,
      ask: `About that ${incidentText(inc.kind, inc.who).head.toLowerCase()}...`,
      needs: flagId(inc.who),
      answer: st(inc.who, "why", inc.guilty ? e.lie : e.truth, inc.guilty ? `Claims it was the 1st delivery / before the over` : `Explains it: ${e.truth.split(".")[0].toLowerCase()}`),
    });
  }
  // The fan cracks if you've read his texts
  Q.push({
    id: "fan-texts",
    who: "fan",
    ask: "Who's sending you signals?",
    needs: "text-1",
    answer: st("fan", "texts", `Okay okay! I never see a face. I just watch for the signal on the ${ORD[signalDelivery]} ball and move the money. The meeting was in ${meetPlace}. That's all I know!`, `Signal on the ${ORD[signalDelivery]} ball · met in ${meetPlace}`),
  });

  const first: Clue = {
    id: "text-1",
    title: "Intercepted text",
    text:
      L.textClue === "even"
        ? `To: phone #2 · "Signal comes on an even-numbered delivery. Watch for it. Then move the money."`
        : `To: phone #2 · "Signal comes on the ${ORD[signalDelivery]} delivery of an over. Watch for it. Then move the money."`,
    icon: "text",
  };
  const panic: Clue = {
    id: "text-2",
    title: "Second text (the fixer panics)",
    text: `"Batter isn't getting out. Don't call me. Same place as before: ${meetPlace}."`,
    icon: "panic",
  };

  const lies: Case["lies"] = [
    { a: `${culprit}-where`, b: `${witness}-odd`, who: culprit, reveal: `${N(culprit)} said they were in ${claimed}, but ${N(witness)} saw them in ${meetPlace} with the phone man.` },
    { a: `${culprit}-why`, b: flagId(culprit), who: culprit, reveal: `${N(culprit)} says it was the 1st delivery. The evidence says it was the ${ORD[signalDelivery]}: exactly when the signal comes.` },
    { a: `${culprit}-where`, b: "text-2", who: culprit, reveal: `The fixer's text says "same place as before: ${meetPlace}". ${N(culprit)} claims to have been in ${claimed}.` },
    { a: `${culprit}-where`, b: "fan-texts", who: culprit, reveal: `The runner met the fixer in ${meetPlace}. ${N(culprit)} swears they were in ${claimed}.` },
  ];

  const C = SUSPECTS[culprit];
  return {
    seed,
    culprit,
    signalDelivery,
    meetPlace,
    claimed,
    witness,
    incidents: plan,
    questions: Q,
    texts: { first, panic },
    lies,
    headline: { solved: `${C.name.toUpperCase()} CAUGHT FIXING THE FINAL`, wrong: `FIXER WALKS FREE AS WRONG MAN BLAMED` },
    story: `${C.name} (${C.role.toLowerCase()}) signalled a bookie's runner on the ${ORD[signalDelivery]} delivery of an over, after meeting him in ${meetPlace} before the toss.`,
  };
}

/** The clue a flag produces, when you flag the ball an incident happened on. */
export function flagClue(inc: Incident): Clue {
  const t = incidentText(inc.kind, inc.who);
  return { id: `flag-${inc.who}`, title: `${t.head} · over ${inc.over}, delivery ${inc.delivery}`, text: t.text, who: inc.who, icon: inc.kind === "torch" ? "cam" : "flag" };
}

export function evidenceLabel(c: Case, id: EvidenceId, clues: Clue[], notes: Statement[]): string {
  const cl = clues.find((x) => x.id === id);
  if (cl) return cl.title;
  const s = notes.find((x) => x.id === id);
  return s ? `${SUSPECTS[s.who].name.split(" ")[0]}: ${s.short}` : id;
}

/** Is this pair a real contradiction? */
export const findLie = (c: Case, a: EvidenceId, b: EvidenceId) => c.lies.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));

// ---------- match setup ----------

export function mysteryConfig(profile: Profile, levelN: number, seed = Math.floor(Math.random() * 1e9)): MatchConfig {
  const L = caseLevel(levelN);
  const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
  const me = userTeam(profile.name, kit.primary, kit.secondary);
  const base = team("pun");
  const at = base.players.findIndex((p) => p.style === "pace");
  const them = { ...base, players: base.players.map((p, i) => (i === at ? { ...p, name: SUSPECTS.captain.name, bowl: Math.max(p.bowl, 84) } : p)) };
  const mates = me.players.map((p, i) => (i === 1 ? { ...p, name: SUSPECTS.mate.name } : p));
  return {
    mode: "mystery",
    overs: 3,
    wickets: L.wickets,
    difficulty: L.diff,
    groundId: "harbour",
    pitch: "flat",
    time: "night",
    teams: [{ ...me, players: mates }, them],
    control: [{ who: "human", label: profile.name || "You" }, { who: "ai", label: them.short }],
    battingFirst: 1,
    captainAI: true,
    seed,
    mystery: { level: L.n },
    preset: { secondInnings: true, target: L.target, bowlerStyle: "pace" },
  };
}

export interface Verdict {
  accused: SuspectId;
  correct: boolean;
  /** caught the accused in a lie */
  proof: boolean;
  won: boolean;
}

export function verdictStars(v: Verdict) {
  return (v.correct ? 1 : 0) + (v.correct && v.proof ? 1 : 0) + (v.won ? 1 : 0);
}

// Cases solved and stars per level, kept on this device
const CASES_KEY = "lbl-cases-v1";
export interface CaseRecord {
  played: number;
  solved: number;
  best: number;
  /** best stars on each level you've solved (named the right fixer) */
  levels: Record<number, number>;
}
export function caseRecord(): CaseRecord {
  const empty: CaseRecord = { played: 0, solved: 0, best: 0, levels: {} };
  try {
    const r = { ...empty, ...JSON.parse(localStorage.getItem(CASES_KEY) ?? "{}") };
    return { ...r, levels: r.levels ?? {} };
  } catch {
    return empty;
  }
}
export function saveVerdict(v: Verdict, levelN: number) {
  const r = caseRecord();
  const stars = verdictStars(v);
  const levels = { ...r.levels };
  if (v.correct) levels[levelN] = Math.max(levels[levelN] ?? 0, stars);
  const next: CaseRecord = { played: r.played + 1, solved: r.solved + (v.correct ? 1 : 0), best: Math.max(r.best, stars), levels };
  try {
    localStorage.setItem(CASES_KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked */
  }
  return next;
}
export const levelOpen = (r: CaseRecord, n: number) => n === 1 || (r.levels[n - 1] ?? 0) > 0;
export const totalCaseStars = (r: CaseRecord) => Object.values(r.levels).reduce((a, b) => a + b, 0);
