import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { Language, translate } from '../i18n';
import { workoutDayStatusRepository } from '../repositories/workoutDayStatusRepository';
import { useMeasurementStore } from '../store/measurementStore';
import { useProgramStore } from '../store/programStore';
import { useSettingsStore } from '../store/settingsStore';
import { blockEndDays, measurementDue, nextReminderAt } from '../training/measurementReminder';
import { lastMeasuredDay } from '../training/measurements';

const CHANNEL_ID = 'measurements';
const REMINDER_ID = 'measurements-due';

async function ensureChannel(language: Language) {
    if (Platform.OS !== 'android') return;
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: translate(language, 'measure.channel'),
        importance: Notifications.AndroidImportance.DEFAULT,
    });
}

/** Asks for permission to notify when it is not granted yet. True when notifications can show. */
export async function requestMeasurementReminderPermission(): Promise<boolean> {
    // Android only shows the prompt once a channel exists.
    await ensureChannel(useSettingsStore.getState().language);
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
}

async function sync() {
    const { measureReminder, language } = useSettingsStore.getState();
    await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
    if (!measureReminder) return;

    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;

    const statuses = await workoutDayStatusRepository.getAllStatuses();
    const due = measurementDue(
        lastMeasuredDay(useMeasurementStore.getState().entries),
        blockEndDays(useProgramStore.getState().macrocycles, statuses)
    );
    if (!due) return;

    await ensureChannel(language);
    await Notifications.scheduleNotificationAsync({
        identifier: REMINDER_ID,
        content: {
            title: translate(language, 'measure.notify.title'),
            body: translate(language, `measure.notify.${due.reason}`),
        },
        trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: nextReminderAt(due, new Date()),
            channelId: CHANNEL_ID,
        },
    });
}

let running: Promise<void> = Promise.resolve();

/** Replaces the scheduled reminder with the one for the next time to measure. Calls run one after another. */
export function syncMeasurementReminder(): Promise<void> {
    running = running
        .then(sync)
        .catch((e) => console.error('Failed to schedule the measurement reminder', e));
    return running;
}
