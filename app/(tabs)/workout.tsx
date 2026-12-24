import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
    Keyboard,
    LayoutChangeEvent,
    NativeScrollEvent,
    NativeSyntheticEvent,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { DiscomfortCheckIn } from '../../src/components/DiscomfortCheckIn';
import { PhysioCard } from '../../src/components/PhysioCard';
import { ExerciseOptionsSheet, MyoOption } from '../../src/components/ExerciseOptionsSheet';
import { HoldRun, HoldTimer } from '../../src/components/HoldTimer';
import { MyoMiniSets } from '../../src/components/MyoMiniSets';
import { RestTimer } from '../../src/components/RestTimer';
import { SessionReviewCard } from '../../src/components/SessionReviewCard';
import { SessionRing } from '../../src/components/SessionRing';
import { Exercise, exercises as allExercises } from '../../src/data/exercises';
import { useRestAlert } from '../../src/hooks/useRestAlert';
import { SkippedExerciseData, workoutRepository } from '../../src/repositories/workoutRepository';
import { PlanningService } from '../../src/services/planningService';
import { showDialog } from '../../src/store/dialogStore';
import { showNotice } from '../../src/store/noticeStore';
import { useTimerStore } from '../../src/store/timerStore';
import { useUserStore } from '../../src/store/userStore';
import { DraftExercise, SetLog, useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { localizeDayName, localizeExerciseName, localizePrescription, localizeTerm } from '../../src/i18n/content';
import { describeAdvice, describeZone } from '../../src/i18n/discomfort';
import { useT } from '../../src/i18n/useT';
import { borderRadius, colors, spacing, typography } from '../../src/theme/theme';
import { formatBodyweightLoad, getLoadKind, isBodyweightExercise } from '../../src/training/bodyweight';
import { getCheckIn, SavedDiscomfortReport } from '../../src/training/discomfort';
import {
    DISCOMFORT_HISTORY_SESSIONS,
    DISCOMFORT_LOOKBACK_DAYS,
    DiscomfortAdvice,
    DiscomfortContext,
    getDiscomfortAdvice,
    getPhysioAdvice,
} from '../../src/training/discomfortRules';
import {
    compareHolds,
    describeHoldComparison,
    describeHoldEffort,
    describeHoldPrescription,
    formatHoldSet,
    formatHoldTarget,
    getHoldHint,
    getNewHoldHint,
    holdSets,
    suggestHoldSeconds,
} from '../../src/training/holds';
import { LastPerformance, PerformedSet } from '../../src/training/lastPerformance';
import {
    getLoadRamp,
    getLoadRampHint,
    getRampSet,
    getVariantDates,
    LoadRamp,
    LoggedExercise,
    RAMP_HISTORY_SESSIONS,
    scaleSet,
    VARIANT_LOOKBACK_DAYS,
} from '../../src/training/loadRamp';
import {
    describeMyoGuide,
    describeMyoPrescription,
    describeMyoStage,
    formatMyoSet,
    formatMyoTargets,
    getAfterMyoHint,
    getMyoActivationReps,
    getMyoBlock,
    getMyoHint,
    getMyoStage,
    getMyoTarget,
    isMyoRepsExercise,
    MYO_PROTOCOL,
    myoSetCount,
    SetKind,
    wasMyoReps,
} from '../../src/training/myoReps';
import { getProgressionHint, getTargetReps } from '../../src/training/progression';
import { getRestSeconds } from '../../src/training/rest';
import { SkipReason, summarizeSession } from '../../src/training/sessionSummary';
import {
    findUnlikelySet,
    isValidHoldSeconds,
    isValidLoggedSet,
    MAX_HOLD_SECONDS,
    MAX_REPS,
    MAX_WEIGHT_KG,
    UnlikelySet,
} from '../../src/training/setValidation';
import { createId } from '../../src/utils/id';
import { parseDecimal, parseWholeNumber } from '../../src/utils/number';
import { displayToKg, formatWeight, kgToDisplay, weightUnit } from '../../src/utils/units';

/** A set as it will be stored: weight in kilograms, whole reps (contractions on a hold). */
interface ParsedSet {
    weightKg: number;
    reps: number;
    /** Only on holds: whole seconds of each contraction. */
    holdSeconds?: number;
}

const catalog = new Map(allExercises.map((exercise) => [exercise.id, exercise]));
const catalogByName = new Map(allExercises.map((exercise) => [exercise.name, exercise]));

/** What an exercise can be swapped for today: alternatives to the planned one, and the planned one itself. */
function swapOptions(exercise: DraftExercise): Exercise[] {
    const planned = catalog.get(exercise.plannedId ?? exercise.id);
    if (!planned) return [];
    const options = [planned, ...PlanningService.findAlternatives(allExercises, planned)];
    return options.filter((option) => option.id !== exercise.id);
}

/** Past this share of the ring scrolled away, the rest shows in the bar at the bottom instead. */
const RING_HIDDEN_SHARE = 0.6;

export default function WorkoutScreen() {
    const router = useRouter();
    const draft = useWorkoutDraftStore((state) => state.draft);
    const sets = useWorkoutDraftStore((state) => state.sets);
    const updateSet = useWorkoutDraftStore((state) => state.updateSet);
    const addSet = useWorkoutDraftStore((state) => state.addSet);
    const removeSet = useWorkoutDraftStore((state) => state.removeSet);
    const setMyo = useWorkoutDraftStore((state) => state.setMyo);
    const startRest = useWorkoutDraftStore((state) => state.startRest);
    const clearDraft = useWorkoutDraftStore((state) => state.clearDraft);
    const rest = useWorkoutDraftStore((state) => state.rest);
    const clearRest = useWorkoutDraftStore((state) => state.clearRest);
    const swapExercise = useWorkoutDraftStore((state) => state.swapExercise);
    const skipExercise = useWorkoutDraftStore((state) => state.skipExercise);
    const unskipExercise = useWorkoutDraftStore((state) => state.unskipExercise);
    const discomfort = useWorkoutDraftStore((state) => state.discomfort);
    const checkIn = useWorkoutDraftStore((state) => state.checkIn);
    const answerCheckIn = useWorkoutDraftStore((state) => state.answerCheckIn);
    const answerFollowUp = useWorkoutDraftStore((state) => state.answerFollowUp);
    const warmupEnded = useTimerStore((state) => state.warmupMs !== null);
    const reviewing = useTimerStore((state) => state.review !== null);
    const units = useUserStore((state) => state.profile.units);
    const { t, tp, language } = useT();
    const { width } = useWindowDimensions();

    /**
     * The last sessions of each exercise of the draft, newest first; every
     * exercise logged lately, to spot variants; and which exercises they were
     * loaded for.
     */
    const [recent, setRecent] = useState<{
        names: string;
        byName: Record<string, LastPerformance[]>;
        log: LoggedExercise[];
        /** Best estimated 1RM ever logged, by exercise name. */
        best: Record<string, number>;
    } | null>(null);
    /** `exerciseKey:index` of the row that was ticked without valid numbers. */
    const [invalidSet, setInvalidSet] = useState<string | null>(null);
    /** Why that row was refused: numbers missing, or past what a set can hold. */
    const [invalidReason, setInvalidReason] = useState<'missing' | 'tooMuch' | 'tooLong'>('missing');
    const [saving, setSaving] = useState(false);
    /** Key of the exercise whose options sheet is open. */
    const [optionsKey, setOptionsKey] = useState<string | null>(null);
    const [ringVisible, setRingVisible] = useState(true);
    /** The timed set being held, if any. */
    const [holdRun, setHoldRun] = useState<(HoldRun & { exerciseKey: string; index: number }) | null>(null);
    /** Discomfort reported lately, for the check-in and the rules; null until loaded. */
    const [recentDiscomfort, setRecentDiscomfort] = useState<SavedDiscomfortReport[] | null>(null);
    const ringBounds = useRef({ y: 0, height: 0 });
    const scrollRef = useRef<ScrollView>(null);

    const unit = weightUnit(units);
    const ringSize = Math.min(width - 2 * spacing.l, 300);

    useRestAlert(rest);

    // The tab stays mounted, so a new workout would open where the last one was left.
    const workoutId = draft ? `${draft.mesocycleId}|${draft.week}|${draft.dayId}` : null;
    useEffect(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
        setRingVisible(true);
    }, [workoutId]);

    // "I'm done" was answered: the card to save it is at the top.
    useEffect(() => {
        if (reviewing) scrollRef.current?.scrollTo({ y: 0, animated: false });
    }, [reviewing]);

    // Discomfort reported lately: whether the session starts with a few questions, and what it changes today.
    useEffect(() => {
        if (workoutId === null) {
            setRecentDiscomfort(null);
            return;
        }

        let cancelled = false;
        const since = new Date(Date.now() - DISCOMFORT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
        workoutRepository.getDiscomfortSince(since)
            .then((reports) => {
                if (!cancelled) setRecentDiscomfort(reports);
            })
            .catch((e) => console.error('Failed to load recent discomfort', e));

        return () => {
            cancelled = true;
        };
    }, [workoutId]);

    // What was lifted in the last sessions: the latest for the "Previous" column and
    // one-tap repeats, the ones before it to tell a return from a break or a new exercise.
    const exerciseNames = draft ? draft.exercises.map((exercise) => exercise.name).join('\n') : null;
    useEffect(() => {
        if (exerciseNames === null) {
            setRecent(null);
            return;
        }

        let cancelled = false;
        const lookbackDays = Math.max(VARIANT_LOOKBACK_DAYS, DISCOMFORT_LOOKBACK_DAYS);
        const since = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString();
        Promise.all([
            workoutRepository.getRecentPerformance(
                exerciseNames.split('\n'),
                Math.max(RAMP_HISTORY_SESSIONS, DISCOMFORT_HISTORY_SESSIONS)
            ),
            workoutRepository.getLoggedExercisesSince(since),
            workoutRepository.getBestEstimatedMaxes(exerciseNames.split('\n')),
        ])
            .then(([byName, log, best]) => {
                if (!cancelled) setRecent({ names: exerciseNames, byName, log, best });
            })
            .catch((e) => console.error('Failed to load previous performance', e));

        return () => {
            cancelled = true;
        };
    }, [exerciseNames]);

    const handleRingLayout = (event: LayoutChangeEvent) => {
        const { y, height } = event.nativeEvent.layout;
        ringBounds.current = { y, height };
    };

    const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { y, height } = ringBounds.current;
        const visible = event.nativeEvent.contentOffset.y < y + height * RING_HIDDEN_SHARE;
        setRingVisible((current) => (current === visible ? current : visible));
    };

    const lastOf = (exercise: DraftExercise): LastPerformance | undefined => recent?.byName[exercise.name]?.[0];

    /**
     * Whether today's session of the exercise is on the way back from a break or
     * among its first ones. Unknown until its history has loaded, and not on a
     * deload, which is lighter anyway.
     */
    const rampOf = (exercise: DraftExercise): LoadRamp | null => {
        if (!draft || draft.isDeload || recent?.names !== exerciseNames) return null;
        const self = catalog.get(exercise.id);
        const variantDates = self ? getVariantDates(self, recent.log, catalogByName) : [];
        return getLoadRamp(recent.byName[exercise.name] ?? [], new Date(), variantDates);
    };

    /**
     * What reported discomfort means today: saved reports with this session's
     * answers about the next morning, and what was reported before training.
     * Reports made during this session count from the next one.
     */
    const todayKey = new Date().toISOString();
    const discomfortContext: DiscomfortContext | null = recentDiscomfort && recent?.names === exerciseNames
        ? {
            reports: [
                ...recentDiscomfort.map((report) => {
                    const nextMorning = checkIn.followUps[report.id];
                    return nextMorning ? { ...report, nextMorning } : report;
                }),
                ...discomfort.filter((report) => report.kind !== 'exercise').map((report) => ({ ...report, date: todayKey })),
            ],
            log: recent.log,
            catalogByName,
            todayKey,
        }
        : null;

    const adviceOf = (exercise: DraftExercise): DiscomfortAdvice | null => {
        const self = catalog.get(exercise.id);
        if (!discomfortContext || !self) return null;
        return getDiscomfortAdvice(self, recent?.byName[exercise.name] ?? [], discomfortContext);
    };

    /**
     * The numbers offered for a set. With discomfort: 20 % less, or the way back
     * after it, or last session's with no increase. Otherwise reduced on the way
     * back from a break, none when an exercise starts over (its old numbers no
     * longer apply), or last session's with the reps progression asks for.
     */
    const suggestedSet = (
        exercise: DraftExercise,
        index: number,
        ramp = rampOf(exercise),
        advice = adviceOf(exercise)
    ): PerformedSet | undefined => {
        const base = suggestedLoad(exercise, index, ramp, advice);
        // A hold always asks for all its contractions, and for its own seconds.
        return exercise.hold && base
            ? { ...base, reps: exercise.hold.contractions, seconds: suggestHoldSeconds(exercise.hold, base.seconds) }
            : base;
    };

    const suggestedLoad = (
        exercise: DraftExercise,
        index: number,
        ramp: LoadRamp | null,
        advice: DiscomfortAdvice | null
    ): PerformedSet | undefined => {
        const load = getLoadKind(exercise.id);
        const last = lastOf(exercise);
        if (advice?.kind === 'reduce') return last ? scaleSet(last, index, advice.fraction, load, units) ?? undefined : undefined;
        if (advice?.kind === 'return') return scaleSet(advice.reference, index, advice.fraction, load, units) ?? undefined;
        // Paused: never more than last time, but the first session back from a break is still lighter.
        if (advice && !(ramp?.kind === 'return' && ramp.step === 0)) return last?.sets[index];
        if (ramp?.kind === 'return') return getRampSet(ramp, index, load, units) ?? undefined;
        if (ramp && ramp.step === 0) return undefined;
        const previous = last?.sets[index];
        if (exercise.myo) {
            // A weight picked for straight sets says nothing about an activation of 15–20 close to failure.
            const reps = getMyoActivationReps(exercise.myo, previous);
            return previous && reps !== null ? { weight: previous.weight, reps } : undefined;
        }
        // An activation close to failure says nothing about straight sets in the planned range.
        if (previous?.minis) return undefined;
        // A new exercise or variant still easing in keeps last time's numbers.
        if (!previous || exercise.hold || ramp) return previous;
        // What progression asks for today: more reps where the load stays.
        const reps = getTargetReps(
            draft?.progressionModel ?? 'Double Progression',
            exercise.targetReps,
            last?.sets ?? [],
            index,
            draft?.isDeload,
            load
        );
        return reps === null ? previous : { ...previous, reps };
    };

    /**
     * Reads a row, falling back to the suggested numbers for anything left blank.
     * A bodyweight row with no extra load stays blank, so it keeps showing "BW".
     */
    const resolveSet = (exercise: DraftExercise, index: number, log: SetLog) => {
        const suggested = suggestedSet(exercise, index);
        const bodyweight = isBodyweightExercise(exercise.id);
        const suggestedWeight = suggested && !(bodyweight && suggested.weight === 0) ? formatWeight(suggested.weight, units) : null;
        const weightText = log.weight.trim() !== '' ? log.weight : suggestedWeight ?? (bodyweight ? '' : '0');
        if (exercise.hold) {
            // On a hold the row takes seconds; the contractions are the protocol's unless the timer stopped early.
            const repsText = log.reps.trim() !== '' ? log.reps : String(exercise.hold.contractions);
            const secondsText = log.seconds?.trim() ? log.seconds : String(suggested?.seconds ?? exercise.hold.seconds);
            return { weightText, repsText, secondsText };
        }
        const repsText = log.reps.trim() !== '' ? log.reps : suggested ? String(suggested.reps) : '';
        return { weightText, repsText, secondsText: undefined };
    };

    /**
     * For bodyweight exercises the weight is extra load, and blank means none.
     * `secondsText` is given for holds only.
     */
    const parseSet = (weightText: string, repsText: string, bodyweight = false, secondsText?: string): ParsedSet | null => {
        const weight = bodyweight && weightText.trim() === '' ? 0 : parseDecimal(weightText);
        const reps = parseWholeNumber(repsText);
        if (weight === null || reps === null) return null;

        const weightKg = displayToKg(weight, units);
        if (!isValidLoggedSet(weightKg, reps)) return null;
        if (secondsText === undefined) return { weightKg, reps };
        const holdSeconds = parseWholeNumber(secondsText);
        return holdSeconds !== null && isValidHoldSeconds(holdSeconds) ? { weightKg, reps, holdSeconds } : null;
    };

    /** Why numbers that read fine were refused: past what any set or hold can hold. */
    const refusedFor = (weightText: string, repsText: string, secondsText?: string): 'missing' | 'tooMuch' | 'tooLong' => {
        const weight = parseDecimal(weightText);
        const reps = parseWholeNumber(repsText);
        const seconds = secondsText === undefined ? null : parseWholeNumber(secondsText);
        if (seconds !== null && seconds > MAX_HOLD_SECONDS) return 'tooLong';
        if ((weight !== null && displayToKg(weight, units) > MAX_WEIGHT_KG) || (reps !== null && reps > MAX_REPS)) return 'tooMuch';
        return 'missing';
    };

    /**
     * Whether a set looks like a typo next to the exercise's own numbers: the
     * sets done earlier today and last session, and its best estimated 1RM.
     */
    const unlikelyOf = (exercise: DraftExercise, index: number, set: ParsedSet): UnlikelySet | null => {
        const today = (sets[exercise.key] ?? []).flatMap((log, i) => {
            const parsed = i !== index && log.completed ? parseLog(exercise, log) : null;
            return parsed ? [{ weightKg: parsed.weightKg, reps: parsed.reps }] : [];
        });
        const lastTime = (lastOf(exercise)?.sets ?? []).map((done) => ({ weightKg: done.weight, reps: done.reps }));
        const weighted = getLoadKind(exercise.id) === 'weight' && !exercise.hold;
        return findUnlikelySet(set, {
            earlier: [...today, ...lastTime],
            targetReps: exercise.myo ? `${exercise.myo.activation.min}-${exercise.myo.activation.max}` : exercise.targetReps,
            bestEstimateKg: weighted ? recent?.best[exercise.name] : undefined,
            isHold: exercise.hold !== undefined,
        });
    };

    const describeUnlikely = (unlikely: UnlikelySet): string => {
        const load = (kg: number) => `${formatWeight(kg, units)} ${weightUnit(units)}`;
        if (unlikely.kind === 'weight') {
            const ratio = unlikely.weightKg / unlikely.referenceKg;
            const params = {
                weight: load(unlikely.weightKg),
                reference: load(unlikely.referenceKg),
                times: Math.round(ratio),
                percent: Math.round((ratio - 1) * 100),
            };
            return t(ratio >= 2 ? 'workout.unlikely.weightTimes' : 'workout.unlikely.weightMore', params);
        }
        if (unlikely.kind === 'reps') {
            return t('workout.unlikely.reps', { reps: unlikely.reps, reference: unlikely.referenceReps });
        }
        return t('workout.unlikely.record', {
            estimate: load(unlikely.estimateKg),
            best: load(unlikely.bestKg),
            percent: Math.round((unlikely.estimateKg / unlikely.bestKg - 1) * 100),
        });
    };

    /** A row as it would be saved, or null while its numbers are not valid. */
    const parseLog = (exercise: DraftExercise, log: SetLog): ParsedSet | null =>
        parseSet(log.weight, log.reps, isBodyweightExercise(exercise.id), exercise.hold ? log.seconds ?? '' : undefined);

    const editSet = (exercise: DraftExercise, index: number, patch: Partial<SetLog>) => {
        updateSet(exercise.key, index, patch);
        if (invalidSet === `${exercise.key}:${index}`) setInvalidSet(null);
    };

    const toggleSet = (exercise: DraftExercise, index: number) => {
        const log = sets[exercise.key]?.[index];
        if (!log) return;

        // Ticking a set ends typing: closes the keyboard and drops the cursor from the row.
        Keyboard.dismiss();

        if (log.completed) {
            updateSet(exercise.key, index, { completed: false });
            return;
        }

        const { weightText, repsText, secondsText } = resolveSet(exercise, index, log);
        const parsed = parseSet(weightText, repsText, isBodyweightExercise(exercise.id), secondsText);
        if (!parsed) {
            setInvalidReason(refusedFor(weightText, repsText, secondsText));
            setInvalidSet(`${exercise.key}:${index}`);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => { });
            return;
        }

        const markDone = () => {
            setInvalidSet(null);
            updateSet(exercise.key, index, {
                weight: weightText,
                reps: repsText,
                ...(secondsText !== undefined && { seconds: secondsText }),
                completed: true,
            });
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
            if (exercise.myo) {
                // A few breaths before the first mini-set, unless the activation already did it all.
                const stage = getMyoStage(exercise.myo, myoTargetOf(exercise, index), parsed.reps, myoMinisOf(log), log.stopped);
                startRest(stage.kind === 'done' ? exercise.restSeconds : exercise.myo.pauseSeconds);
            } else {
                startRest(exercise.restSeconds);
            }
        };

        // A likely typo is asked about, never refused: a big jump can be real.
        const unlikely = unlikelyOf(exercise, index, parsed);
        if (unlikely) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => { });
            showDialog(t('workout.unlikely.title'), describeUnlikely(unlikely), [
                { text: t('workout.unlikely.fix'), style: 'cancel', primary: true },
                { text: t('workout.unlikely.confirm'), onPress: markDone },
            ], { tone: 'warning' });
            return;
        }
        markDone();
    };

    /** The total a MyoReps set aims at today, from the same set last session. */
    const myoTargetOf = (exercise: DraftExercise, index: number): number =>
        exercise.myo ? getMyoTarget(exercise.myo, lastOf(exercise)?.sets ?? [], index) : 0;

    /** The mini-sets ticked in a set; each was checked when it was ticked. */
    const myoMinisOf = (log: SetLog): number[] => (log.minis ?? []).map((reps) => parseWholeNumber(reps) ?? 0);

    const miniKey = (exercise: DraftExercise, index: number) => `${exercise.key}:${index}:mini`;

    /** Ticks the next mini-set of a MyoReps set: a short pause follows, or the full rest once the set ends. */
    const tickMini = (exercise: DraftExercise, index: number) => {
        const log = sets[exercise.key]?.[index];
        if (!exercise.myo || !log) return;
        Keyboard.dismiss();

        const reps = parseWholeNumber(log.nextMini ?? '');
        if (reps === null || reps < 1 || reps > MAX_REPS) {
            setInvalidSet(miniKey(exercise, index));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => { });
            return;
        }

        const minis = [...(log.minis ?? []), String(reps)];
        updateSet(exercise.key, index, { minis, nextMini: '' });
        if (invalidSet === miniKey(exercise, index)) setInvalidSet(null);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
        const activation = parseWholeNumber(log.reps);
        const stage = getMyoStage(exercise.myo, myoTargetOf(exercise, index), activation, minis.map(Number), log.stopped);
        startRest(stage.kind === 'done' ? exercise.restSeconds : exercise.myo.pauseSeconds);
    };

    /** Takes the last mini-set back to be typed again; a set ended by hand opens again. */
    const undoMini = (exercise: DraftExercise, index: number) => {
        const log = sets[exercise.key]?.[index];
        const minis = log?.minis ?? [];
        if (minis.length === 0) return;
        updateSet(exercise.key, index, { minis: minis.slice(0, -1), nextMini: minis[minis.length - 1], stopped: false });
    };

    /** Ends a MyoReps set before its total, as when technique breaks: the full rest starts. */
    const endMyoSet = (exercise: DraftExercise, index: number) => {
        updateSet(exercise.key, index, { stopped: true, nextMini: '' });
        if (invalidSet === miniKey(exercise, index)) setInvalidSet(null);
        startRest(exercise.restSeconds);
    };

    /** Starts the countdown of a hold's set. */
    const startHold = (exercise: DraftExercise, index: number) => {
        if (!exercise.hold) return;
        Keyboard.dismiss();
        clearRest();
        setHoldRun({
            exerciseKey: exercise.key,
            index,
            exerciseName: localizeExerciseName(exercise.name, language),
            set: index + 1,
            totalSets: (sets[exercise.key] ?? []).length,
            protocol: exercise.hold,
            startedAtMs: Date.now(),
        });
    };

    /** A held set ends: it is filled in with what was held and ticked, and the rest starts. */
    const finishHold = (result: { seconds: number; contractions: number }) => {
        const run = holdRun;
        setHoldRun(null);
        const exercise = draft?.exercises.find((item) => item.key === run?.exerciseKey);
        const log = run ? sets[run.exerciseKey]?.[run.index] : undefined;
        if (!run || !exercise || !log) return;

        const { weightText } = resolveSet(exercise, run.index, log);
        const patch = { weight: weightText, reps: String(result.contractions), seconds: String(result.seconds) };
        if (!parseSet(weightText, patch.reps, isBodyweightExercise(exercise.id), patch.seconds)) {
            // The weight typed is not a number: keep the seconds, and let it be fixed before ticking.
            updateSet(exercise.key, run.index, { seconds: patch.seconds });
            setInvalidSet(`${exercise.key}:${run.index}`);
            return;
        }
        setInvalidSet(null);
        updateSet(exercise.key, run.index, { ...patch, completed: true });
        startRest(exercise.restSeconds);
    };

    /** Ends the session on screen, whether it was saved or thrown away. */
    const closeWorkout = () => {
        useTimerStore.getState().stop();
        clearDraft();
    };

    const confirmDiscard = () => {
        showDialog(t('workout.discard.title'), t('workout.discard.message'), [
            { text: t('common.keepGoing'), style: 'cancel' },
            { text: t('workout.discard.confirm'), style: 'destructive', onPress: closeWorkout },
        ]);
    };

    /**
     * Saves the workout. Exercises with nothing logged and no reason given are
     * asked about first; `untouched` is the answer: left as they are, or not
     * done for lack of time.
     */
    const finishWorkout = async (untouched: 'ask' | 'leave' | 'time' = 'ask') => {
        if (!draft || saving) return;

        const loggedSets: { exerciseIndex: number; exercise: DraftExercise; setIndex: number; set: ParsedSet; kind?: SetKind }[] = [];
        for (const [exerciseIndex, exercise] of draft.exercises.entries()) {
            for (const [setIndex, log] of (sets[exercise.key] ?? []).entries()) {
                if (!log.completed) continue;

                const parsed = parseLog(exercise, log);
                if (!parsed) {
                    setInvalidReason(refusedFor(log.weight, log.reps, exercise.hold ? log.seconds ?? '' : undefined));
                    setInvalidSet(`${exercise.key}:${setIndex}`);
                    showDialog(
                        t('workout.check.title'),
                        t('workout.check.message', { set: setIndex + 1, exercise: localizeExerciseName(exercise.name, language) }),
                        undefined,
                        { tone: 'warning' }
                    );
                    return;
                }
                if (!exercise.myo) {
                    loggedSets.push({ exerciseIndex, exercise, setIndex, set: parsed });
                    continue;
                }
                // A MyoReps set is stored part by part: the activation, then each mini-set with its weight.
                loggedSets.push({ exerciseIndex, exercise, setIndex, set: parsed, kind: 'myo-activation' });
                for (const reps of myoMinisOf(log)) {
                    if (reps >= 1) loggedSets.push({ exerciseIndex, exercise, setIndex, set: { weightKg: parsed.weightKg, reps }, kind: 'myo-mini' });
                }
            }
        }

        if (loggedSets.length === 0) {
            showDialog(t('workout.nothing.title'), t('workout.nothing.message'), [
                { text: t('common.keepGoing'), style: 'cancel' },
                { text: t('workout.nothing.discard'), style: 'destructive', onPress: closeWorkout },
            ], { tone: 'warning' });
            return;
        }

        const loggedKeys = new Set(loggedSets.map((item) => item.exercise.key));
        const before = summarizeSession(draft.exercises, loggedKeys);

        // Running out of time is the usual reason, so it is one tap away.
        if (untouched === 'ask' && before.untouchedKeys.length > 0) {
            const count = summarizeSession(
                draft.exercises.filter((exercise) => before.untouchedKeys.includes(exercise.key)),
                loggedKeys
            ).totalExercises;
            showDialog(
                tp('workout.untouched.title', count),
                t('workout.untouched.message'),
                [
                    { text: t('common.keepGoing'), style: 'cancel' },
                    { text: t('workout.untouched.noReason'), onPress: () => finishWorkout('leave') },
                    { text: t('skip.reason.time'), primary: true, onPress: () => finishWorkout('time') },
                ]
            );
            return;
        }

        const exercises = untouched === 'time'
            ? draft.exercises.map((exercise) =>
                before.untouchedKeys.includes(exercise.key) ? { ...exercise, skipReason: 'time' as const } : exercise
            )
            : draft.exercises;
        const summary = summarizeSession(exercises, loggedKeys);

        const now = new Date().toISOString();
        // The warm-up is part of the session.
        const durationMs = useTimerStore.getState().getElapsedMs();
        const warmup = useTimerStore.getState().warmupMs;
        const warmupMs = warmup === null ? undefined : Math.min(warmup, durationMs);
        const sessionId = createId('session');
        const skipped: SkippedExerciseData[] = exercises
            .filter((exercise) => exercise.skipReason !== undefined)
            .map((exercise, index) => ({
                id: `${sessionId}-skip-${index}`,
                exerciseName: exercise.name,
                reason: exercise.skipReason as SkipReason,
            }));

        // Rows count from 0 within each exercise, so the parts of a MyoReps set keep their order.
        const nextOrder = new Map<number, number>();
        const orderOf = (exerciseIndex: number) => {
            const order = nextOrder.get(exerciseIndex) ?? 0;
            nextOrder.set(exerciseIndex, order + 1);
            return order;
        };

        setSaving(true);
        try {
            await workoutRepository.saveWorkout({
                discomfort: discomfort.map(({ exerciseKey: _key, ...report }) => report),
                followUps: Object.entries(checkIn.followUps).map(([reportId, nextMorning]) => ({ reportId, nextMorning })),
                session: {
                    id: sessionId,
                    date: now,
                    durationMs,
                    warmupMs,
                    durationSeconds: Math.floor(durationMs / 1000),
                    plannedSessionId: draft.plannedSessionId,
                },
                sets: loggedSets.map(({ exerciseIndex, exercise, set, kind }) => {
                    const setOrder = orderOf(exerciseIndex);
                    return {
                        id: `${sessionId}-${exerciseIndex}-${setOrder}`,
                        exerciseName: exercise.name,
                        setOrder,
                        weight: set.weightKg,
                        reps: set.reps,
                        holdSeconds: set.holdSeconds,
                        setKind: kind,
                        isWarmup: false,
                    };
                }),
                skipped,
                dayStatus: draft.mesocycleId
                    ? {
                        mesocycleId: draft.mesocycleId,
                        week: draft.week,
                        dayId: draft.dayId,
                        status: summary.isCompleted ? 'completed' : 'partial',
                        totalExercises: summary.totalExercises,
                        completedExercises: summary.completedExercises,
                        skippedExercises: summary.skippedExercises,
                        completedAt: now,
                    }
                    : undefined,
            });
        } catch (e) {
            console.error('Failed to save workout', e);
            showDialog(t('workout.saveFailed.title'), t('workout.saveFailed.message'), undefined, { tone: 'warning' });
            setSaving(false);
            return;
        }

        closeWorkout();
        setSaving(false);
        router.navigate('/');
        showNotice(
            t('workout.saved.title'),
            !summary.isCompleted
                ? t('workout.saved.partial', { done: summary.completedExercises, total: summary.totalExercises })
                : summary.skippedExercises > 0
                    ? tp('workout.saved.completedSkipped', summary.skippedExercises)
                    : t('workout.saved.completed')
        );
    };

    /** Opens the figure to report discomfort: in an exercise, or for the check-in. */
    const openDiscomfort = (params: { kind: 'exercise' | 'morning' | 'spot'; exerciseKey?: string } | { id: string }) =>
        router.push({ pathname: '/workout/discomfort', params });

    const checkInState = recentDiscomfort ? getCheckIn(recentDiscomfort, new Date()) : null;
    const physio = discomfortContext ? getPhysioAdvice(discomfortContext, new Date()) : [];

    const optionsExercise = draft?.exercises.find((exercise) => exercise.key === optionsKey) ?? null;
    const optionsHasDoneSets = optionsExercise ? (sets[optionsExercise.key] ?? []).some((log) => log.completed) : false;

    const handleSwap = (alt: Exercise) => {
        if (!optionsExercise) return;
        swapExercise(optionsExercise.key, {
            id: alt.id,
            name: alt.name,
            description: alt.description,
            restSeconds: alt.hold ? alt.hold.restSeconds : getRestSeconds(alt.pattern, optionsExercise.targetReps),
            hold: alt.hold,
            setCount: alt.hold ? holdSets(alt.hold, draft?.isDeload) : undefined,
        });
        if (invalidSet?.startsWith(`${optionsExercise.key}:`)) setInvalidSet(null);
        setOptionsKey(null);
    };

    // Offered once history and discomfort are loaded: a ramp or a pause rules it out.
    const optionsCatalog = optionsExercise ? catalog.get(optionsExercise.id) : undefined;
    const optionsMyo: MyoOption | null = optionsExercise && optionsCatalog && isMyoRepsExercise(optionsCatalog) && discomfortContext
        ? {
            active: optionsExercise.myo !== undefined,
            blocked: optionsExercise.myo
                ? optionsHasDoneSets ? 'started' : null
                : getMyoBlock({
                    started: optionsHasDoneSets,
                    isDeload: draft?.isDeload,
                    ramp: rampOf(optionsExercise) !== null,
                    discomfort: adviceOf(optionsExercise) !== null,
                    rir: optionsExercise.targetRir,
                }),
            total: formatMyoTargets(
                MYO_PROTOCOL,
                optionsExercise.myo
                    ? (sets[optionsExercise.key] ?? []).map((_, index) => myoTargetOf(optionsExercise, index))
                    // The sets it will have once turned on.
                    : Array.from({ length: myoSetCount(optionsExercise.numSets) }, (_, index) =>
                        getMyoTarget(MYO_PROTOCOL, lastOf(optionsExercise)?.sets ?? [], index)),
            ),
            rir: optionsExercise.targetRir,
        }
        : null;

    const handleToggleMyo = () => {
        if (!optionsExercise) return;
        setMyo(optionsExercise.key, optionsExercise.myo ? undefined : MYO_PROTOCOL);
        if (invalidSet?.startsWith(`${optionsExercise.key}:`)) setInvalidSet(null);
        setOptionsKey(null);
    };

    const handleSkip = (reason: SkipReason) => {
        if (!optionsExercise) return;
        skipExercise(optionsExercise.key, reason);
        if (invalidSet?.startsWith(`${optionsExercise.key}:`)) setInvalidSet(null);
        setOptionsKey(null);
    };

    if (!draft) {
        return (
            <AppScreen contentContainerStyle={styles.scroll}>
                <Text style={styles.title}>{t('workout.none.title')}</Text>
                <Text style={styles.subtitle}>{t('workout.none.subtitle')}</Text>
                <Button title={t('workout.none.goToPlan')} onPress={() => router.navigate('/')} style={{ marginTop: spacing.l }} />
            </AppScreen>
        );
    }

    // Sets left of an exercise marked as not done are no longer to do.
    const allSets = draft.exercises.flatMap((exercise) =>
        (sets[exercise.key] ?? []).filter((log) => !exercise.skipReason || log.completed)
    );
    const doneCount = allSets.filter((log) => log.completed).length;

    return (
        <AppScreen
            contentContainerStyle={styles.scroll}
            footer={<RestTimer hidden={ringVisible} />}
            scrollRef={scrollRef}
            onScroll={handleScroll}
            showTimer={false}
            avoidKeyboard
        >
            <View style={styles.ring} onLayout={handleRingLayout}>
                <SessionRing size={ringSize} />
            </View>

            <View style={styles.header}>
                <View style={styles.headerText}>
                    <Text style={styles.title}>{localizeDayName(draft.dayName, language)}</Text>
                    <Text style={styles.subtitle}>
                        {t('workout.subtitle', { week: draft.week, focus: localizeTerm(draft.title, language) })
                            + (draft.isDeload ? t('workout.deloadTag') : '')}
                    </Text>
                    <Text style={styles.progress}>{t('workout.setsDone', { done: doneCount, total: allSets.length })}</Text>
                </View>
                <Pressable onPress={confirmDiscard} hitSlop={12} accessibilityLabel={t('workout.discard.a11y')}>
                    <Ionicons name="trash-outline" size={22} color={colors.textSecondary} />
                </Pressable>
            </View>

            <SessionReviewCard onFinish={() => finishWorkout()} saving={saving} />

            {!warmupEnded && !reviewing && (
                <Card style={styles.warmupCard}>
                    <Text style={styles.warmupTitle}>{t('workout.warmup.title')}</Text>
                    <Text style={styles.warmupText}>{t('workout.warmup.text')}</Text>
                    <View style={styles.warmupActions}>
                        <Pressable onPress={() => router.push('/workout/warmup')} hitSlop={8}>
                            <Text style={styles.linkText}>{t('workout.warmup.back')}</Text>
                        </Pressable>
                        <Pressable onPress={() => useTimerStore.getState().endWarmup()} hitSlop={8}>
                            <Text style={[styles.linkText, { color: colors.primary }]}>{t('workout.warmup.startNow')}</Text>
                        </Pressable>
                    </View>
                </Card>
            )}

            {checkInState?.show && !checkIn.dismissed && (
                <DiscomfortCheckIn
                    followUps={checkInState.followUps}
                    checkIn={checkIn}
                    reports={discomfort}
                    onFollowUp={answerFollowUp}
                    onNo={(kind) => answerCheckIn(kind === 'morning' ? { noMorning: true } : { noSpot: true })}
                    onReport={(kind) => openDiscomfort({ kind })}
                    onEdit={(id) => openDiscomfort({ id })}
                    onDismiss={() => answerCheckIn({ dismissed: true })}
                />
            )}

            {physio.length > 0 && <PhysioCard items={physio} onHistory={() => router.push('/discomfort/history')} />}

            {draft.exercises.map((exercise) => {
                const exerciseSets = sets[exercise.key] ?? [];
                // The total each MyoReps set aims at today, for the lines about the whole exercise.
                const myoTargets = exercise.myo ? exerciseSets.map((_, index) => myoTargetOf(exercise, index)) : [];
                const last = lastOf(exercise);
                const bodyweight = isBodyweightExercise(exercise.id);
                const ramp = rampOf(exercise);
                const advice = adviceOf(exercise);
                const adviceText = advice ? describeAdvice(advice, t) : null;
                const severeToday = discomfort.some((report) =>
                    report.kind === 'exercise' && report.intensity === 'severe'
                    && report.exerciseKey === exercise.key && report.exerciseName === exercise.name
                );
                const load = getLoadKind(exercise.id);
                const formatLoad = (kg: number) => `${formatWeight(kg, units)} ${unit}`;
                const hold = exercise.hold;
                const myo = exercise.myo;
                let hint: string | null;
                if (myo) {
                    hint = getMyoHint(myo, last?.sets ?? [], myoTargets, load, language);
                } else if (hold) {
                    hint = ramp?.kind === 'return'
                        ? getLoadRampHint(ramp, load, units, formatLoad, language, true)
                        : ramp
                            ? getNewHoldHint(ramp.kind, ramp.step, ramp.extraRir, language)
                            : getHoldHint(hold, last?.sets ?? [], draft.isDeload, load, language);
                } else {
                    hint = ramp
                        ? getLoadRampHint(ramp, load, units, formatLoad, language)
                        : last && wasMyoReps(last.sets)
                            ? getAfterMyoHint(exercise.targetReps, load, language)
                            : getProgressionHint(
                                draft.progressionModel ?? 'Double Progression',
                                exercise.targetReps,
                                last?.sets ?? [],
                                draft.isDeload,
                                load,
                                language
                            );
                }
                // A hold says how today compares with last time: at a fixed time, the weight is the progress.
                const heldToday = hold
                    ? exerciseSets.flatMap((log) => {
                        const parsed = log.completed ? parseLog(exercise, log) : null;
                        return parsed ? [{ weight: parsed.weightKg, reps: parsed.reps, seconds: parsed.holdSeconds }] : [];
                    })
                    : [];
                const comparison = hold && last ? compareHolds(heldToday, last.sets) : null;
                const nextHoldIndex = hold && !exercise.skipReason ? exerciseSets.findIndex((log) => !log.completed) : -1;
                const exerciseName = localizeExerciseName(exercise.name, language);
                const skipped = exercise.skipReason !== undefined;
                const plannedName = exercise.plannedId ? catalog.get(exercise.plannedId)?.name : undefined;

                return (
                    <View key={exercise.key} style={styles.exerciseContainer}>
                        <View style={styles.exerciseHeader}>
                            <View style={styles.exerciseTitle}>
                                <Text style={[styles.exerciseName, skipped && styles.exerciseNameSkipped]}>{exerciseName}</Text>
                                <Text style={styles.targetText}>
                                    {myo
                                        ? describeMyoPrescription(myo, exerciseSets.length, myoTargets, language)
                                        : hold
                                            ? describeHoldPrescription(hold, holdSets(hold, draft.isDeload), language)
                                            : exercise.prescription
                                                ? localizePrescription(exercise.prescription, language)
                                                : t('prescription.reps', { reps: exercise.targetReps })}
                                </Text>
                                {hold && !skipped && (
                                    <Text style={styles.holdEffort} testID={`hold-effort-${exercise.key}`}>
                                        {describeHoldEffort(hold, language)}
                                    </Text>
                                )}
                                {myo && !skipped && (
                                    <Text style={styles.holdEffort} testID={`myo-guide-${exercise.key}`}>
                                        {describeMyoGuide(myo, language)}
                                    </Text>
                                )}
                                {hold?.evidence === 'extrapolated' && !skipped && (
                                    <Text style={styles.holdExtrapolated}>{t('hold.extrapolated')}</Text>
                                )}
                            </View>
                            {!skipped && (
                                <Pressable
                                    onPress={() => setOptionsKey(exercise.key)}
                                    hitSlop={12}
                                    style={styles.optionsButton}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('workout.options.a11y', { exercise: exerciseName })}
                                    testID={`exercise-options-${exercise.key}`}
                                >
                                    <Ionicons name="ellipsis-horizontal" size={22} color={colors.textSecondary} />
                                </Pressable>
                            )}
                        </View>
                        {plannedName && (
                            <View style={styles.swappedBadge}>
                                <Ionicons name="swap-horizontal" size={13} color={colors.secondary} />
                                <Text style={styles.swappedText}>
                                    {t('workout.swappedFrom', { exercise: localizeExerciseName(plannedName, language) })}
                                </Text>
                            </View>
                        )}
                        {skipped && exercise.skipReason && (
                            <View style={styles.skippedCard} testID={`skipped-${exercise.key}`}>
                                <Ionicons name="remove-circle-outline" size={18} color={colors.textSecondary} />
                                <Text style={styles.skippedText}>
                                    {t('workout.skipped', { reason: t(`skip.reason.${exercise.skipReason}`) })}
                                </Text>
                                <Pressable onPress={() => unskipExercise(exercise.key)} hitSlop={8}>
                                    <Text style={[styles.linkText, { color: colors.secondary }]}>{t('common.undo')}</Text>
                                </Pressable>
                            </View>
                        )}
                        {discomfort
                            .filter((report) => report.exerciseKey === exercise.key && report.exerciseName === exercise.name)
                            .map((report) => (
                                <Pressable
                                    key={report.id}
                                    onPress={() => openDiscomfort({ id: report.id })}
                                    style={styles.discomfortChip}
                                    accessibilityRole="button"
                                    accessibilityLabel={t('discomfort.a11y.edit', { zone: describeZone(report, t) })}
                                    testID={`discomfort-${report.id}`}
                                >
                                    <Ionicons name="bandage-outline" size={14} color={colors.warning} />
                                    <Text style={styles.discomfortText} numberOfLines={2}>
                                        {describeZone(report, t)}
                                        {report.intensity ? ` · ${t(`discomfort.intensity.${report.intensity}`)}${report.score !== undefined ? ` ${report.score}/10` : ''}` : ''}
                                    </Text>
                                </Pressable>
                            ))}
                        {severeToday && !skipped && (
                            <View style={styles.stopCard} testID={`stop-${exercise.key}`}>
                                <Ionicons name="warning-outline" size={20} color={colors.error} />
                                <Text style={styles.stopText}>{t('discomfort.advice.stop')}</Text>
                                <Pressable
                                    onPress={() => skipExercise(exercise.key, 'unwell')}
                                    hitSlop={8}
                                    accessibilityRole="button"
                                    testID={`stop-skip-${exercise.key}`}
                                >
                                    <Text style={styles.stopAction}>{t('discomfort.advice.stopAction')}</Text>
                                </Pressable>
                            </View>
                        )}
                        {adviceText && !skipped && (
                            <Text style={styles.adviceText} testID={`advice-${exercise.key}`}>{adviceText}</Text>
                        )}
                        {/* A pause replaces the usual advice to add weight or reps; a deload's still applies. */}
                        {hint && !skipped && (!adviceText || draft.isDeload) && <Text style={styles.hint}>{hint}</Text>}

                        {exerciseSets.map((set, index) => {
                            if (skipped && !set.completed) return null;
                            const lastSet = last?.sets[index];
                            const suggested = suggestedSet(exercise, index, ramp, advice);
                            const isInvalid = invalidSet === `${exercise.key}:${index}`;
                            const lastLoad = lastSet
                                ? bodyweight
                                    ? formatBodyweightLoad(lastSet.weight, units, language)
                                    : `${formatWeight(lastSet.weight, units)} ${unit}`
                                : null;
                            // Bodyweight rows take only optional extra load, so "BW" until something is typed.
                            const weightPlaceholder = bodyweight
                                ? suggested && suggested.weight > 0 ? `+${formatWeight(suggested.weight, units)}` : t('load.bodyweight')
                                : suggested ? formatWeight(suggested.weight, units) : unit;

                            const myoTarget = myo ? myoTargetOf(exercise, index) : 0;
                            const myoStage = myo
                                ? getMyoStage(myo, myoTarget, set.completed ? parseWholeNumber(set.reps) : null, myoMinisOf(set), set.stopped)
                                : null;

                            return (
                                <React.Fragment key={index}>
                                    <View
                                        style={[
                                            styles.setRow,
                                            set.completed && styles.setRowCompleted,
                                            isInvalid && styles.setRowInvalid,
                                        ]}
                                    >
                                        <View style={styles.setIndex}>
                                            <Text style={[styles.setNumber, set.completed && styles.completedText]}>{index + 1}</Text>
                                        </View>

                                        <View style={styles.setData}>
                                            <Text style={styles.label}>{t('workout.previous')}</Text>
                                            <Text style={styles.value} numberOfLines={1}>
                                                {lastSet
                                                    ? `${lastLoad} ${hold ? formatHoldSet(lastSet) : lastSet.minis ? formatMyoSet(lastSet) : `× ${lastSet.reps}`}`
                                                    : '—'}
                                            </Text>
                                        </View>

                                        {/* No selectTextOnFocus on these inputs: on Android it can select the
                                            first digit again just after it is typed, so 65 is saved as 5. */}
                                        <View style={[styles.inputContainer, set.completed && styles.inputContainerCompleted]}>
                                            <TextInput
                                                style={[styles.inputValue, set.completed && styles.completedText]}
                                                value={set.weight}
                                                onChangeText={(text) => editSet(exercise, index, { weight: text })}
                                                keyboardType="decimal-pad"
                                                placeholder={weightPlaceholder}
                                                placeholderTextColor={colors.textDim}
                                                accessibilityLabel={
                                                    t(bodyweight ? 'workout.a11y.extraWeight' : 'workout.a11y.weight', {
                                                        exercise: exerciseName,
                                                        set: index + 1,
                                                        unit,
                                                    })
                                                }
                                            />
                                        </View>

                                        {hold ? (
                                            <View style={[styles.inputContainer, set.completed && styles.inputContainerCompleted]}>
                                                <TextInput
                                                    style={[styles.inputValue, styles.inputWithUnit, set.completed && styles.completedText]}
                                                    value={set.seconds ?? ''}
                                                    onChangeText={(text) => editSet(exercise, index, { seconds: text })}
                                                    keyboardType="number-pad"
                                                    placeholder={String(suggested?.seconds ?? hold.seconds)}
                                                    placeholderTextColor={colors.textDim}
                                                    accessibilityLabel={t('workout.a11y.seconds', { exercise: exerciseName, set: index + 1 })}
                                                />
                                                <Text style={[styles.inputUnit, set.completed && styles.completedText]}>s</Text>
                                            </View>
                                        ) : (
                                            <View style={[styles.inputContainer, set.completed && styles.inputContainerCompleted]}>
                                                <TextInput
                                                    style={[styles.inputValue, set.completed && styles.completedText]}
                                                    value={set.reps}
                                                    onChangeText={(text) => editSet(exercise, index, { reps: text })}
                                                    keyboardType="number-pad"
                                                    placeholder={suggested ? String(suggested.reps) : t('workout.repsPlaceholder')}
                                                    placeholderTextColor={colors.textDim}
                                                    accessibilityLabel={t('workout.a11y.reps', { exercise: exerciseName, set: index + 1 })}
                                                />
                                            </View>
                                        )}

                                        <TouchableOpacity
                                            style={[styles.checkCircle, set.completed && styles.checkCircleCompleted]}
                                            onPress={() => toggleSet(exercise, index)}
                                            hitSlop={8}
                                            accessibilityRole="checkbox"
                                            accessibilityState={{ checked: set.completed }}
                                            accessibilityLabel={t('workout.a11y.done', { exercise: exerciseName, set: index + 1 })}
                                        >
                                            {set.completed && <Ionicons name="checkmark" size={20} color={colors.background} />}
                                        </TouchableOpacity>
                                    </View>
                                    {myo && myoStage && (
                                        <MyoMiniSets
                                            exerciseName={exerciseName}
                                            setNumber={index + 1}
                                            minis={set.minis ?? []}
                                            nextMini={set.nextMini ?? ''}
                                            stage={myoStage}
                                            status={describeMyoStage(myo, myoStage, myoTarget, language)}
                                            invalid={invalidSet === miniKey(exercise, index)}
                                            editable={!skipped}
                                            onChangeNext={(text) => {
                                                updateSet(exercise.key, index, { nextMini: text });
                                                if (invalidSet === miniKey(exercise, index)) setInvalidSet(null);
                                            }}
                                            onTickNext={() => tickMini(exercise, index)}
                                            onUndo={() => undoMini(exercise, index)}
                                            onEnd={() => endMyoSet(exercise, index)}
                                        />
                                    )}
                                </React.Fragment>
                            );
                        })}

                        {hold && nextHoldIndex >= 0 && (
                            <Pressable
                                onPress={() => startHold(exercise, nextHoldIndex)}
                                style={styles.holdStart}
                                accessibilityRole="button"
                                testID={`hold-start-${exercise.key}`}
                            >
                                <Ionicons name="play" size={16} color={colors.background} />
                                <Text style={styles.holdStartText}>
                                    {t('hold.start', { set: nextHoldIndex + 1, target: formatHoldTarget(hold) })}
                                </Text>
                            </Pressable>
                        )}
                        {hold && comparison && (
                            <Text style={styles.holdComparison} testID={`hold-vs-last-${exercise.key}`}>
                                {describeHoldComparison(comparison, hold, units, language)}
                            </Text>
                        )}

                        {invalidSet?.startsWith(`${exercise.key}:`) && !invalidSet.endsWith(':mini') && (
                            <Text style={styles.invalidText}>
                                {invalidReason === 'tooMuch'
                                    ? t('workout.tooMuch', { weight: `${Math.round(kgToDisplay(MAX_WEIGHT_KG, units))} ${unit}`, reps: MAX_REPS })
                                    : invalidReason === 'tooLong'
                                        ? t('workout.tooLong')
                                        : t(hold ? 'workout.invalidHold' : 'workout.invalid')}
                            </Text>
                        )}

                        {!skipped && <View style={styles.setActions}>
                            {exerciseSets.length > 1 && !exerciseSets[exerciseSets.length - 1].completed && (
                                <Pressable onPress={() => removeSet(exercise.key)} hitSlop={8}>
                                    <Text style={styles.linkText}>{t('workout.removeSet')}</Text>
                                </Pressable>
                            )}
                            <Pressable onPress={() => addSet(exercise.key)} hitSlop={8}>
                                <Text style={[styles.linkText, { color: colors.secondary }]}>{t('workout.addSet')}</Text>
                            </Pressable>
                        </View>}
                    </View>
                );
            })}

            <Button
                title={t('workout.finish')}
                onPress={() => finishWorkout()}
                loading={saving}
                disabled={saving}
                style={styles.finishButton}
            />

            <HoldTimer run={holdRun} onFinish={finishHold} onCancel={() => setHoldRun(null)} />

            <ExerciseOptionsSheet
                visible={optionsExercise !== null}
                exerciseName={optionsExercise?.name ?? ''}
                alternatives={optionsExercise ? swapOptions(optionsExercise) : []}
                hasDoneSets={optionsHasDoneSets}
                myo={optionsMyo}
                onToggleMyo={handleToggleMyo}
                onSwap={handleSwap}
                onSkip={handleSkip}
                onReportDiscomfort={() => {
                    if (!optionsExercise) return;
                    setOptionsKey(null);
                    openDiscomfort({ kind: 'exercise', exerciseKey: optionsExercise.key });
                }}
                onClose={() => setOptionsKey(null)}
            />
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    header: {
        paddingBottom: spacing.m,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: spacing.m,
    },
    headerText: { flex: 1 },
    title: { ...typography.h1, color: colors.primary, fontSize: 28 },
    subtitle: { ...typography.body, color: colors.textSecondary },
    progress: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
    scroll: { padding: spacing.l },

    warmupCard: { borderColor: colors.warning, backgroundColor: colors.warningBg },
    warmupTitle: { ...typography.bodyBold, color: colors.warning },
    warmupText: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
    warmupActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.m },

    ring: { alignItems: 'center', marginBottom: spacing.l },

    exerciseContainer: { marginBottom: spacing.xl },
    exerciseHeader: { marginBottom: spacing.s, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.m },
    exerciseTitle: { flex: 1 },
    exerciseName: { ...typography.h2, color: colors.text },
    exerciseNameSkipped: { color: colors.textSecondary },
    optionsButton: { paddingTop: spacing.xs },
    swappedBadge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.s },
    swappedText: { ...typography.caption, color: colors.secondary },
    skippedCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.s,
        padding: spacing.m,
        marginBottom: spacing.s,
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
    },
    skippedText: { ...typography.body, color: colors.textSecondary, flex: 1, fontSize: 14 },
    targetText: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    hint: { ...typography.caption, color: colors.secondary, marginBottom: spacing.s },
    discomfortChip: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: spacing.xs,
        paddingVertical: spacing.xs,
        paddingHorizontal: spacing.s,
        marginBottom: spacing.s,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.warning,
        backgroundColor: colors.warningBg,
    },
    discomfortText: { ...typography.alert, color: colors.warning, flexShrink: 1 },
    adviceText: { ...typography.alert, color: colors.warning, marginBottom: spacing.s },
    stopCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.m,
        padding: spacing.m,
        marginBottom: spacing.s,
        borderRadius: borderRadius.m,
        borderWidth: 1,
        borderColor: colors.error,
        backgroundColor: colors.errorBg,
    },
    stopText: { ...typography.alert, color: colors.text, flex: 1 },
    stopAction: { ...typography.bodyBold, color: colors.error, fontSize: 14 },

    setRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surface,
        marginBottom: spacing.s,
        padding: spacing.m,
        borderRadius: borderRadius.m,
        justifyContent: 'space-between',
        borderWidth: 1,
        borderColor: 'transparent',
    },
    setRowCompleted: {
        backgroundColor: colors.success + '20', // 20% opacity
    },
    setRowInvalid: {
        borderColor: colors.error,
    },
    setIndex: { width: 24, alignItems: 'center' },
    setNumber: { ...typography.bodyBold, color: colors.textSecondary },
    setData: { flex: 1, paddingLeft: spacing.m },
    label: { ...typography.caption, color: colors.textDim },
    value: { ...typography.bodyBold, color: colors.textSecondary, fontSize: 14 },

    inputContainer: {
        backgroundColor: colors.surfaceHighlight,
        borderRadius: borderRadius.s,
        paddingHorizontal: spacing.s,
        paddingVertical: spacing.s,
        flexDirection: 'row',
        alignItems: 'center',
        width: 70,
        justifyContent: 'center',
        marginRight: spacing.s,
        borderWidth: 1,
        borderColor: 'transparent'
    },
    inputContainerCompleted: {
        backgroundColor: 'transparent',
        borderColor: colors.success + '40',
    },
    inputValue: { ...typography.h3, color: colors.text, textAlign: 'center', width: '100%', padding: 0 },
    inputWithUnit: { width: undefined, flex: 1 },
    inputUnit: { ...typography.caption, color: colors.textSecondary, marginLeft: 2 },

    holdEffort: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
    holdExtrapolated: { ...typography.caption, color: colors.textDim, marginTop: spacing.xs, fontStyle: 'italic' },
    holdStart: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.s,
        paddingVertical: spacing.m,
        marginBottom: spacing.s,
        borderRadius: borderRadius.m,
        backgroundColor: colors.primary,
    },
    holdStartText: { ...typography.bodyBold, color: colors.background },
    holdComparison: { ...typography.caption, color: colors.accent, marginBottom: spacing.s },

    checkCircle: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: colors.surfaceHighlight,
        justifyContent: 'center',
        alignItems: 'center'
    },
    checkCircleCompleted: {
        backgroundColor: colors.success,
    },
    completedText: {
        color: colors.success,
    },
    invalidText: { ...typography.alert, color: colors.error, marginBottom: spacing.s },

    setActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.l, marginTop: spacing.xs },
    linkText: { ...typography.caption, color: colors.textSecondary, fontWeight: '700', fontSize: 13 },

    finishButton: { marginTop: spacing.m, marginBottom: spacing.xl },
});
