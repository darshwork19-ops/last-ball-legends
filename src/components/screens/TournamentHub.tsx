"use client";

import { useState } from "react";
import { DIFFICULTIES, GROUNDS } from "@/lib/game/config";
import {
  LEAGUE_NAME,
  STAGE_NAME,
  advance,
  caps,
  configForFixture,
  newTournament,
  nextFixture,
  simUserFixture,
  table,
  teamName,
  userGamesPlayed,
  userGamesTotal,
  type Fixture,
  type SeasonLength,
  type Stage,
  type TournamentState,
} from "@/lib/game/tournament";
import type { DifficultyId } from "@/lib/game/types";
import { ConfirmButton, Icon, Screen, Section, Segmented, TopBar } from "./common";
import Toss from "./Toss";
import type { ScreenProps } from "./types";
import styles from "./screens.module.css";

export default function TournamentHub({ profile, setProfile, go, onStart }: ScreenProps) {
  const cup = profile.tournament;
  const [diff, setDiff] = useState<DifficultyId>(profile.settings.defaultDifficulty);
  const [overs, setOvers] = useState(5);
  const [length, setLength] = useState<SeasonLength>("full");
  const [tossing, setTossing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const save = (t: TournamentState | null) => setProfile({ ...profile, tournament: t });
  const run = (f: () => TournamentState | null) => {
    setBusy(true);
    // let the button show its busy state before the season simulates
    setTimeout(() => {
      save(f());
      setBusy(false);
    }, 30);
  };

  if (!cup) {
    return (
      <Screen>
        <TopBar title={LEAGUE_NAME} kicker="T20 franchise league" onBack={() => go("menu")} profile={profile} />
        <div className={styles.setupGrid}>
          <div className={styles.setupMain}>
            <div className={`${styles.panel} ${styles.cupHero}`}>
              <Icon name="trophy" size={40} />
              <div>
                <h2>Ten franchises. One trophy.</h2>
                <p className={styles.muted}>
                  The IPL format: a league stage, then the top four go to the playoffs. Qualifier 1 sends the winner straight to the final; the loser gets a second chance in Qualifier 2 against the Eliminator winner.
                </p>
              </div>
            </div>
            <Section title="Season">
              <Segmented<SeasonLength>
                value={length}
                onChange={setLength}
                options={[
                  { value: "full", label: "Full season", sub: "14 league games each, like the IPL" },
                  { value: "short", label: "Short season", sub: "Play every team once: 9 games" },
                ]}
              />
            </Section>
            <Section title="Match length">
              <Segmented
                value={overs}
                onChange={setOvers}
                options={[
                  { value: 2, label: "2 overs", sub: "A few minutes" },
                  { value: 5, label: "5 overs", sub: "Quick T20" },
                  { value: 10, label: "10 overs", sub: "Half a T20" },
                  { value: 20, label: "20 overs", sub: "Full T20" },
                ]}
              />
              <p className={styles.hint}>Every match in the season uses this length, so net run rate stays fair. You can let the AI play any of your matches for you.</p>
            </Section>
            <Section title="Difficulty">
              <Segmented wrap value={diff} onChange={setDiff} options={DIFFICULTIES.map((d) => ({ value: d.id, label: d.name }))} />
              <p className={styles.hint}>{DIFFICULTIES.find((d) => d.id === diff)?.blurb} Winning the title pays 300 coins and 250 XP before difficulty bonus.</p>
            </Section>
          </div>
          <aside className={`${styles.panel} ${styles.setupSummary}`}>
            <span className={styles.kicker}>Ready?</span>
            <p className={styles.muted}>
              {length === "full" ? "14" : "9"} league games for you, {overs}-over matches, then the playoffs if you make the top four.
            </p>
            <button className={styles.primaryBtn} disabled={busy} onClick={() => run(() => advance(newTournament({ difficulty: diff, overs, length })))}>
              {busy ? "Drawing up the fixtures…" : "Start the season"}
            </button>
          </aside>
        </div>
      </Screen>
    );
  }

  const rows = table(cup, profile);
  const ni = nextFixture(cup);
  const next = ni >= 0 ? cup.fixtures[ni] : null;
  const oppId = next ? next.sides.find((s) => s !== "user")! : null;
  const champ = cup.champion ? teamName(cup.champion, profile) : null;
  const dname = DIFFICULTIES.find((d) => d.id === cup.difficulty)?.name;
  const played = userGamesPlayed(cup);
  const total = userGamesTotal(cup);
  const { orange, purple } = caps(cup);
  const playoffs = cup.fixtures.filter((f) => f.stage);
  const mine = cup.fixtures.map((f, i) => ({ f, i })).filter(({ f }) => f.sides.includes("user"));
  const others = cup.fixtures.map((f, i) => ({ f, i })).filter(({ f }) => !f.sides.includes("user") && f.result);
  const userOut = cup.stage !== "league" && !next && cup.stage !== "done";
  const stageText = cup.stage === "league" ? `League stage · ${played}/${total}` : cup.stage === "playoffs" ? "Playoffs" : "Season over";
  const tn = (id: string) => teamName(id, profile);

  return (
    <Screen>
      <TopBar title={LEAGUE_NAME} kicker={`${cup.overs} overs · ${dname} · ${stageText}`} onBack={() => go("menu")} profile={profile} />
      <div className={styles.cupLayout}>
        <div className={styles.cupMain}>
          {cup.stage === "done" ? (
            <div className={`${styles.panel} ${styles.cupHero} ${cup.champion === "user" ? styles.cupWon : ""}`}>
              <Icon name="trophy" size={44} />
              <div>
                <span className={styles.kicker}>Champions</span>
                <h2>{cup.champion === "user" ? `You won the ${LEAGUE_NAME}!` : `${champ?.name} are the champions.`}</h2>
                <p className={styles.muted}>{cup.champion === "user" ? "Your name is on the trophy." : "Regroup and go again next season."}</p>
              </div>
              <button className={styles.primaryBtn} onClick={() => save(null)}>New season</button>
            </div>
          ) : next && oppId ? (
            <div className={`${styles.panel} ${styles.nextFixture}`}>
              <span className={styles.kicker}>{next.stage ? STAGE_NAME[next.stage] : `Match ${played + 1} of ${total}`}</span>
              <div className={styles.versus}>
                <TeamBadge id={next.sides[0]} profile={profile} />
                <span className={styles.vs}>vs</span>
                <TeamBadge id={next.sides[1]} profile={profile} />
              </div>
              <p className={styles.muted}>
                {GROUNDS.find((g) => g.id === next.groundId)?.name} · {next.sides[0] === "user" ? "home" : "away"}
                {next.stage ? " · under lights" : ""}
              </p>
              <div className={styles.fixtureActions}>
                <button className={styles.primaryBtn} onClick={() => setTossing(true)} disabled={busy}>
                  <Icon name="play" /> Play {next.stage ? STAGE_NAME[next.stage] : "match"}
                </button>
                <button className={styles.ghostBtn} disabled={busy} onClick={() => run(() => simUserFixture(cup, profile))}>
                  {busy ? "Simulating…" : "Let the AI play it"}
                </button>
              </div>
            </div>
          ) : userOut ? (
            <div className={`${styles.panel} ${styles.cupHero}`}>
              <Icon name="trophy" size={40} />
              <div>
                <span className={styles.kicker}>Knocked out</span>
                <h2>Your season is over.</h2>
                <p className={styles.muted}>Watch the rest of the playoffs play out.</p>
              </div>
              <button className={styles.primaryBtn} disabled={busy} onClick={() => run(() => advance(cup))}>Simulate to the final</button>
            </div>
          ) : null}

          {playoffs.length ? <Bracket fixtures={playoffs} profile={profile} /> : null}

          <Section title="Your matches">
            <ul className={styles.fixtures}>
              {(showAll ? mine : [...mine.filter(({ f }) => f.result).slice(-3), ...mine.filter(({ f }) => !f.result).slice(0, 4)]).map(({ f, i }) => (
                <FixtureRow key={i} f={f} tag={f.stage ? STAGE_NAME[f.stage] : `M${mine.findIndex((x) => x.i === i) + 1}`} next={i === ni} profile={profile} mine />
              ))}
            </ul>
            {mine.length > 6 ? (
              <button className={styles.linkBtn} onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show fewer" : `Show all ${mine.filter((x) => !x.f.stage).length} league matches`}
              </button>
            ) : null}
          </Section>

          {others.length ? (
            <Section title="Around the league">
              <ul className={styles.fixtures}>
                {others.slice(-6).reverse().map(({ f, i }) => (
                  <FixtureRow key={i} f={f} tag={f.stage ? STAGE_NAME[f.stage] : "Result"} profile={profile} />
                ))}
              </ul>
            </Section>
          ) : null}
        </div>

        <aside className={`${styles.panel} ${styles.cupTable}`}>
          <span className={styles.kicker}>Points table</span>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>#</th>
                <th className={styles.left}>Team</th>
                <th>P</th>
                <th>W</th>
                <th>L</th>
                <th>Pts</th>
                <th>NRR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={`${r.id === "user" ? styles.meRow : ""} ${i === 3 ? styles.cutRow : ""}`}>
                  <td>{i < 4 ? <b className={styles.qMark}>{i + 1}</b> : i + 1}</td>
                  <td className={styles.left}>
                    <span className={styles.tableTeam}>
                      <i style={{ background: tn(r.id).primary }} />
                      {r.short}
                      <span className={styles.form} aria-label={`Form: ${r.form.join(" ")}`}>
                        {r.form.map((x, k) => (
                          <em key={k} className={x === "W" ? styles.formW : x === "L" ? styles.formL : ""} />
                        ))}
                      </span>
                    </span>
                  </td>
                  <td>{r.played}</td>
                  <td>{r.won}</td>
                  <td>{r.lost}</td>
                  <td><b>{r.points}</b></td>
                  <td>{r.nrr >= 0 ? "+" : ""}{r.nrr.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.hint}>Top four reach the playoffs. 2 points a win, 1 for a tie; net run rate splits teams level on points.</p>

          <div className={styles.capGrid}>
            <CapList title="Orange Cap" sub="Most runs" color="#ff9f1c" rows={orange.map((p) => ({ key: `${p.team}${p.name}`, name: p.name, team: tn(p.team).short, main: p.runs, note: `SR ${p.balls ? ((p.runs / p.balls) * 100).toFixed(0) : 0} · HS ${p.high}` }))} />
            <CapList title="Purple Cap" sub="Most wickets" color="#9b5de5" rows={purple.map((p) => ({ key: `${p.team}${p.name}`, name: p.name, team: tn(p.team).short, main: p.wkts, note: `Econ ${p.bowlBalls ? ((p.bowlRuns / p.bowlBalls) * 6).toFixed(1) : "-"} · BB ${p.best[0]}/${p.best[1]}` }))} />
          </div>
          {cup.stage !== "done" ? <ConfirmButton label="Abandon season" confirmLabel="Tap again to abandon" onConfirm={() => save(null)} /> : null}
        </aside>
      </div>
      {tossing && next && oppId ? (
        <Toss
          sides={["Legends XI", teamName(oppId).name]}
          caller={0}
          aiSide={1}
          onCancel={() => setTossing(false)}
          onDone={(battingFirst) => onStart({ ...configForFixture(cup, profile, ni), battingFirst })}
        />
      ) : null}
    </Screen>
  );
}

type P = ScreenProps["profile"];

function TeamBadge({ id, profile }: { id: string; profile: P }) {
  const t = teamName(id, profile);
  return (
    <span className={styles.vsTeam} style={{ ["--team" as string]: t.primary }}>
      <i className={styles.teamCrest}>{t.short}</i>
      {t.name}
    </span>
  );
}

function FixtureRow({ f, tag, next, profile, mine }: { f: Fixture; tag: string; next?: boolean; profile: P; mine?: boolean }) {
  const a = teamName(f.sides[0], profile);
  const b = teamName(f.sides[1], profile);
  const r = f.result;
  const won = r && r.winner !== null ? f.sides[r.winner] : null;
  return (
    <li className={`${mine ? styles.myFixture : ""} ${next ? styles.nextRow : ""}`}>
      <span className={styles.fixtureTag}>{tag}</span>
      <span className={styles.fixtureTeams}>
        <b className={won === f.sides[0] ? styles.winTeam : ""}>{a.short}</b> {r ? `${r.runs[0]}/${r.wkts[0]}` : ""} <span className={styles.muted}>v</span>{" "}
        <b className={won === f.sides[1] ? styles.winTeam : ""}>{b.short}</b> {r ? `${r.runs[1]}/${r.wkts[1]}` : ""}
      </span>
      <small className={styles.muted}>
        {r ? `${r.text}${r.pom ? ` · Player of the match: ${r.pom}` : ""}` : next ? "Next up" : GROUNDS.find((g) => g.id === f.groundId)?.name}
      </small>
    </li>
  );
}

function Bracket({ fixtures, profile }: { fixtures: Fixture[]; profile: P }) {
  const order: Stage[] = ["q1", "elim", "q2", "final"];
  return (
    <Section title="Playoffs">
      <div className={styles.bracket}>
        {order.map((s) => {
          const f = fixtures.find((x) => x.stage === s);
          return (
            <div key={s} className={`${styles.bracketGame} ${s === "final" ? styles.bracketFinal : ""}`}>
              <span className={styles.kicker}>{STAGE_NAME[s]}</span>
              {f ? (
                f.sides.map((id, i) => {
                  const t = teamName(id, profile);
                  const won = f.result && f.result.winner === i;
                  return (
                    <span key={id} className={`${styles.bracketTeam} ${won ? styles.winTeam : ""} ${id === "user" ? styles.bracketMe : ""}`}>
                      <i style={{ background: t.primary }} />
                      {t.short}
                      <b>{f.result ? `${f.result.runs[i]}/${f.result.wkts[i]}` : ""}</b>
                    </span>
                  );
                })
              ) : (
                <span className={styles.muted}>To be decided</span>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function CapList({ title, sub, color, rows }: { title: string; sub: string; color: string; rows: { key: string; name: string; team: string; main: number; note: string }[] }) {
  return (
    <div className={styles.capList}>
      <span className={styles.capHead} style={{ ["--cap" as string]: color }}>
        <i />
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      {rows.length ? (
        <ol>
          {rows.map((r) => (
            <li key={r.key}>
              <span>
                {r.name} <small className={styles.muted}>{r.team}</small>
                <small className={styles.capNote}>{r.note}</small>
              </span>
              <b>{r.main}</b>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.hint}>No matches played yet.</p>
      )}
    </div>
  );
}
