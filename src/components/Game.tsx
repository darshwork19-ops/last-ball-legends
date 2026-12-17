"use client";
// Root router: owns the saved profile, the current menu screen and the full-screen match.

import { useCallback, useEffect, useState } from "react";
import MatchView from "@/components/match/MatchView";
import {
  CareerScreen,
  ChallengesScreen,
  HowToPlay,
  LockerScreen,
  MainMenu,
  PracticeSetup,
  QuickSetup,
  ResultScreen,
  SettingsScreen,
  TournamentHub,
  TwoPlayerSetup,
  type ScreenId,
  type ScreenProps,
} from "@/components/screens";
import { summaryFor } from "@/lib/game/match";
import { loadProfile, refreshDaily, saveProfile, settleMatch, type Profile, type Reward, type Settings } from "@/lib/game/progress";
import { setAudio } from "@/lib/game/sound";
import { track } from "@/lib/telemetry";
import { FeedbackModal, SignInModal } from "@/components/screens/TesterModals";
import type { Match, MatchConfig, MatchSummary } from "@/lib/game/types";

interface Playing {
  config: MatchConfig;
  key: number;
}

interface Finished {
  match: Match;
  summary: MatchSummary;
  reward: Reward | null;
}

function initialProfile(): Profile | null {
  if (typeof window === "undefined") return null;
  try {
    return refreshDaily(loadProfile());
  } catch {
    return loadProfile();
  }
}

export default function Game() {
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [screen, setScreen] = useState<ScreenId>("menu");
  const [arg, setArg] = useState<unknown>(undefined);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [feedback, setFeedback] = useState<null | string>(null);

  // Fetch the 3D player models while the menus are up, so matches open with them ready.
  useEffect(() => {
    void import("./render3d/rig").then((m) => m.loadPlayerModels());
  }, []);

  // The save lives in localStorage, so load it after hydration.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProfileState(initialProfile());
  }, []);

  useEffect(() => {
    if (!profile) return;
    const s = profile.settings;
    setAudio({ master: s.master, sfx: s.sfx, crowd: s.crowd, voice: s.voice, muted: s.muted });
  }, [profile]);

  const setProfile = useCallback((p: Profile) => {
    setProfileState(p);
    saveProfile(p);
  }, []);

  const go = useCallback((s: ScreenId, a?: unknown) => {
    setArg(a);
    setScreen(s);
    window.scrollTo(0, 0);
  }, []);

  const onStart = useCallback((config: MatchConfig) => {
    // Full screen must start from the player's click, which this call is part of.
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: "hide" })
        .then(() => (window.screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape"))
        .catch(() => undefined);
    }
    setFinished(null);
    setPlaying({ config, key: Date.now() });
  }, []);

  const onSettings = useCallback((s: Partial<Settings>) => {
    setProfileState((p) => {
      if (!p) return p;
      const next = { ...p, settings: { ...p.settings, ...s } };
      saveProfile(next);
      return next;
    });
  }, []);

  const onComplete = useCallback(
    (match: Match) => {
      if (!profile) return;
      const c = match.config;
      const twoP = c.control[0].who === "human" && c.control[1].who === "human";
      const humanTeam: 0 | 1 = c.control[0].who === "human" ? 0 : 1;
      let result: Finished;
      if (twoP) {
        result = { match, summary: summaryFor(match, 0), reward: null };
      } else {
        try {
          const { summary, reward } = settleMatch(profile, match, humanTeam);
          setProfile(reward.profile);
          result = { match, summary, reward };
        } catch (e) {
          console.error(e);
          result = { match, summary: summaryFor(match, humanTeam), reward: null };
        }
      }
      const s = result.summary;
      track(profile, "match", { mode: c.mode, difficulty: c.difficulty, overs: c.overs, view: profile.settings.view, won: s.won, runs: s.runs, balls: s.balls, fours: s.fours, sixes: s.sixes, perfects: s.perfects, outs: s.outs, wickets: s.wickets, team: s.teamScore, opp: s.oppScore, result: s.resultText });
      // ask for feedback after the tester's first real match, once
      const played = (profile.stats.matches ?? 0) + 1;
      if (!profile.feedbackCount && c.mode !== "practice") setTimeout(() => setFeedback(`after match ${played}`), 1800);
      setPlaying(null);
      setFinished(result);
      setScreen("result");
    },
    [profile, setProfile],
  );

  if (!profile) return <div style={{ position: "fixed", inset: 0, background: "#05080f" }} />;

  if (playing) {
    return (
      <MatchView
        key={playing.key}
        config={playing.config}
        settings={profile.settings}
        onSettings={onSettings}
        onExit={() => {
          setPlaying(null);
          setScreen("menu");
        }}
        onComplete={onComplete}
      />
    );
  }

  const props: ScreenProps = { profile, setProfile, go, onStart, arg, onFeedback: () => setFeedback("menu") };
  const overlays = (
    <>
      {!profile.tester ? <SignInModal profile={profile} setProfile={setProfile} /> : null}
      {feedback && profile.tester ? <FeedbackModal profile={profile} setProfile={setProfile} after={feedback} onClose={() => setFeedback(null)} /> : null}
    </>
  );

  if (screen === "result" && finished) {
    const c = finished.match.config;
    const next =
      c.mode === "tournament"
        ? { onNext: () => go("tournament"), nextLabel: "Back to the league" }
        : c.challengeId && c.mode !== "daily"
          ? { onNext: () => go("challenges"), nextLabel: "More challenges" }
          : {};
    return (
      <>
      {overlays}
      <ResultScreen
        {...props}
        match={finished.match}
        summary={finished.summary}
        reward={finished.reward}
        onReplay={() => onStart({ ...c, seed: Math.floor(Math.random() * 1e9) })}
        {...next}
      />
      </>
    );
  }

  const page = (() => {
  switch (screen) {
    case "quick":
      return <QuickSetup {...props} />;
    case "twoplayer":
      return <TwoPlayerSetup {...props} />;
    case "practice":
      return <PracticeSetup {...props} />;
    case "challenges":
      return <ChallengesScreen {...props} />;
    case "tournament":
      return <TournamentHub {...props} />;
    case "career":
      return <CareerScreen {...props} />;
    case "locker":
      return <LockerScreen {...props} />;
    case "settings":
      return <SettingsScreen {...props} />;
    case "howto":
      return <HowToPlay {...props} />;
    default:
      return <MainMenu {...props} />;
  }
  })();
  return (
    <>
      {page}
      {overlays}
    </>
  );
}
