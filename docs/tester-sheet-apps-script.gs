// Last Ball Legends: play-test data collector (Darsh Shah, Vion Dsouza)
// Paste into the Google Sheet: Extensions > Apps Script, replace everything, Save,
// then Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.
// Copy the Web app URL; it becomes TESTER_SHEET_URL on Vercel.

const TABS = {
  signin: ["Time", "Tester ID", "Name", "Device", "Plays cricket games"],
  feedback: ["Time", "Tester ID", "Name", "Device", "Stars", "Controls", "Difficulty", "Liked", "Fix or add", "When"],
  match: ["Time", "Tester ID", "Name", "Device", "Mode", "Difficulty", "Overs", "Camera", "Won", "Runs", "Balls", "4s", "6s", "Perfect hits", "Outs", "Wickets", "Team score", "Opponent", "Result"],
};
const TAB_NAME = { signin: "Sign-ins", feedback: "Feedback", match: "Matches" };

function doPost(e) {
  const ev = JSON.parse(e.postData.contents);
  const kind = ev.kind;
  if (!TABS[kind]) return ContentService.createTextOutput("bad kind");
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(TAB_NAME[kind]);
  if (!sheet) {
    sheet = book.insertSheet(TAB_NAME[kind]);
    sheet.appendRow(TABS[kind]);
    sheet.getRange(1, 1, 1, TABS[kind].length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  const d = ev.data || {};
  const base = [new Date(ev.at), ev.testerId, ev.name, ev.device];
  const rows = {
    signin: [d.playsCricketGames],
    feedback: [d.stars, d.controls, d.difficulty, d.liked, d.fix, d.after],
    match: [d.mode, d.difficulty, d.overs, d.view, d.won === null ? "" : d.won ? "Won" : "Lost", d.runs, d.balls, d.fours, d.sixes, d.perfects, d.outs, d.wickets, d.team, d.opp, d.result],
  };
  sheet.appendRow(base.concat(rows[kind]));
  return ContentService.createTextOutput("ok");
}
