import { elapsedAt, SessionClock } from './sessionClock';
import { LoggedSession, median, plausibleDuration } from './trainingDays';

/**
 * "Still training?": when a workout left open is asked about, and when its
 * clock stops by itself. Pure logic; see docs/session-check.md.
 *
 * Everything is worked out from saved times, never from a timer that has to
 * survive: the app may be closed when the moment comes, and the pause is then
 * applied, dated back, the next time it opens.
 */

const MINUTE = 60_000;

/** Until there are enough sessions to know better, a session lasts an hour. */
export const DEFAULT_SESSION_MS = 60 * MINUTE;
/** One or two sessions, maybe just trying the app, do not say how long one usually takes. */
const MIN_SESSIONS = 3;
/** Past the usual length, before asking. */
export const MARGIN_MS = 15 * MINUTE;
/** Without touching the workout, before asking. */
export const IDLE_MS = 15 * MINUTE;
/** The same, once the athlete has said they were still training. */
export const IDLE_AGAIN_MS = 25 * MINUTE;
/** Without an answer, before the clock pauses. */
export const ANSWER_MS = 15 * MINUTE;

/** The notification that asks; it is also how its answers are told apart. */
export const SESSION_CHECK_ID = 'session-check';

/** The session clock, with what the check needs to know about it. */
export interface CheckedClock extends SessionClock {
    /** Wall-clock time the workout was last touched. */
    lastActivityAtMs: number | null;
    /** Whether "still training" was answered in this session. */
    stillTraining: boolean;
}

export type SessionCheckPhase = 'none' | 'ask' | 'pause';

/** How long a session usually takes, from the ones saved lately. */
export function usualSessionMs(sessions: Pick<LoggedSession, 'durationMin'>[]): number {
    const minutes = sessions.map((session) => plausibleDuration(session.durationMin)).filter((value) => value !== null);
    const usual = minutes.length >= MIN_SESSIONS ? median(minutes) : null;
    return usual === null ? DEFAULT_SESSION_MS : usual * MINUTE;
}

/**
 * When to ask, if the workout is not touched again: past the usual length and
 * its margin, and idle for a while. Null while the clock is stopped.
 */
export function askAtMs(clock: CheckedClock, usualMs: number): number | null {
    const { isRunning, startedAtMs, accumulatedMs, lastActivityAtMs, stillTraining } = clock;
    if (!isRunning || startedAtMs === null || lastActivityAtMs === null) return null;
    const longAt = startedAtMs + usualMs + MARGIN_MS - accumulatedMs;
    return Math.max(longAt, lastActivityAtMs + (stillTraining ? IDLE_AGAIN_MS : IDLE_MS));
}

/** What the workout needs at `nowMs`: nothing, the question, or its clock paused. */
export function sessionCheckPhase(clock: CheckedClock, usualMs: number, nowMs: number): SessionCheckPhase {
    const askAt = askAtMs(clock, usualMs);
    if (askAt === null || nowMs < askAt) return 'none';
    return nowMs < askAt + ANSWER_MS ? 'ask' : 'pause';
}

/** The session's time when the workout was last touched: what is left without the idle time. */
export function activeElapsedMs(clock: CheckedClock, nowMs: number): number {
    return elapsedAt(clock, Math.min(nowMs, clock.lastActivityAtMs ?? nowMs));
}

/** Sets and mini-sets ticked so far, to notice when another one is. */
export function countTicked(sets: Record<string, { completed: boolean; minis?: string[] }[]>): number {
    return Object.values(sets).flat().reduce((sum, log) => sum + (log.completed ? 1 : 0) + (log.minis?.length ?? 0), 0);
}
