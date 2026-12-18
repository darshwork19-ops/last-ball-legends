// Last Over: the main mode. Ten one-over chases against three rival AI captains.
// Each rival bowls at you, learns how you bat (the Captain agent), and before every ball says
// something about what's coming. Sometimes it's true. Sometimes it's a bluff, and the rival
// bluffs more the more you believe it.
// Made by Darsh Shah and Vion Dsouza. All names are fictional.
import { KITS } from "./config";
import { team, userTeam } from "./teams";
import type { BowlStyle, DifficultyId, Length, Match, MatchConfig, MatchSummary, PitchType, TimeOfDay } from "./types";
import type { Profile } from "./progress";

export type Read = "full" | "good" | "short";
export const READS: Read[] = ["full", "good", "short"];
export const READ_NAME: Record<Read, string> = { full: "Full", good: "Good length", short: "Short" };
export const READ_TIP: Record<Read, string> = { full: "Drive it or loft it", good: "Play straight", short: "Pull or cut it" };
export const readOf = (l: Length): Read => (l === "yorker" || l === "full" ? "full" : l === "good" ? "good" : "short");

export interface Rival {
  id: string;
  name: string;
  nickname: string;
  teamId: string;
  style: BowlStyle;
  /** portrait colours */
  skin: string;
  hair: string;
  kit: string;
  /** how often it bluffs before it has learned anything about you (0-1) */
  bluff: number;
  intro: string;
  /** what it says about the ball it is (or claims to be) bowling */
  says: Record<Read, string[]>;
  onFour: string[];
  onSix: string[];
  onWicket: string[];
  onDot: string[];
  onWin: string;
  onLose: string;
}

export const RIVALS: Rival[] = [
  {
    id: "rao",
    name: "Ravi Rao",
    nickname: "The Professor",
    teamId: "mum",
    style: "pace",
    skin: "#a8724c",
    hair: "#2b2b2b",
    kit: "#1565c0",
    bluff: 0.15,
    intro: "I've watched every ball you've ever faced. Well, I will have, by the end of this over.",
    says: {
      full: ["Let's test those toes.", "Right up in the blockhole, I think.", "Full and straight. Textbook."],
      good: ["Nothing fancy. Top of off.", "Just the perfect length. Again and again.", "Good length. Let's see your patience."],
      short: ["Keep your eyes up.", "I might ask a question at your chin.", "Short. Let's see if you can pull."],
    },
    onFour: ["Interesting. Noted.", "Well placed. I'm taking notes.", "That's going in the file."],
    onSix: ["Hm. I'll adjust.", "Don't get used to that.", "Statistically, that won't happen again."],
    onWicket: ["As calculated.", "Exactly where the data said.", "Thank you for being predictable."],
    onDot: ["Pressure is just numbers.", "The required rate goes up.", "Dot ball. My favourite."],
    onWin: "The numbers never lie. Come back when you've studied.",
    onLose: "You beat the model. Impressive. Rao will remember this.",
  },
  {
    id: "khan",
    name: "Zara Khan",
    nickname: "Ice",
    teamId: "jai",
    style: "legspin",
    skin: "#c99a74",
    hair: "#3a2318",
    kit: "#ad1457",
    bluff: 0.3,
    intro: "Spin is a story. You'll think you know the ending. You won't.",
    says: {
      full: ["Come down and drive me. I dare you.", "I'll toss this one right up.", "Full. Go on, go for it."],
      good: ["Same spot. It'll turn this time.", "Good length. Watch the hand.", "Right on the spot. Read it if you can."],
      short: ["Maybe I'll drag one short.", "A bit short? A bit short.", "Short and spinning away. Good luck."],
    },
    onFour: ["Cute.", "That one's on me.", "Enjoy it. It's the last."],
    onSix: ["...Okay. Fine.", "You read that one. Don't do it again.", "Big hit. Bigger mistake coming."],
    onWicket: ["Told you. The ending.", "You read the hand. I changed the wrist.", "Ice cold."],
    onDot: ["Too slow.", "Beaten. Again.", "Can't hit what you can't read."],
    onWin: "You never read me. Not once. Well, maybe once.",
    onLose: "Fine. You read me. Next time I'll write a better story.",
  },
  {
    id: "singh",
    name: "Vikram Singh",
    nickname: "Thunder",
    teamId: "pun",
    style: "pace",
    skin: "#8d5b3e",
    hair: "#151515",
    kit: "#00695c",
    bluff: 0.45,
    intro: "Fastest arm in the league. And the biggest mouth. Both are coming for you.",
    says: {
      full: ["Toe-crusher incoming!", "I'm aiming at your boots, champ.", "Yorker. Bet you can't dig it out."],
      good: ["Hard length. Hurts the hands.", "Back of a length, right on the splice.", "Good length, full speed. Simple."],
      short: ["Bouncer. Duck if you're smart.", "This one's coming at your helmet.", "Short. Hope you like the view."],
    },
    onFour: ["Lucky edge. Probably.", "That won't happen twice.", "Hmph."],
    onSix: ["WHAT. Okay. OKAY.", "Do that again, I dare you.", "That's it. Gloves are off."],
    onWicket: ["THUNDER!", "Pack your bag!", "Too quick for you!"],
    onDot: ["Too fast!", "Did you even see it?", "Next one's quicker."],
    onWin: "Thunder wins! Again! Always!",
    onLose: "You beat Thunder. Nobody beats Thunder. ...Rematch.",
  },
];
export const rival = (id: string) => RIVALS.find((r) => r.id === id) ?? RIVALS[0];

