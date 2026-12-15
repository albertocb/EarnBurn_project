import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DiscomfortReport, NextMorning } from '../training/discomfort';
import { HoldProtocol } from '../training/holds';
import { MyoProtocol, myoSetCount, straightSetsLeft } from '../training/myoReps';
import { RestClock } from '../training/sessionClock';
import { SkipReason } from '../training/sessionSummary';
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
    /** The exercise the session started with, when another one took its place today. */
    plannedId?: string;
    /** Set when the exercise was marked as not done. */
    skipReason?: SkipReason;
    /** Holds are counted in seconds: what one set asks for. */
    hold?: HoldProtocol;
    /**
     * Set when the exercise is done as MyoReps today: each set is an activation
     * and its mini-sets. `numSets` keeps the straight sets planned.
     */
    myo?: MyoProtocol;
    /** The week's planned reps in reserve, when the plan says. */
    targetRir?: number;
}

/** What an exercise swapped in during the session brings with it. */
export interface SwapTarget {
    id: string;
    name: string;
    description: string;
    restSeconds: number;
    /** The hold's protocol; without it the exercise counts reps. */
    hold?: HoldProtocol;
    /**
     * Sets the new exercise gets, when it counts them its own way (a hold);
     * otherwise the sets still to do move over.
     */
    setCount?: number;
}

/** One row of the logger. Text is kept as typed so half-entered numbers survive. */
export interface SetLog {
    weight: string;
    /** Reps, or on a hold the contractions held; blank there means all of them. */
    reps: string;
    /** Only on holds: the seconds of each contraction. */
    seconds?: string;
    /** On MyoReps, `completed` is the activation's tick. */
    completed: boolean;
    /** Only on MyoReps: the reps of each mini-set ticked, in order. */
    minis?: string[];
    /** Only on MyoReps: the reps typed for the next mini-set, not ticked yet. */
    nextMini?: string;
    /** Only on MyoReps: ended by hand before its total, as when technique broke. */
    stopped?: boolean;
}

/** Discomfort reported during this session. One felt in an exercise also keeps that exercise's key. */
export type DraftDiscomfort = DiscomfortReport & { exerciseKey?: string };

/** Answers to the check-in at the start of the session. */
export interface DraftCheckIn {
    /** "No" to "Any stiffness or pain this morning?". */
    noMorning?: boolean;
    /** "No" to "Pain in one exact spot, not like normal soreness?". */
    noSpot?: boolean;
    /** How reports from an earlier session were the next morning, by report id. */
    followUps: Record<string, NextMorning>;
    /** Skipped, or put away once answered. */
    dismissed?: boolean;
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

interface WorkoutDraftState {
    /** The workout in progress, if any. Persisted: it must outlive the process. */
    draft: DraftWorkout | null;
    /** Logged sets by exercise key. */
    sets: Record<string, SetLog[]>;
    /** Wall-clock start, so the rest keeps counting while the app is in the background. */
    rest: RestClock | null;
    discomfort: DraftDiscomfort[];
    checkIn: DraftCheckIn;

