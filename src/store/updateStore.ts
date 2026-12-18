import Constants from 'expo-constants';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { fetchLatestRelease, isCheckDue, isNewer, ReleaseInfo } from '../services/updateCheck';
import { persistStorage } from './storage';

/** The version of this build, as set in app.json by the release script. */
export const CURRENT_VERSION = Constants.expoConfig?.version ?? '0.0.0';

export type UpdateStatus = 'idle' | 'checking' | 'error';

interface UpdateState {
    /** When GitHub last answered, in ms. Failed checks do not count. */
    lastCheckedAt: number | null;
    /** The newest release seen, newer or not than this build. */
    latest: ReleaseInfo | null;
    /** The version whose notice was closed on the Plan tab. */
    dismissedVersion: string | null;
    status: UpdateStatus;
    /** Asks GitHub now. Resolves once the answer, or the failure, is stored. */
    check: () => Promise<void>;
    /** The automatic check: at most once a day. */
    checkIfDue: () => Promise<void>;
    dismiss: (version: string) => void;
}

/**
 * Whether a newer EarnBurn is published. Kept apart from the database, like
 * the settings, so resetting the data does not touch it.
 */
export const useUpdateStore = create<UpdateState>()(
    persist(
        (set, get) => ({
            lastCheckedAt: null,
            latest: null,
            dismissedVersion: null,
            status: 'idle',
            check: async () => {
                if (get().status === 'checking') return;
                set({ status: 'checking' });
                try {
                    const latest = await fetchLatestRelease();
                    set({ latest, lastCheckedAt: Date.now(), status: 'idle' });
                } catch (e) {
                    console.warn('Update check failed', e);
                    set({ status: 'error' });
                }
            },
            checkIfDue: async () => {
                if (isCheckDue(get().lastCheckedAt, Date.now())) await get().check();
            },
            dismiss: (version) => set({ dismissedVersion: version }),
        }),
        {
            name: 'earnburn.updates',
            storage: persistStorage,
            partialize: (state) => ({
                lastCheckedAt: state.lastCheckedAt,
                latest: state.latest,
                dismissedVersion: state.dismissedVersion,
            }),
        }
    )
);

/** The release to offer, or null when this build is the newest. */
export function availableUpdate(latest: ReleaseInfo | null, current: string = CURRENT_VERSION): ReleaseInfo | null {
    return latest && isNewer(latest.version, current) ? latest : null;
}