export interface Level {
  n: number;
  rivalId: string;
  title: string;
  need: number;
  wickets: number;
  difficulty: DifficultyId;
  groundId: string;
  pitch: PitchType;
  time: TimeOfDay;
}

export const LEVELS: Level[] = [
  { n: 1, rivalId: "rao", title: "First Over", need: 8, wickets: 3, difficulty: "rookie", groundId: "riverside", pitch: "flat", time: "day" },
  { n: 2, rivalId: "rao", title: "The Test", need: 11, wickets: 3, difficulty: "amateur", groundId: "riverside", pitch: "flat", time: "dusk" },
  { n: 3, rivalId: "rao", title: "Professor's Exam", need: 14, wickets: 2, difficulty: "amateur", groundId: "harbour", pitch: "flat", time: "night" },
  { n: 4, rivalId: "khan", title: "The Spin Web", need: 11, wickets: 3, difficulty: "amateur", groundId: "desert", pitch: "dry", time: "dusk" },
  { n: 5, rivalId: "khan", title: "Read the Hand", need: 14, wickets: 2, difficulty: "semipro", groundId: "desert", pitch: "dry", time: "day" },
  { n: 6, rivalId: "khan", title: "Ice Cold", need: 17, wickets: 2, difficulty: "semipro", groundId: "colonial", pitch: "dry", time: "night" },
  { n: 7, rivalId: "singh", title: "Thunder Rolls In", need: 13, wickets: 2, difficulty: "semipro", groundId: "highland", pitch: "green", time: "overcast" },
  { n: 8, rivalId: "singh", title: "Pace and Noise", need: 17, wickets: 2, difficulty: "semipro", groundId: "harbour", pitch: "flat", time: "night" },
  { n: 9, rivalId: "singh", title: "Under the Lights", need: 20, wickets: 2, difficulty: "pro", groundId: "harbour", pitch: "flat", time: "night" },
  { n: 10, rivalId: "singh", title: "The Last Ball Legend", need: 24, wickets: 2, difficulty: "pro", groundId: "colonial", pitch: "flat", time: "night" },
];

export const levelId = (n: number) => `lo-${n}`;
export const STAR_TEXT: [string, string, string] = ["Win the chase", "Win with a ball to spare", "Read the bowler right 3 times"];

