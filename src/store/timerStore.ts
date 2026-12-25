import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { activeElapsedMs } from '../training/sessionCheck';
import { elapsedAt } from '../training/sessionClock';
import { persistStorage } from './storage';

export { elapsedAt };

/** While typing, the last activity is saved this often at most. */
const ACTIVITY_STEP_MS = 5_000;

/** The time a finished workout can be saved with; `accumulatedMs` is the one picked. */
export interface SessionReview {
    /** Up to the last set ticked, or the last thing touched when there is none. */
    proposedMs: number;
    /** All of it, up to when the workout was ended. */
    fullMs: number;
    /** Whether `proposedMs` is the time of a set. */
    fromSet: boolean;
}

interface TimerState {
    isRunning: boolean;
    /** Wall-clock time the current run began; survives the app being killed. */
    startedAtMs: number | null;
    accumulatedMs: number;
    /** Elapsed time when lifting began. Null until the warm-up is ended. */
    warmupMs: number | null;
    /** Wall-clock time the workout was last touched. */
    lastActivityAtMs: number | null;
    /** Elapsed time when the last set was ticked. */
    lastSetMs: number | null;
    /** The athlete said they were still training: they are asked again later than the first time. */
    stillTraining: boolean;
    /** Paused by itself, for lack of an answer. */
    autoPaused: boolean;
    /** Set once "I'm done" is answered, until the workout is saved or goes on. */
    review: SessionReview | null;

    start: () => void;
    pause: () => void;
    /** Back to zero, keeping the timer running if it was. */
    reset: () => void;
    /** Back to zero and stopped. */
    stop: () => void;
    toggle: () => void;
    /** Marks the end of the warm-up: workout time counts from here. */
    endWarmup: () => void;
    getElapsedMs: () => number;
    /** The workout was touched: it is not idle. */
    noteActivity: () => void;
    /** A set was ticked. */
    noteSet: () => void;
    /** "Still training": the clock goes on, or starts again if it had paused by itself. */
    confirmTraining: () => void;
    /** Pauses as of the last activity, so the idle time does not count. */
    autoPause: () => void;
    /** "I'm done": stops at the last set, keeping the full time at hand. */
    beginReview: () => void;
    /** Which of the two times of the review to save. */
    pickReviewTime: (ms: number) => void;
}

const fresh = {
    accumulatedMs: 0,
    warmupMs: null,
    lastSetMs: null,
    stillTraining: false,
    autoPaused: false,
    review: null,
};

export const useTimerStore = create<TimerState>()(
    persist(
        (set, get) => ({
            isRunning: false,
            startedAtMs: null,
            lastActivityAtMs: null,
            ...fresh,

            start: () => {
                const { isRunning, review, accumulatedMs } = get();
                if (isRunning) return;
                const now = Date.now();
                set({
                    isRunning: true,
                    startedAtMs: now,
                    lastActivityAtMs: now,
                    autoPaused: false,
                    // Going on after all: nothing of the session was left over.
                    accumulatedMs: review ? review.fullMs : accumulatedMs,
                    review: null,
                });
            },

            pause: () => {
                const { isRunning, startedAtMs, accumulatedMs } = get();
                if (!isRunning || startedAtMs === null) return;

                set({
                    isRunning: false,
                    startedAtMs: null,
                    accumulatedMs: accumulatedMs + (Date.now() - startedAtMs),
                });
            },

            reset: () => {
                const now = get().isRunning ? Date.now() : null;
                set({ ...fresh, startedAtMs: now, lastActivityAtMs: now });
            },

            stop: () => {
                set({ ...fresh, isRunning: false, startedAtMs: null, lastActivityAtMs: null });
            },

            toggle: () => {
                if (get().isRunning) {
                    get().pause();
                } else {
                    get().start();
                }
            },

            endWarmup: () => {
                if (get().warmupMs !== null) return;
                set({ warmupMs: get().getElapsedMs() });
                get().noteActivity();
            },

            getElapsedMs: () => elapsedAt(get(), Date.now()),

            noteActivity: () => {
                const { isRunning, lastActivityAtMs } = get();
                const now = Date.now();
                if (!isRunning || (lastActivityAtMs !== null && Math.abs(now - lastActivityAtMs) < ACTIVITY_STEP_MS)) return;
                set({ lastActivityAtMs: now });
            },

            noteSet: () => {
                const { isRunning, lastActivityAtMs, review } = get();
                // A set corrected while reviewing does not move the time proposed.
                if (review) return;
                set({ lastSetMs: get().getElapsedMs(), lastActivityAtMs: isRunning ? Date.now() : lastActivityAtMs });
            },

            confirmTraining: () => {
                get().start();
                set({ stillTraining: true, lastActivityAtMs: Date.now() });
            },

            autoPause: () => {
                if (!get().isRunning) return;
                set({
                    accumulatedMs: activeElapsedMs(get(), Date.now()),
                    isRunning: false,
                    startedAtMs: null,
                    autoPaused: true,
                });
            },

            beginReview: () => {
                const state = get();
                if (state.review) return;
                const now = Date.now();
                const fullMs = elapsedAt(state, now);
                const proposedMs = Math.min(fullMs, state.lastSetMs ?? activeElapsedMs(state, now));
                set({
                    accumulatedMs: proposedMs,
                    isRunning: false,
                    startedAtMs: null,
                    autoPaused: false,
                    review: { proposedMs, fullMs, fromSet: state.lastSetMs !== null },
                });
            },

            pickReviewTime: (ms) => {
                if (get().review) set({ accumulatedMs: ms });
            },
        }),
        {
            name: 'earnburn.timer',
            version: 1,
            storage: persistStorage,
            partialize: ({
                isRunning, startedAtMs, accumulatedMs, warmupMs, lastActivityAtMs, lastSetMs, stillTraining, autoPaused, review,
            }) => ({
                isRunning, startedAtMs, accumulatedMs, warmupMs, lastActivityAtMs, lastSetMs, stillTraining, autoPaused, review,
            }),
        }
    )
);
