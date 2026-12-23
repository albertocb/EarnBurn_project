import { Platform, TurboModuleRegistry } from 'react-native';
import type { Permission, RecordingMethod } from 'react-native-health-connect';
import type { BodyField, BodyReading } from '../training/sharedBody';
import { toLocalDayKey } from '../utils/date';

type Library = typeof import('react-native-health-connect');

const RECORD = { weight: 'Weight', bodyFat: 'BodyFat' } as const;
const FIELDS = ['weight', 'bodyFat'] as const;

const PERMISSIONS: Permission[] = FIELDS.flatMap((field) => [
    { accessType: 'read' as const, recordType: RECORD[field] },
    { accessType: 'write' as const, recordType: RECORD[field] },
]);

/** `RecordingMethod.RECORDING_METHOD_MANUAL_ENTRY`, without loading the library for it. */
const MANUAL_ENTRY: RecordingMethod = 3;

/** Which values the athlete lets the app read and write. */
export type BodyAccess = Record<'read' | 'write', Record<BodyField, boolean>>;

/** Whether this build carries the library: Expo Go does not, and importing it there throws. */
export function hasHealthConnect(): boolean {
    return Platform.OS === 'android' && TurboModuleRegistry.get('HealthConnect') !== null;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const library = (): Library => require('react-native-health-connect');

/** Gets it ready to use. `update`: on Android 13 and older it is an app, missing or out of date. */
export async function openHealthConnect(): Promise<'ready' | 'update' | 'unavailable'> {
    if (!hasHealthConnect()) return 'unavailable';
    const { getSdkStatus, initialize, SdkAvailabilityStatus } = library();
    const status = await getSdkStatus();
    if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'update';
    if (status !== SdkAvailabilityStatus.SDK_AVAILABLE) return 'unavailable';
    return (await initialize()) ? 'ready' : 'unavailable';
}

function toAccess(granted: { accessType: string; recordType: string }[]): BodyAccess {
    const can = (accessType: 'read' | 'write', field: BodyField) =>
        granted.some((p) => p.accessType === accessType && p.recordType === RECORD[field]);
    return {
        read: { weight: can('read', 'weight'), bodyFat: can('read', 'bodyFat') },
        write: { weight: can('write', 'weight'), bodyFat: can('write', 'bodyFat') },
    };
}

/** Android's own dialog. After two refusals it no longer shows: it must be allowed in the settings. */
export async function requestBodyAccess(): Promise<BodyAccess> {
    await library().requestPermission(PERMISSIONS);
    return getBodyAccess();
}

export async function getBodyAccess(): Promise<BodyAccess> {
    return toAccess(await library().getGrantedPermissions());
}

export function openHealthConnectSettings(): void {
    library().openHealthConnectSettings();
}

export async function readBody(field: BodyField, since: Date): Promise<BodyReading[]> {
    const options = {
        timeRangeFilter: { operator: 'after' as const, startTime: since.toISOString() },
        // The newest come first, should there ever be more than fit in a page.
        ascendingOrder: false,
    };
    if (field === 'weight') {
        const { records } = await library().readRecords('Weight', options);
        return records.map((r) => ({ at: r.time, value: r.weight.inKilograms, modifiedAt: r.metadata?.lastModifiedTime }));
    }
    const { records } = await library().readRecords('BodyFat', options);
    return records.map((r) => ({ at: r.time, value: r.percentage, modifiedAt: r.metadata?.lastModifiedTime }));
}

/** One record per value and day: a correction on the same day replaces it instead of adding another. */
export async function writeBody(field: BodyField, { at, value }: BodyReading): Promise<void> {
    const metadata = {
        clientRecordId: `earnburn-${field}-${toLocalDayKey(new Date(at))}`,
        clientRecordVersion: Date.now(),
        recordingMethod: MANUAL_ENTRY,
    };
    await library().insertRecords([
        field === 'weight'
            ? { recordType: 'Weight', time: at, weight: { value, unit: 'kilograms' }, metadata }
            : { recordType: 'BodyFat', time: at, percentage: value, metadata },
    ]);
}
