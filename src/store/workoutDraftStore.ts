import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { persistStorage } from './storage';
import { ProgressionModel } from './types';

export interface DraftExercise {
    /** Unique inside the session, even if the same lift is planned twice. */
    key: string;
    /** Catalog exercise id. */
    id: string;
    name: string;
    description: string;
    prescription: string;
    numSets: number;
    targetReps: string;
    restSeconds: number;
    plannedExerciseId?: string;
}

/** One row of the logger. Text is kept as typed so half-entered numbers survive. */
export interface SetLog {
    weight: string;
    reps: string;
    completed: boolean;
}

export interface DraftWorkout {
    title: string;
    week: string;
    dayId: string;
    dayName: string;
    isDeload?: boolean;
    mesocycleId?: string;
    plannedSessionId?: string;
    progressionModel?: ProgressionModel;
    exercises: DraftExercise[];
}

export interface RestTimer {
    /** Wall-clock time the rest ends, so it keeps counting in the background. */
    endsAtMs: number;
    durationMs: number;
}

interface WorkoutDraftState {
    /** The workout in progress, if any. Persisted: it must outlive the process. */
    draft: DraftWorkout | null;
    /** Logged sets by exercise key. */
    sets: Record<string, SetLog[]>;
    rest: RestTimer | null;

    /** Starts a workout, replacing any that was in progress. */
    setDraft: (draft: DraftWorkout) => void;
    updateSet: (exerciseKey: string, index: number, patch: Partial<SetLog>) => void;
    addSet: (exerciseKey: string) => void;
    /** Drops the last set of an exercise, keeping at least one. */
    removeSet: (exerciseKey: string) => void;
    startRest: (seconds: number) => void;
    adjustRest: (deltaSeconds: number) => void;
    clearRest: () => void;
    clearDraft: () => void;
}

const emptySet = (): SetLog => ({ weight: '', reps: '', completed: false });

export const useWorkoutDraftStore = create<WorkoutDraftState>()(
    persist(
        (set) => ({
            draft: null,
            sets: {},
            rest: null,

            setDraft: (draft) => {
                const sets: Record<string, SetLog[]> = {};
                for (const exercise of draft.exercises) {
                    sets[exercise.key] = Array.from({ length: Math.max(1, exercise.numSets) }, emptySet);
                }
                set({ draft, sets, rest: null });
            },

            updateSet: (exerciseKey, index, patch) =>
                set((state) => {
                    const current = state.sets[exerciseKey];
                    if (!current || !current[index]) return state;
                    return {
                        sets: {
                            ...state.sets,
                            [exerciseKey]: current.map((item, i) => (i === index ? { ...item, ...patch } : item)),
                        },
                    };
                }),

            addSet: (exerciseKey) =>
                set((state) => ({
                    sets: {
                        ...state.sets,
                        [exerciseKey]: [...(state.sets[exerciseKey] ?? []), emptySet()],
                    },
                })),

            removeSet: (exerciseKey) =>
                set((state) => {
                    const current = state.sets[exerciseKey] ?? [];
                    if (current.length <= 1) return state;
                    return { sets: { ...state.sets, [exerciseKey]: current.slice(0, -1) } };
                }),

            startRest: (seconds) => {
                const durationMs = Math.max(0, seconds) * 1000;
                set({ rest: { endsAtMs: Date.now() + durationMs, durationMs } });
            },

            adjustRest: (deltaSeconds) =>
                set((state) => {
                    if (!state.rest) return state;
                    const deltaMs = deltaSeconds * 1000;
                    return {
                        rest: {
                            // Extending a rest that already ran out restarts it from now.
                            endsAtMs: Math.max(state.rest.endsAtMs, Date.now()) + deltaMs,
                            durationMs: Math.max(0, state.rest.durationMs + deltaMs),
                        },
                    };
                }),

            clearRest: () => set({ rest: null }),

            clearDraft: () => set({ draft: null, sets: {}, rest: null }),
        }),
        {
            name: 'earnburn.workout',
            version: 1,
            storage: persistStorage,
            partialize: ({ draft, sets, rest }) => ({ draft, sets, rest }),
        }
    )
);
