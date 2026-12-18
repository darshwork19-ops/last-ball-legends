import type { Profile, Reward } from "@/lib/game/progress";
import type { Match, MatchConfig, MatchSummary } from "@/lib/game/types";

export type ScreenId =
  | "menu"
  | "lastover"
  | "mystery"
  | "quick"
  | "twoplayer"
  | "practice"
  | "challenges"
  | "tournament"
  | "career"
  | "locker"
  | "settings"
  | "howto"
  | "result";

export interface ScreenProps {
  profile: Profile;
  setProfile: (p: Profile) => void;
  go: (screen: ScreenId, arg?: unknown) => void;
  onStart: (config: MatchConfig) => void;
  /** Optional argument passed with go(), e.g. go("challenges", "daily") */
  arg?: unknown;
  /** Open the play-test feedback form */
  onFeedback?: () => void;
}

export interface ResultProps extends ScreenProps {
  match: Match;
  summary: MatchSummary;
  reward: Reward | null;
  onReplay: () => void;
  onNext?: () => void;
  /** Label for the Next button, e.g. "Next match" */
  nextLabel?: string;
}
