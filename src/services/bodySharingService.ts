import { useSettingsStore } from '../store/settingsStore';
import { useSharedBodyStore } from '../store/sharedBodyStore';
import { DEFAULT_PROFILE, useUserStore } from '../store/userStore';
import { firstShare, mergeReadings, SHARED_BODY_DAYS } from '../training/sharedBody';
import { getBodyAccess, openHealthConnect, readBody, requestBodyAccess, writeBody } from './healthConnect';

const FIELDS = ['weight', 'bodyFat'] as const;

async function sync() {
    if (!useSettingsStore.getState().shareBody || !useUserStore.getState().isLoaded) return;
    if ((await openHealthConnect()) !== 'ready') return;

    const shared = useSharedBodyStore.getState();
    const access = await getBodyAccess();
    shared.setNeedsPermission(!access.read.weight && !access.read.bodyFat);

    // First what was typed here, so that what is read next already includes it.
    const { pending } = shared;
    for (const field of FIELDS) {
        const reading = pending[field];
        if (!reading || !access.write[field]) continue;
        await writeBody(field, reading);
        shared.clearWritten({ [field]: reading });
    }

    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - SHARED_BODY_DAYS);
    const [weight, bodyFat] = await Promise.all(
        FIELDS.map((field) => (access.read[field] ? readBody(field, since) : Promise.resolve([])))
    );

    // Turned off while reading: nothing is brought in.
    if (!useSettingsStore.getState().shareBody) return;
    const { profile, history, applySharedBody } = useUserStore.getState();
    const changes = mergeReadings({
        readings: { weight, bodyFat },
        // Read again: something may have been typed since.
        pending: useSharedBodyStore.getState().pending,
        profile,
        history,
    });
    await applySharedBody(changes.profile, changes.entries);
}

let running: Promise<void> = Promise.resolve();

/**
 * Writes to Health Connect the weight and body fat typed here, and brings in
 * the newest ones from any other app. Calls run one after another.
 */
export function syncBody(): Promise<void> {
    running = running
        .then(sync)
        .catch((e) => console.error('Failed to share the weight with Health Connect', e));
    return running;
}

export type BodySharingResult = 'on' | 'denied' | 'update' | 'unavailable';

/** Asks for the permissions and turns sharing on, starting with the last values logged here. */
export async function turnOnBodySharing(): Promise<BodySharingResult> {
    const status = await openHealthConnect();
    if (status !== 'ready') return status;

    const { read } = await requestBodyAccess();
    if (!read.weight && !read.bodyFat) return 'denied';

    const shared = useSharedBodyStore.getState();
    shared.setNeedsPermission(false);
    if (!useSettingsStore.getState().shareBody) {
        shared.addPending(firstShare(useUserStore.getState().history, DEFAULT_PROFILE));
        useSettingsStore.getState().setShareBody(true);
    }
    return 'on';
}

/** Stops reading and writing. What was already written stays in Health Connect, which is where it is deleted. */
export function turnOffBodySharing(): void {
    useSettingsStore.getState().setShareBody(false);
    useSharedBodyStore.getState().clearPending();
}
