import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { WARMUP_MS } from '../constants/timer';
import { persistStorage } from './storage';

interface TimerState {
    isRunning: boolean;
    /** Wall-clock time the current run began; survives the app being killed. */
    startedAtMs: number | null;
    accumulatedMs: number;
    /** Elapsed time when lifting began. Null until the warm-up is ended. */
    warmupMs: number | null;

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
    /** Length of the warm-up; the standard one until `endWarmup` says otherwise. */
    getWarmupMs: () => number;
    /** Elapsed time without the warm-up. */
    getWorkoutMs: () => number;
}

export const useTimerStore = create<TimerState>()(
    persist(
        (set, get) => ({
            isRunning: false,
            startedAtMs: null,
            accumulatedMs: 0,
            warmupMs: null,

            start: () => {
                if (get().isRunning) return;
                set({ isRunning: true, startedAtMs: Date.now() });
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
                set({
                    startedAtMs: get().isRunning ? Date.now() : null,
                    accumulatedMs: 0,
                    warmupMs: null,
                });
            },

            stop: () => {
                set({ isRunning: false, startedAtMs: null, accumulatedMs: 0, warmupMs: null });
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
            },

            getElapsedMs: () => {
                const { isRunning, startedAtMs, accumulatedMs } = get();
                if (isRunning && startedAtMs !== null) {
                    return accumulatedMs + (Date.now() - startedAtMs);
                }
                return accumulatedMs;
            },

            getWarmupMs: () => get().warmupMs ?? WARMUP_MS,

            getWorkoutMs: () => Math.max(0, get().getElapsedMs() - get().getWarmupMs()),
        }),
        {
            name: 'earnburn.timer',
            version: 1,
            storage: persistStorage,
            partialize: ({ isRunning, startedAtMs, accumulatedMs, warmupMs }) => ({
                isRunning,
                startedAtMs,
                accumulatedMs,
                warmupMs,
            }),
        }
    )
);
