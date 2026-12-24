import Constants from 'expo-constants';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import { AppState, Linking, Platform } from 'react-native';
import { Language, translate } from '../i18n';
import { localizeDayName } from '../i18n/content';
import { workoutDayStatusRepository } from '../repositories/workoutDayStatusRepository';
import { currentGymSchedule } from '../store/gymScheduleStore';
import { useProgramStore } from '../store/programStore';
import { useSettingsStore } from '../store/settingsStore';
import {
    formatClock,
    planReminders,
    PlannedReminder,
    reminderTimes,
    trainedOn,
    upcomingSessions,
} from '../training/gymReminders';
import { SESSION_CHECK_ID } from '../training/sessionCheck';

const CHANNEL_ID = 'gym';
const ID_PREFIX = 'gym-';

// Reminders that go off while the app is open still show. "Still training?"
// does not: with the app in sight, the app itself asks.
Notifications.setNotificationHandler({
    handleNotification: async ({ request }) => {
        const show = request.identifier !== SESSION_CHECK_ID || AppState.currentState !== 'active';
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
});

async function ensureChannel(language: Language) {
    if (Platform.OS !== 'android') return;
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: translate(language, 'gym.channel'),
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
        sound: 'default',
    });
}

/** Asks for permission to notify when it is not granted yet. True when notifications can show. */
export async function requestGymReminderPermission(): Promise<boolean> {
    // Android only shows the prompt once a channel exists.
    await ensureChannel(useSettingsStore.getState().language);
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
}

/**
 * Opens the system page where this app may set alarms at the exact minute.
 * Without it, Android can hold a reminder back by several minutes.
 */
export async function openExactAlarmSettings() {
    if (Platform.OS !== 'android') return;
    const pkg = Constants.expoConfig?.android?.package;
    try {
        await IntentLauncher.startActivityAsync('android.settings.REQUEST_SCHEDULE_EXACT_ALARM', {
            data: pkg ? `package:${pkg}` : undefined,
        });
    } catch {
        await Linking.openSettings();
    }
}

function contentFor(reminder: PlannedReminder, language: Language, leaveAt: string, startAt: string) {
    const day = reminder.dayName ? localizeDayName(reminder.dayName, language) : null;
    if (reminder.kind === 'prepare') {
        return {
            title: translate(language, 'gym.notify.prepare.title'),
            body: day
                ? translate(language, 'gym.notify.prepare.body', { day, leave: leaveAt })
                : translate(language, 'gym.notify.prepare.bodyNoPlan', { leave: leaveAt }),
        };
    }
    return {
        title: translate(language, 'gym.notify.leave.title'),
        body: day
            ? translate(language, 'gym.notify.leave.body', { day, start: startAt })
            : translate(language, 'gym.notify.leave.bodyNoPlan', { start: startAt }),
    };
}

async function cancelGymReminders() {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
        scheduled
            .filter((request) => request.identifier.startsWith(ID_PREFIX))
            .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier))
    );
}

async function sync() {
    const schedule = currentGymSchedule();
    const language = useSettingsStore.getState().language;
    await cancelGymReminders();
    if (!schedule.enabled) return;

    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    await ensureChannel(language);

    const { macrocycles, activeMacrocycleId } = useProgramStore.getState();
    const logged = await workoutDayStatusRepository.getAllStatuses();
    const now = new Date();
    const reminders = planReminders({
        schedule,
        now,
        upcoming: upcomingSessions(macrocycles.find((macro) => macro.id === activeMacrocycleId), logged),
        trainedToday: trainedOn(now, logged),
    });

    const times = reminderTimes(schedule);
    const leaveAt = formatClock(times.leave);
    const startAt = formatClock(schedule.sessionStart);
    for (const reminder of reminders) {
        await Notifications.scheduleNotificationAsync({
            identifier: reminder.id,
            content: { ...contentFor(reminder, language, leaveAt, startAt), sound: 'default' },
            trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: reminder.at,
                channelId: CHANNEL_ID,
            },
        });
    }
}

let running: Promise<void> = Promise.resolve();

/**
 * Replaces the scheduled gym reminders with the ones for the next two weeks,
 * from the schedule and the sessions left in the plan. Calls run one after
 * another, so two at once cannot leave reminders twice.
 */
export function syncGymReminders(): Promise<void> {
    running = running
        .then(sync)
        .catch((e) => console.error('Failed to schedule gym reminders', e));
    return running;
}
