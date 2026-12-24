/** The session clock: wall-clock times, so it keeps counting while the app is closed. */
export interface SessionClock {
    isRunning: boolean;
    startedAtMs: number | null;
    accumulatedMs: number;
}

/** The clock's running time at `nowMs`. */
export function elapsedAt({ isRunning, startedAtMs, accumulatedMs }: SessionClock, nowMs: number): number {
    return isRunning && startedAtMs !== null ? accumulatedMs + Math.max(0, nowMs - startedAtMs) : accumulatedMs;
}

/** One lap of the session ring: a typical session lasts about an hour. */
export const RING_LAP_MS = 60 * 60 * 1000;

/** Parts of the ring as fractions of a lap, each one drawn clockwise from the top. */
export interface RingSegments {
    /** The warm-up: from the top to here. */
    warmupEnd: number;
    /** Lifting: from the end of the warm-up to here. */
    workEnd: number;
    /** Time past the first hour, drawn as a second lap inside the first. */
    overtime: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Splits the session's time into what the ring draws. The warm-up is part of
 * the session, so the ring counts from the moment the warm-up starts.
 */
export function getRingSegments(elapsedMs: number, warmupLimitMs: number): RingSegments {
    const elapsed = Math.max(0, elapsedMs);
    const warmup = Math.min(elapsed, Math.max(0, warmupLimitMs));
    return {
        warmupEnd: clamp01(warmup / RING_LAP_MS),
        workEnd: clamp01(elapsed / RING_LAP_MS),
        overtime: clamp01((elapsed - RING_LAP_MS) / RING_LAP_MS),
    };
}

/** A rest between sets, counted up from when the set was ticked. */
export interface RestClock {
    startedAtMs: number;
    /** Suggested rest for the exercise: a reference, not a limit. */
    goalMs: number;
}

export interface RestProgress {
    elapsedMs: number;
    /** Share of the goal rested so far, 0 to 1. */
    progress: number;
    reached: boolean;
}

export function getRestProgress(rest: RestClock, nowMs: number): RestProgress {
    const elapsedMs = Math.max(0, nowMs - rest.startedAtMs);
    const reached = elapsedMs >= rest.goalMs;
    return {
        elapsedMs,
        progress: rest.goalMs > 0 ? clamp01(elapsedMs / rest.goalMs) : 1,
        reached,
    };
}

const pad = (n: number) => n.toString().padStart(2, '0');

/** 00:38:12 */
export function formatHms(ms: number): string {
    const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return `${pad(hours)}:${pad(minutes)}:${pad(totalSeconds % 60)}`;
}

/** 1 h 05 min, or 48 min under an hour. */
export function formatHoursMinutes(ms: number): string {
    const total = Math.floor(Math.max(0, ms) / 60_000);
    return total < 60 ? `${total} min` : `${Math.floor(total / 60)} h ${pad(total % 60)} min`;
}

/** 1:12, or 12:05 past ten minutes. */
export function formatMinSec(ms: number): string {
    const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
    return `${Math.floor(totalSeconds / 60)}:${pad(totalSeconds % 60)}`;
}
