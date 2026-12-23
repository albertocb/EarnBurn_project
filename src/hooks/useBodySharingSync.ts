import { useEffect } from 'react';
import { AppState } from 'react-native';
import { syncBody } from '../services/bodySharingService';
import { useSettingsStore } from '../store/settingsStore';
import { useSharedBodyStore } from '../store/sharedBodyStore';
import { useUserStore } from '../store/userStore';

/**
 * Keeps the weight and body fat in step with Health Connect: when a value is
 * typed here, and on opening the app or coming back to it.
 */
export function useBodySharingSync(ready: boolean) {
    const isLoaded = useUserStore((state) => state.isLoaded);
    const shareBody = useSettingsStore((state) => state.shareBody);
    const pending = useSharedBodyStore((state) => state.pending);

    const canSync = ready && isLoaded && shareBody;

    useEffect(() => {
        if (canSync) syncBody();
    }, [canSync, pending]);

    useEffect(() => {
        if (!canSync) return;
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') syncBody();
        });
        return () => subscription.remove();
    }, [canSync]);
}
