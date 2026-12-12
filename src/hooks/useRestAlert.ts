import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';
import { RestClock } from '../training/sessionClock';

const KEEP_AWAKE_TAG = 'rest-timer';

/**
 * Buzzes once when a rest reaches its goal, and holds the screen on while
 * resting so the rest stays in sight and the buzz can happen at all.
 */
export function useRestAlert(rest: RestClock | null) {
    useEffect(() => {
        if (!rest) return;

        // A goal reached while the app was closed should not go off the moment it opens.
        const remainingMs = rest.startedAtMs + rest.goalMs - Date.now();
        if (remainingMs <= 0) return;

        const timeout = setTimeout(() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
        }, remainingMs);
        return () => clearTimeout(timeout);
    }, [rest]);

    const resting = rest !== null;
    useEffect(() => {
        if (!resting) return;
        activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => { });
        return () => {
            deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => { });
        };
    }, [resting]);
}
