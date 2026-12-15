// Fictional teams. No real players, teams or leagues.
import type { BowlStyle, PlayerDef, TeamDef } from "./types";

type Row = [string, number, number, BowlStyle | null, boolean?];
const p = ([name, bat, bowl, style, keeper]: Row): PlayerDef => ({ name, bat, bowl, style, keeper: keeper ?? false });

export const TEAMS: TeamDef[] = [
  {
    id: "mum", name: "Mumbai Monsoons", short: "MUM", primary: "#1565c0", secondary: "#ffd54f",
    players: ([
      ["A. Desai", 82, 10, null], ["R. Kulkarni", 78, 20, null], ["S. Iyer", 85, 15, null], ["V. Patil", 74, 40, "offspin"],
      ["K. Shetty", 70, 10, null, true], ["H. Pandit", 66, 62, "swing"], ["N. Rane", 55, 70, "legspin"], ["T. Mhatre", 35, 80, "pace"],
      ["D. Gawde", 28, 82, "pace"], ["P. Sawant", 22, 78, "swing"], ["J. Naik", 15, 76, "offspin"],
    ] as Row[]).map(p),
  },
  {
    id: "blr", name: "Bengaluru Blazers", short: "BLR", primary: "#c62828", secondary: "#212121",
    players: ([
      ["M. Gowda", 80, 10, null], ["A. Rao", 84, 15, null], ["L. D'Souza", 79, 30, null], ["P. Hegde", 72, 55, "legspin"],
      ["S. Bhat", 68, 10, null, true], ["Y. Kamath", 64, 66, "pace"], ["C. Prasad", 50, 72, "offspin"], ["R. Nayak", 34, 81, "swing"],
      ["V. Shenoy", 25, 84, "pace"], ["G. Murthy", 20, 77, "legspin"], ["B. Raju", 14, 74, "pace"],
    ] as Row[]).map(p),
  },
  {
    id: "del", name: "Delhi Dynamos", short: "DEL", primary: "#0d47a1", secondary: "#ef5350",
    players: ([
      ["K. Malhotra", 83, 10, null], ["S. Chopra", 77, 15, null], ["R. Kapoor", 86, 20, null], ["A. Bhalla", 70, 58, "offspin"],
      ["V. Sethi", 69, 10, null, true], ["N. Grover", 62, 68, "swing"], ["D. Arora", 52, 71, "pace"], ["M. Khanna", 36, 80, "legspin"],
      ["H. Sodhi", 26, 83, "pace"], ["P. Tandon", 21, 79, "swing"], ["J. Bedi", 12, 75, "offspin"],
    ] as Row[]).map(p),
  },
  {
    id: "che", name: "Chennai Cyclones", short: "CHE", primary: "#f9a825", secondary: "#1b5e20",
    players: ([
      ["S. Iyengar", 79, 10, null], ["R. Natarajan", 81, 20, null], ["V. Raghavan", 84, 15, null], ["M. Subramani", 73, 60, "offspin"],
      ["K. Krishnan", 70, 10, null, true], ["A. Venkat", 63, 64, "pace"], ["P. Ashwath", 50, 78, "offspin"], ["T. Murali", 33, 80, "legspin"],
      ["G. Balaji", 27, 82, "swing"], ["N. Sundar", 22, 79, "pace"], ["L. Kumar", 13, 75, "pace"],
    ] as Row[]).map(p),
  },
  {
    id: "kol", name: "Kolkata Comets", short: "KOL", primary: "#4a148c", secondary: "#ffca28",
    players: ([
      ["S. Ganguli", 82, 25, null], ["A. Bose", 78, 15, null], ["R. Chatterji", 80, 10, null], ["D. Mitra", 71, 57, "legspin"],
      ["P. Sen", 67, 10, null, true], ["T. Dutta", 65, 66, "swing"], ["K. Das", 49, 73, "offspin"], ["B. Roy", 35, 81, "pace"],
      ["N. Ghosh", 24, 84, "pace"], ["J. Sarkar", 19, 78, "legspin"], ["M. Paul", 12, 74, "swing"],
    ] as Row[]).map(p),
  },
  {
    id: "hyd", name: "Hyderabad Hawks", short: "HYD", primary: "#e65100", secondary: "#263238",
    players: ([
      ["A. Reddy", 81, 10, null], ["V. Laxman", 85, 15, null], ["S. Rayudu", 78, 20, null], ["K. Varma", 70, 55, "offspin"],
      ["P. Naidu", 68, 10, null, true], ["R. Siraj", 60, 70, "pace"], ["T. Goud", 52, 70, "legspin"], ["M. Chari", 34, 79, "swing"],
      ["H. Ali", 27, 85, "pace"], ["F. Khan", 20, 78, "offspin"], ["Y. Rao", 14, 76, "pace"],
    ] as Row[]).map(p),
  },
  {
    id: "jai", name: "Jaipur Jaguars", short: "JAI", primary: "#ad1457", secondary: "#80deea",
    players: ([
      ["R. Rathore", 80, 10, null], ["V. Shekhawat", 79, 25, null], ["A. Chauhan", 83, 15, null], ["M. Bishnoi", 69, 64, "legspin"],
      ["K. Meena", 67, 10, null, true], ["D. Choudhary", 64, 67, "pace"], ["S. Jat", 51, 72, "swing"], ["P. Saini", 33, 82, "pace"],
      ["L. Gehlot", 25, 80, "offspin"], ["N. Yadav", 18, 79, "swing"], ["T. Sharma", 12, 75, "pace"],
    ] as Row[]).map(p),
  },
  {
    id: "pun", name: "Pune Panthers", short: "PUN", primary: "#00695c", secondary: "#ffab00",
    players: ([
      ["O. Joshi", 81, 10, null], ["S. Gokhale", 77, 15, null], ["A. Bapat", 84, 20, null], ["N. Ranade", 71, 61, "offspin"],
      ["H. Deshpande", 68, 10, null, true], ["K. Bhide", 63, 68, "swing"], ["R. Apte", 52, 71, "legspin"], ["Y. Phadke", 35, 80, "pace"],
      ["M. Karve", 24, 83, "pace"], ["G. Sathe", 20, 78, "swing"], ["V. Limaye", 13, 75, "offspin"],
    ] as Row[]).map(p),
  },
  {
    id: "lko", name: "Lucknow Lancers", short: "LKO", primary: "#0097a7", secondary: "#ff7043",
    players: ([
      ["F. Siddiqui", 82, 10, null], ["P. Tiwari", 78, 20, null], ["A. Rizvi", 83, 15, null], ["S. Awasthi", 70, 62, "legspin"],
      ["M. Srivastava", 67, 10, null, true], ["J. Dubey", 63, 69, "pace"], ["K. Pandey", 50, 73, "offspin"], ["R. Mishra", 34, 81, "swing"],
      ["Z. Khan", 26, 83, "pace"], ["V. Shukla", 19, 78, "pace"], ["H. Ansari", 12, 76, "legspin"],
    ] as Row[]).map(p),
  },
];

export const team = (id: string) => TEAMS.find((t) => t.id === id) ?? TEAMS[0];

/** The human's side: their named player opens, the rest are fictional team-mates. */
export function userTeam(name: string, primary: string, secondary: string, label = "Legends XI", short = "LEG"): TeamDef {
  const mates: Row[] = [
    [name || "You", 84, 45, "pace"], ["R. Menon", 80, 15, null], ["Z. Qureshi", 83, 20, null], ["A. Fernandes", 72, 60, "offspin"],
    ["I. Kaur", 69, 10, null, true], ["T. Wadia", 64, 70, "swing"], ["E. Pinto", 52, 74, "legspin"], ["G. Dhillon", 34, 81, "pace"],
    ["U. Bhatt", 26, 84, "pace"], ["C. Lobo", 20, 78, "swing"], ["W. Mistry", 13, 76, "offspin"],
  ];
  return { id: "user", name: label, short, primary, secondary, players: mates.map(p) };
}