    /** Starts a workout, replacing any that was in progress. */
    setDraft: (draft: DraftWorkout) => void;
    updateSet: (exerciseKey: string, index: number, patch: Partial<SetLog>) => void;
    addSet: (exerciseKey: string) => void;
    /** Drops the last set of an exercise, keeping at least one. */
    removeSet: (exerciseKey: string) => void;
    /**
     * Does an exercise as MyoReps today (a protocol), or back as straight sets
     * (none). Only before any of its sets is ticked: its sets start over, a
     * MyoReps set in the place of every two straight ones.
     */
    setMyo: (exerciseKey: string, protocol: MyoProtocol | undefined) => void;
    /** Starts counting a rest up from now, with the exercise's suggested rest as the goal. */
    startRest: (goalSeconds: number) => void;
    clearRest: () => void;
    /**
     * Changes an exercise for today only. Sets already done stay with the exercise
     * they were done on, and the sets still to do move to the new one.
     */
    swapExercise: (exerciseKey: string, next: SwapTarget) => void;
    skipExercise: (exerciseKey: string, reason: SkipReason) => void;
    unskipExercise: (exerciseKey: string) => void;
    /** Adds a report, or replaces the one with the same id. */
    saveDiscomfort: (report: DraftDiscomfort) => void;
    removeDiscomfort: (id: string) => void;
    answerCheckIn: (patch: Omit<Partial<DraftCheckIn>, 'followUps'>) => void;
    /** The same answer for every report of one zone. */
    answerFollowUp: (reportIds: string[], answer: NextMorning) => void;
    clearDraft: () => void;
}

const emptyCheckIn = (): DraftCheckIn => ({ followUps: {} });

const emptySet = (): SetLog => ({ weight: '', reps: '', completed: false });

function updateExercise(state: WorkoutDraftState, exerciseKey: string, patch: Partial<DraftExercise>) {
    if (!state.draft) return state;
    return {
        draft: {
            ...state.draft,
            exercises: state.draft.exercises.map((exercise) =>
                exercise.key === exerciseKey ? { ...exercise, ...patch } : exercise
            ),
        },
    };
}

export const useWorkoutDraftStore = create<WorkoutDraftState>()(
    persist(
        (set) => ({
            draft: null,
            sets: {},
            rest: null,
            discomfort: [],
            checkIn: emptyCheckIn(),

            setDraft: (draft) => {
                const sets: Record<string, SetLog[]> = {};
                for (const exercise of draft.exercises) {
                    sets[exercise.key] = Array.from({ length: Math.max(1, exercise.numSets) }, emptySet);
                }
                set({ draft, sets, rest: null, discomfort: [], checkIn: emptyCheckIn() });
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

            setMyo: (exerciseKey, protocol) =>
                set((state) => {
                    const exercise = state.draft?.exercises.find((item) => item.key === exerciseKey);
                    if (!exercise || exercise.hold || (state.sets[exerciseKey] ?? []).some((log) => log.completed)) return state;
                    const count = protocol ? myoSetCount(exercise.numSets) : exercise.numSets;
                    return {
                        ...updateExercise(state, exerciseKey, { myo: protocol }),
                        sets: { ...state.sets, [exerciseKey]: Array.from({ length: Math.max(1, count) }, emptySet) },
                    };
                }),

            startRest: (goalSeconds) => {
                set({ rest: { startedAtMs: Date.now(), goalMs: Math.max(0, goalSeconds) * 1000 } });
            },

            clearRest: () => set({ rest: null }),

            swapExercise: (exerciseKey, next) =>
                set((state) => {
                    if (!state.draft) return state;
                    const index = state.draft.exercises.findIndex((exercise) => exercise.key === exerciseKey);
                    if (index < 0) return state;

                    const current = state.draft.exercises[index];
                    const logs = state.sets[exerciseKey] ?? [];
                    const done = logs.filter((log) => log.completed);
                    const { setCount, ...target } = next;
                    const replacement: DraftExercise = {
                        ...current,
                        ...target,
                        // A hold swapped for an exercise counted in reps stops being one.
                        hold: target.hold,
                        // The new exercise starts as straight sets: it may not suit MyoReps, and a new one eases in.
                        myo: undefined,
                        plannedId: current.plannedId ?? current.id,
                        skipReason: undefined,
                    };
                    // MyoReps sets left go back to the straight sets they stood for.
                    const toDo = current.myo
                        ? done.length === 0 ? current.numSets : straightSetsLeft(current.numSets, done.length)
                        : logs.length - done.length;
                    // Swapping back to the planned exercise is undoing the swap.
                    if (replacement.plannedId === next.id) replacement.plannedId = undefined;

                    const exercises = [...state.draft.exercises];
                    if (done.length === 0) {
                        // Numbers typed for the old exercise mean nothing for the new one.
                        exercises[index] = replacement;
                        return {
                            draft: { ...state.draft, exercises },
                            sets: {
                                ...state.sets,
                                [exerciseKey]: Array.from({ length: Math.max(1, setCount ?? toDo) }, emptySet),
                            },
                        };
                    }

                    let key = `${exerciseKey}~${next.id}`;
                    for (let n = 2; exercises.some((exercise) => exercise.key === key); n += 1) {
                        key = `${exerciseKey}~${next.id}~${n}`;
                    }
                    exercises.splice(index + 1, 0, {
                        ...replacement,
                        key,
                        plannedExerciseId: current.plannedExerciseId ?? current.key,
                    });
                    return {
                        draft: { ...state.draft, exercises },
                        sets: {
                            ...state.sets,
                            [exerciseKey]: done,
                            [key]: Array.from({ length: Math.max(1, setCount ?? toDo) }, emptySet),
                        },
                    };
                }),

            skipExercise: (exerciseKey, reason) =>
                set((state) => updateExercise(state, exerciseKey, { skipReason: reason })),

            unskipExercise: (exerciseKey) =>
                set((state) => updateExercise(state, exerciseKey, { skipReason: undefined })),

            saveDiscomfort: (report) =>
                set((state) => ({
                    discomfort: state.discomfort.some((item) => item.id === report.id)
                        ? state.discomfort.map((item) => (item.id === report.id ? report : item))
                        : [...state.discomfort, report],
                })),

            removeDiscomfort: (id) =>
                set((state) => ({ discomfort: state.discomfort.filter((item) => item.id !== id) })),

            answerCheckIn: (patch) => set((state) => ({ checkIn: { ...state.checkIn, ...patch } })),

            answerFollowUp: (reportIds, answer) =>
                set((state) => {
                    const followUps = { ...state.checkIn.followUps };
                    for (const id of reportIds) followUps[id] = answer;
                    return { checkIn: { ...state.checkIn, followUps } };
                }),

            clearDraft: () => set({ draft: null, sets: {}, rest: null, discomfort: [], checkIn: emptyCheckIn() }),
        }),
        {
            name: 'earnburn.workout',
            // Version 2: rests count up from a start time instead of down to an end time.
            // Version 3: discomfort reports and the check-in.
            version: 3,
            storage: persistStorage,
            migrate: (persisted, version) => {
                let state = persisted as WorkoutDraftState;
                if (version < 2) state = { ...state, rest: null };
                if (version < 3) state = { ...state, discomfort: [], checkIn: emptyCheckIn() };
                return state;
            },
            partialize: ({ draft, sets, rest, discomfort, checkIn }) => ({ draft, sets, rest, discomfort, checkIn }),
        }
    )
);
