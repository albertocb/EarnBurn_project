import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { SESSION_CHECK_ID } from '../training/sessionCheck';
import { answerSessionCheck, syncSessionCheck } from './sessionCheckService';

const TASK = 'earnburn-session-check';

/** The data of a notification: an object, or JSON text, depending on how Android hands it over. */
function askedAboutOf(content: { data?: unknown; dataString?: unknown } | undefined): unknown {
    let data = content?.data;
    if (!data && typeof content?.dataString === 'string') {
        try {
            data = JSON.parse(content.dataString);
        } catch {
            return undefined;
        }
    }
    return (data as { askedAbout?: unknown } | undefined)?.askedAbout;
}

// "Still training" has to count even if Android had closed the app meanwhile,
// so it is answered by a task, which runs without opening it. Defined when the
// app loads: see index.js.
TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data, error }) => {
    if (error || !data || !('actionIdentifier' in data)) return;
    const { identifier, content } = data.notification.request;
    if (identifier !== SESSION_CHECK_ID) return;
    answerSessionCheck(data.actionIdentifier, askedAboutOf(content));
    await syncSessionCheck();
});

Notifications.registerTaskAsync(TASK).catch((e) => console.warn('Answers are only read with the app open', e));