export function levelConfig(lv: Level, profile: Profile): MatchConfig {
  const kit = KITS.find((k) => k.id === profile.kit) ?? KITS[0];
  const me = userTeam(profile.name, kit.primary, kit.secondary);
  const rv = rival(lv.rivalId);
  const base = team(rv.teamId);
  // the rival is the bowler: rename the team's first bowler of the rival's style
  const at = base.players.findIndex((p) => p.style === rv.style);
  const them = { ...base, players: base.players.map((p, i) => (i === at ? { ...p, name: rv.name, bowl: Math.max(p.bowl, 82) } : p)) };
  return {
    mode: "lastover",
    overs: 1,
    wickets: lv.wickets,
    difficulty: lv.difficulty,
    groundId: lv.groundId,
    pitch: lv.pitch,
    time: lv.time,
    teams: [me, them],
    control: [{ who: "human", label: profile.name || "You" }, { who: "ai", label: them.short }],
    battingFirst: 1,
    captainAI: true,
    seed: Math.floor(Math.random() * 1e9),
    challengeId: levelId(lv.n),
    lastOver: { level: lv.n, rivalId: rv.id },
    preset: { secondInnings: true, target: lv.need, runs: 0, wickets: 0, balls: 0, bowlerStyle: rv.style },
  };
}

export function levelStars(m: Match, s: MatchSummary): 0 | 1 | 2 | 3 {
  if (!s.won) return 0;
  const inn = m.innings[m.innings.length - 1];
  const spare = m.config.overs * 6 - inn.balls >= 1;
  const reads = m.reads?.right ?? 0;
  return (1 + (spare ? 1 : 0) + (reads >= 3 ? 1 : 0)) as 1 | 2 | 3;
}

export const levelUnlocked = (p: Profile, n: number) => n === 1 || (p.challengeStars[levelId(n - 1)] ?? 0) > 0;
export const totalStars = (p: Profile) => LEVELS.reduce((t, l) => t + (p.challengeStars[levelId(l.n)] ?? 0), 0);

// ---------- the mind game: the rival's tell, and whether it's a bluff ----------

const KEY = "lbl-rival-memory-v1";
/** How often you've believed each rival's tell: a = believed, b = didn't. */
type Trust = Record<string, { a: number; b: number }>;
function loadTrust(): Trust {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Trust;
  } catch {
    return {};
  }
}
function saveTrust(t: Trust) {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* private mode */
  }
}

export interface Tell {
  claimed: Read;
  line: string;
  bluff: boolean;
  /** how much it thinks you believe it, 0-1 */
  trust: number;
  why: string;
}

/** The rival decides what to say before the ball: the truth, or a bluff. */
export function rivalTell(rv: Rival, actual: Read, r: () => number = Math.random): Tell {
  const t = loadTrust()[rv.id] ?? { a: 0, b: 0 };
  const seen = t.a + t.b;
  const trust = (t.a + 1) / (seen + 2);
  // Believers get bluffed; doubters get told the truth (a double bluff)
  const p = Math.min(0.8, Math.max(0.05, rv.bluff + (trust - 0.5) * 0.9 * Math.min(1, seen / 4)));
  const bluff = r() < p;
  const others = READS.filter((x) => x !== actual);
  const claimed = bluff ? others[Math.floor(r() * others.length)] : actual;
  const lines = rv.says[claimed];
  const why =
    seen < 2
      ? `Bluffs ${Math.round(rv.bluff * 100)}% of the time until it learns how much you believe it.`
      : `You've believed ${Math.round(t.a)} of its last ${Math.round(seen)} tells, so it ${trust > 0.55 ? "bluffs more" : trust < 0.45 ? "tells the truth more (double bluff)" : "mixes it up"}: ${Math.round(p * 100)}% bluff chance.`;
  return { claimed, line: lines[Math.floor(r() * lines.length)], bluff, trust, why };
}

/** After the ball: remember whether you went with what it said. */
export function rememberRead(rv: Rival, tell: Tell, pick: Read | null) {
  if (!pick) return;
  const all = loadTrust();
  const t = all[rv.id] ?? { a: 0, b: 0 };
  if (pick === tell.claimed) t.a = t.a * 0.9 + 1;
  else t.b = t.b * 0.9 + 1;
  all[rv.id] = t;
  saveTrust(all);
}

export const pickLine = (lines: string[], r: () => number = Math.random) => lines[Math.floor(r() * lines.length)];
