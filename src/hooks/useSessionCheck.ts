import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useT } from '../i18n/useT';
import {
    answerSessionCheck,
    dismissSessionCheck,
    endOpenWorkout,
    evaluateSessionCheck,
    requestSessionCheckPermission,
    setScreenOpen,
    STILL_TRAINING,
    syncSessionCheck,
} from '../services/sessionCheckService';
import { showDialog, useDialogStore } from '../store/dialogStore';
import { refreshUsualSession } from '../services/usualSession';
import { useSessionCheckStore } from '../store/sessionCheckStore';
import { useSettingsStore } from '../store/settingsStore';
import { useTimerStore } from '../store/timerStore';
import { useWorkoutDraftStore } from '../store/workoutDraftStore';
import { ANSWER_MS, askAtMs, countTicked, SESSION_CHECK_ID } from '../training/sessionCheck';
import { formatHoursMinutes } from '../training/sessionClock';

/** Typing touches the workout many times in a row: schedule once it settles. */
const SETTLE_MS = 1_500;
/** An answer given on the notification arrives just after the app opens: it goes before the question. */
const PROMPT_DELAY_MS = 700;

/** From a screen over the tabs, back to them; among the tabs dismissTo does nothing, and it is a change of tab. */
const openWorkout = () => (router.canDismiss() ? router.dismissTo('/(tabs)/workout') : router.navigate('/(tabs)/workout'));

/**
 * Looks after a workout left open: notices when it is touched, keeps the
 * "Still training?" notification scheduled, asks inside the app when it is in
 * sight, and applies the answers.
 */
export function useSessionCheck(ready: boolean) {
    const enabled = useSettingsStore((state) => state.sessionCheck);
    const language = useSettingsStore((state) => state.language);
    const usualMs = useSessionCheckStore((state) => state.usualMs);
    const hasDraft = useWorkoutDraftStore((state) => state.draft !== null);
    const isRunning = useTimerStore((state) => state.isRunning);
    const startedAtMs = useTimerStore((state) => state.startedAtMs);
    const lastActivityAtMs = useTimerStore((state) => state.lastActivityAtMs);
    const autoPaused = useTimerStore((state) => state.autoPaused);
    const [active, setActive] = useState(() => AppState.currentState === 'active');
    const [asking, setAsking] = useState(false);
    const { t } = useT();

    useEffect(() => {
        if (!ready) return;
        const subscription = AppState.addEventListener('change', (state) => {
            // Before anything on screen reads the clock.
            if (state === 'active') evaluateSessionCheck();
            if (state === 'background') syncSessionCheck();
            setActive(state === 'active');
        });
        return () => subscription.remove();
    }, [ready]);

    // Anything done in the workout counts as activity, and a set ticked is also where it may end.
    useEffect(() => {
        if (!ready) return;
        return useWorkoutDraftStore.subscribe((state, previous) => {
            if (!state.draft) return;
            evaluateSessionCheck();
            const timer = useTimerStore.getState();
            if (countTicked(state.sets) > countTicked(previous.sets)) timer.noteSet();
            else timer.noteActivity();
        });
    }, [ready]);

    // A session just saved changes how long they usually take.
    useEffect(() => {
        if (ready) refreshUsualSession();
    }, [ready, hasDraft]);

    // Once, with the first workout: without permission the question only shows inside the app.
    useEffect(() => {
        if (!ready || !enabled || !hasDraft || useSessionCheckStore.getState().askedPermission) return;
        requestSessionCheckPermission()
            .then((granted) => {
                if (granted) syncSessionCheck();
            })
            .catch((e) => console.error('Failed to ask for notifications', e));
    }, [ready, enabled, hasDraft]);

    useEffect(() => {
        if (!ready) return;
        const timeout = setTimeout(() => syncSessionCheck(), SETTLE_MS);
        return () => clearTimeout(timeout);
    }, [ready, enabled, language, usualMs, hasDraft, isRunning, startedAtMs, lastActivityAtMs]);

    // With the app in sight, the question and the pause come at their time.
    useEffect(() => {
        if (!ready || !active) return;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const check = () => {
            const phase = evaluateSessionCheck();
            setAsking(phase === 'ask');
            if (phase === 'pause' || !enabled || !hasDraft) return;
            const askAt = askAtMs(useTimerStore.getState(), usualMs);
            if (askAt === null) return;
            timeout = setTimeout(check, Math.max(0, (phase === 'ask' ? askAt + ANSWER_MS : askAt) - Date.now()));
        };
        check();
        return () => clearTimeout(timeout);
    }, [ready, active, enabled, usualMs, hasDraft, isRunning, startedAtMs, lastActivityAtMs]);

    const prompt = !hasDraft ? null : autoPaused ? 'paused' : asking ? 'ask' : null;
    useEffect(() => {
        if (!ready || !active || prompt === null) return;
        let dialogId: number | undefined;
        const timeout = setTimeout(() => {
            dismissSessionCheck();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => { });
            const done = {
                text: t('check.done'),
                onPress: () => {
                    endOpenWorkout();
                    openWorkout();
                },
            };
            const still = () => useTimerStore.getState().confirmTraining();
            if (prompt === 'ask') {
                showDialog(t('check.ask.title'), t('check.ask.message'), [{ text: t('check.still'), onPress: still, primary: true }, done]);
            } else {
                const time = formatHoursMinutes(useTimerStore.getState().accumulatedMs);
                showDialog(t('check.paused.title'), t('check.paused.message', { time }), [
                    { text: t('check.resume'), onPress: still, primary: true },
                    done,
                ]);
            }
            dialogId = useDialogStore.getState().queue.at(-1)?.id;
        }, PROMPT_DELAY_MS);
        // Answered elsewhere, or the clock paused meanwhile: the question on screen is out of date.
        return () => {
            clearTimeout(timeout);
            if (dialogId !== undefined) useDialogStore.getState().close(dialogId);
        };
    }, [ready, active, prompt, t]);

    // Answers given on the notification, also the one that opened the app.
    useEffect(() => {
        if (!ready) return;
        setScreenOpen(true);
        const handle = (response: Notifications.NotificationResponse | null) => {
            if (response?.notification.request.identifier !== SESSION_CHECK_ID) return;
            answerSessionCheck(response.actionIdentifier, response.notification.request.content.data?.askedAbout);
            Notifications.clearLastNotificationResponse();
            syncSessionCheck();
            if (response.actionIdentifier !== STILL_TRAINING && useWorkoutDraftStore.getState().draft) openWorkout();
        };
        handle(Notifications.getLastNotificationResponse());
        const subscription = Notifications.addNotificationResponseReceivedListener(handle);
        return () => {
            setScreenOpen(false);
            subscription.remove();
        };
    }, [ready]);
}
