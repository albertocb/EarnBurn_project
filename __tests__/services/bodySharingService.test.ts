import { useSettingsStore } from '../../src/store/settingsStore';
import { useSharedBodyStore } from '../../src/store/sharedBodyStore';
import { DEFAULT_PROFILE, useUserStore } from '../../src/store/userStore';
import { toLocalDayKey } from '../../src/utils/date';

const mockSaveMetric = jest.fn();
const mockUpdateProfile = jest.fn();
jest.mock('../../src/repositories/athleteRepository', () => ({
    athleteRepository: {
        saveMetricForDay: (...args: unknown[]) => mockSaveMetric(...args),
        updateProfile: (...args: unknown[]) => mockUpdateProfile(...args),
    },
}));

const mockOpen = jest.fn();
const mockAccess = jest.fn();
const mockRead = jest.fn();
const mockWrite = jest.fn();
jest.mock('../../src/services/healthConnect', () => ({
    openHealthConnect: () => mockOpen(),
    getBodyAccess: () => mockAccess(),
    requestBodyAccess: () => mockAccess(),
    readBody: (...args: unknown[]) => mockRead(...args),
    writeBody: (...args: unknown[]) => mockWrite(...args),
}));

import { syncBody, turnOffBodySharing, turnOnBodySharing } from '../../src/services/bodySharingService';

const access = (read: boolean, write: boolean) => ({
    read: { weight: read, bodyFat: read },
    write: { weight: write, bodyFat: write },
});
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

describe('sharing the weight through Health Connect', () => {
    /** Stands in for Health Connect: what is written can be read back. */
    let weights: { at: string; value: number }[];

    beforeEach(() => {
        [mockSaveMetric, mockUpdateProfile, mockOpen, mockAccess, mockRead, mockWrite].forEach((mock) => mock.mockReset());
        weights = [];
        mockOpen.mockResolvedValue('ready');
        mockAccess.mockResolvedValue(access(true, true));
        mockRead.mockImplementation(async (field: string) => (field === 'weight' ? [...weights] : []));
        mockWrite.mockImplementation(async (field: string, reading: { at: string; value: number }) => {
            if (field === 'weight') weights.push(reading);
        });
        useSettingsStore.setState({ shareBody: true });
        useSharedBodyStore.setState({ pending: {}, needsPermission: false });
        useUserStore.setState({ profile: { ...DEFAULT_PROFILE, weight: 80, bodyFat: 18 }, history: [], isLoaded: true });
    });

    it('brings in a newer weight and saves it, without writing it back', async () => {
        weights = [{ at: minutesAgo(1), value: 81.2 }];
        await syncBody();
        const today = toLocalDayKey(new Date(weights[0].at));
        expect(useUserStore.getState().profile.weight).toBe(81.2);
        expect(useUserStore.getState().history).toEqual([{ date: today, weight: 81.2, bodyFat: 18 }]);
        expect(mockUpdateProfile).toHaveBeenCalledWith(expect.objectContaining({ weight: 81.2 }));

        await syncBody();
        expect(mockSaveMetric).toHaveBeenCalledTimes(1);
        expect(mockWrite).not.toHaveBeenCalled();
    });

    it('writes only what was typed here, once, and keeps it over older readings', async () => {
        weights = [{ at: minutesAgo(5), value: 81.2 }];
        await useUserStore.getState().updateProfile({ weight: 79.5 });
        await syncBody();
        await syncBody();
        expect(mockWrite).toHaveBeenCalledTimes(1);
        expect(mockWrite).toHaveBeenCalledWith('weight', expect.objectContaining({ value: 79.5 }));
        expect(useUserStore.getState().profile.weight).toBe(79.5);
        expect(useSharedBodyStore.getState().pending).toEqual({});
    });

    it('keeps a typed value when it cannot be written, and shares it later', async () => {
        weights = [{ at: minutesAgo(5), value: 81.2 }];
        mockAccess.mockResolvedValue(access(true, false));
        await useUserStore.getState().updateProfile({ weight: 79.5 });
        await syncBody();
        expect(useUserStore.getState().profile.weight).toBe(79.5);

        mockAccess.mockResolvedValue(access(true, true));
        await syncBody();
        expect(weights.at(-1)?.value).toBe(79.5);
    });

    it('does not lose what is typed while it reads', async () => {
        mockRead.mockImplementation(async (field: string) => {
            if (field !== 'weight') return [];
            await useUserStore.getState().updateProfile({ weight: 78 });
            return [{ at: minutesAgo(5), value: 81.2 }];
        });
        await syncBody();
        expect(useUserStore.getState().profile.weight).toBe(78);
    });

    it('does nothing while off, or before the saved profile is read', async () => {
        useSettingsStore.setState({ shareBody: false });
        await useUserStore.getState().updateProfile({ weight: 79 });
        expect(useSharedBodyStore.getState().pending).toEqual({});
        await syncBody();
        useSettingsStore.setState({ shareBody: true });
        useUserStore.setState({ isLoaded: false });
        await syncBody();
        expect(mockOpen).not.toHaveBeenCalled();
    });

    it('says so when the permission was taken away', async () => {
        mockAccess.mockResolvedValue(access(false, false));
        await syncBody();
        expect(useSharedBodyStore.getState().needsPermission).toBe(true);
        expect(mockRead).not.toHaveBeenCalled();
    });

    it('turns on with permission only, starting from the last weight logged', async () => {
        useSettingsStore.setState({ shareBody: false });
        useUserStore.setState({ history: [{ date: '2026-12-01', weight: 80, bodyFat: 15 }] });
        mockAccess.mockResolvedValueOnce(access(false, false));
        expect(await turnOnBodySharing()).toBe('denied');
        expect(useSettingsStore.getState().shareBody).toBe(false);

        expect(await turnOnBodySharing()).toBe('on');
        // The body fat is still the example one: it is not a measurement.
        expect(useSharedBodyStore.getState().pending).toEqual({ weight: expect.objectContaining({ value: 80 }) });

        turnOffBodySharing();
        expect(useSettingsStore.getState().shareBody).toBe(false);
        expect(useSharedBodyStore.getState().pending).toEqual({});
    });
});
