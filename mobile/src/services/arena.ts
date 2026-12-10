import { api as authFetch } from "../core/api";

export type ArenaMode = "speed" | "vocabulary" | "listening";
export interface ArenaPlayer {
  id: string;
  name: string;
  avatar: string | null;
  ready: boolean;
  online: boolean;
  score: number | null;
  answered: boolean;
  xpDelta: number;
}
export interface ArenaMatch {
  id: string;
  code: string;
  hostId: string;
  mode: ArenaMode;
  wager: number;
  status: "waiting" | "searching" | "playing" | "finished" | "cancelled";
  round: number;
  rounds: number;
  expiresAt: number;
  endsAt: number | null;
  serverTime: number;
  winnerId: string | null;
  players: ArenaPlayer[];
  question: {
    prompt: string;
    options: string[];
    audio?: string;
    audioStart?: number;
    audioEnd?: number | null;
  } | null;
  feedback: { correct: boolean; answer: string } | null;
  submitted: boolean;
}
export interface ArenaLeader {
  user_id: string;
  name: string;
  avatar: string | null;
  wins: number;
  losses: number;
  draws: number;
  earned_xp: number;
}
export interface ArenaHistoryItem {
  id: string;
  mode: ArenaMode;
  wager: number;
  status: string;
  winner_id: string | null;
  finished_at: number;
  score: number;
  xp_delta: number;
  opponent: string | null;
}
export interface ArenaTransaction {
  id: number;
  xp_amount: number;
  dedupe_key: string;
  created_at: string;
}
export interface ArenaLobby {
  balance: number;
  modes: { id: ArenaMode; name: string; rounds: number; seconds: number }[];
  ranks: { name: string; wager: number }[];
  stats: { wins: number; losses: number; draws: number; earned_xp: number };
  active: ArenaMatch | null;
}
const post = <T>(path: string, data?: unknown) =>
  authFetch<T>(`/arena${path}`, {
    method: "POST",
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
export const arenaApi = {
  lobby: () => authFetch<ArenaLobby>("/arena/lobby"),
  leaders: () => authFetch<ArenaLeader[]>("/arena/leaderboard"),
  history: () => authFetch<ArenaHistoryItem[]>("/arena/history"),
  transactions: () => authFetch<ArenaTransaction[]>("/arena/transactions"),
  create: (mode: ArenaMode, wager: number, quick = false) =>
    post<ArenaMatch>(quick ? "/queue" : "/rooms", { mode, wager }),
  join: (code: string) => post<ArenaMatch>("/join", { code }),
  state: (id: string) => authFetch<ArenaMatch>(`/arena/matches/${id}`),
  action: (id: string, action: "ready" | "start" | "leave") =>
    post<ArenaMatch>(`/matches/${id}/${action}`),
  answer: (id: string, round: number, answer: string) =>
    post<ArenaMatch>(`/matches/${id}/answer`, { round, answer }),
};

/** Vietnamese names for the three server modes (server ids stay unchanged). */
export const ARENA_MODE_LABELS: Record<ArenaMode, string> = {
  speed: "Ngữ pháp tốc độ (Part 5)",
  vocabulary: "Từ vựng chớp nhoáng",
  listening: "Nghe điền từ",
};
/** Fallback round length (seconds) if the lobby has not loaded; mirrors the server modes. */
export const ARENA_MODE_SECONDS: Record<ArenaMode, number> = {
  speed: 15,
  vocabulary: 10,
  listening: 20,
};
export const MIN_WAGER = 10;
export const MAX_WAGER = 1000;

export const isTerminal = (m: Pick<ArenaMatch, "status">) =>
  m.status === "finished" || m.status === "cancelled";

/** Room codes are 6 characters from A–Z and 2–9 (server pattern `[A-Z2-9]{6}`). */
export const normalizeJoinCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, "")
    .slice(0, 6);

/** A wager the server will accept: whole XP, 10–1000 and not more than the balance. */
export const canAffordWager = (wager: number, balance: number | undefined) =>
  balance !== undefined &&
  Number.isInteger(wager) &&
  wager >= MIN_WAGER &&
  wager <= MAX_WAGER &&
  wager <= balance;

/** Polling cadence, same as web: 1 s while playing, 2.5 s otherwise, back off up to 15 s on errors. */
export const arenaPollDelay = (
  failures: number,
  status: ArenaMatch["status"] | undefined,
) =>
  failures > 0
    ? Math.min(15000, 1000 * 2 ** failures)
    : status === "playing"
      ? 1000
      : 2500;

/** Server timestamps are seconds; `offsetMs` is serverTime − device clock. */
export const arenaClock = (
  match: Pick<ArenaMatch, "endsAt" | "expiresAt" | "mode">,
  nowMs: number,
  roundSeconds: number,
) => {
  const now = nowMs / 1000;
  return {
    /** Seconds left in the current round. */
    seconds: match.endsAt ? Math.max(0, Math.ceil(match.endsAt - now)) : 0,
    /** Seconds before the round opens (the server starts the first round 3 s after "start"). */
    countdown: match.endsAt
      ? Math.max(0, Math.ceil(match.endsAt - roundSeconds - now))
      : 0,
    /** Seconds before a waiting room expires. */
    expiresIn: Math.max(0, Math.ceil(match.expiresAt - now)),
  };
};
