import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { Language, translate } from '../i18n';
import { useSessionCheckStore } from '../store/sessionCheckStore';
import { useSettingsStore } from '../store/settingsStore';
import { useTimerStore } from '../store/timerStore';
import { useWorkoutDraftStore } from '../store/workoutDraftStore';
import { askAtMs, SESSION_CHECK_ID, sessionCheckPhase, SessionCheckPhase } from '../training/sessionCheck';

const CHANNEL_ID = 'session';
// Without ":" or "-", which categories do not support.
const CATEGORY_ID = 'sessionCheck';
export const STILL_TRAINING = 'still';
export const DONE = 'done';

async function ensureChannel(language: Language) {
    if (Platform.OS !== 'android') return;
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: translate(language, 'check.channel'),
        // Shows on top and buzzes once, but makes no sound: it is a question, not an alarm.
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 300],
        sound: null,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
}

/** Asks for permission to notify when it is not granted yet. True when notifications can show. */
export async function requestSessionCheckPermission(): Promise<boolean> {
    // Android only shows the prompt once a channel exists.
    await ensureChannel(useSettingsStore.getState().language);
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    useSessionCheckStore.setState({ askedPermission: true });
    return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * Where the open workout stands now. Without an answer in time, the clock is
 * paused here, dated back: it does not matter whether the app was closed then.
 */
export function evaluateSessionCheck(): SessionCheckPhase {
    const timer = useTimerStore.getState();
    const { draft, rest, clearRest } = useWorkoutDraftStore.getState();
    if (!useSettingsStore.getState().sessionCheck || !draft) return 'none';

    // A workout begun before the app kept track of activity: idle from now on.
    if (timer.isRunning && timer.lastActivityAtMs === null) timer.noteActivity();

    const phase = sessionCheckPhase(useTimerStore.getState(), useSessionCheckStore.getState().usualMs, Date.now());
    if (phase === 'pause') {
        timer.autoPause();
        // A rest left counting would keep the screen on.
        if (rest) clearRest();
    }
    return phase;
}

/** "I'm done": the clock stops at the last set, and the workout waits to be saved. */
export function endOpenWorkout() {
    useTimerStore.getState().beginReview();
    const { rest, clearRest } = useWorkoutDraftStore.getState();
    if (rest) clearRest();
}

/**
 * Applies an answer given on the notification. `askedAbout` is the last
 * activity when it was scheduled: if the workout was touched since, or the
 * answer was already applied, it changes nothing.
 */
export function answerSessionCheck(action: string, askedAbout: unknown) {
    if (!useWorkoutDraftStore.getState().draft) return;
    evaluateSessionCheck();
    const { isRunning, autoPaused, lastActivityAtMs, confirmTraining } = useTimerStore.getState();
    if (!(isRunning || autoPaused) || askedAbout !== lastActivityAtMs) return;
    if (action === STILL_TRAINING) confirmTraining();
    if (action === DONE) endOpenWorkout();
}

let screenOpen = false;

/** Whether the app's screens are running, here: then they apply the answers. */
export function setScreenOpen(open: boolean) {
    screenOpen = open;
}

/**
 * "Still training", pressed with the app closed. Android runs this without
 * screens, in a JavaScript context of its own that may outlive the answer, so
 * what it remembers can be older than what the app saved since: it reads the
 * workout again first. "I'm done" opens the app, which applies it itself.
 */
export async function answerWithoutScreen(action: string, askedAbout: unknown) {
    if (screenOpen || action !== STILL_TRAINING) return;
    await Promise.all(
        [useSettingsStore, useSessionCheckStore, useTimerStore, useWorkoutDraftStore].map((store) => store.persist.rehydrate())
    );
    answerSessionCheck(action, askedAbout);
    await syncSessionCheck();
}

/** Takes the question off the shade, once it is answered or the app is open to ask it. */
export async function dismissSessionCheck() {
    await Notifications.dismissNotificationAsync(SESSION_CHECK_ID).catch(() => { });
}

async function sync() {
    const { sessionCheck, language } = useSettingsStore.getState();
    const timer = useTimerStore.getState();
    const hasDraft = useWorkoutDraftStore.getState().draft !== null;
    const askAt = sessionCheck && hasDraft ? askAtMs(timer, useSessionCheckStore.getState().usualMs) : null;

    if (askAt === null) {
        await Notifications.cancelScheduledNotificationAsync(SESSION_CHECK_ID);
        await dismissSessionCheck();
        return;
    }
    // Already asked, and waiting for the answer.
    if (askAt <= Date.now()) return;

    await dismissSessionCheck();
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    await ensureChannel(language);
    await Notifications.setNotificationCategoryAsync(CATEGORY_ID, [
        // Answered from the shade or the lock screen, without opening the app.
        { identifier: STILL_TRAINING, buttonTitle: translate(language, 'check.still'), options: { opensAppToForeground: false } },
        { identifier: DONE, buttonTitle: translate(language, 'check.done'), options: { opensAppToForeground: true } },
    ]);
    // The same identifier replaces the one scheduled before.
    await Notifications.scheduleNotificationAsync({
        identifier: SESSION_CHECK_ID,
        content: {
            title: translate(language, 'check.ask.title'),
            body: translate(language, 'check.notify.body'),
            categoryIdentifier: CATEGORY_ID,
            data: { askedAbout: timer.lastActivityAtMs },
        },
        trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: askAt,
            channelId: CHANNEL_ID,
        },
    });
}

let running: Promise<void> = Promise.resolve();

/** Schedules the question for when it is due, or takes it away. Calls run one after another. */
export function syncSessionCheck(): Promise<void> {
    running = running
        .then(sync)
        .catch((e) => console.error('Failed to schedule the session check', e));
    return running;
}
