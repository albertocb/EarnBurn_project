import { validateRows } from 'shared-health-contract/src/validate';
import { useGymScheduleStore } from '../../src/store/gymScheduleStore';
import { useProgramStore } from '../../src/store/programStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { DEFAULT_GYM_SCHEDULE } from '../../src/training/gymReminders';

const mockPublish = jest.fn();
const mockClear = jest.fn();
const mockIsAvailable = jest.fn();
jest.mock('shared-health-contract', () => ({
    publish: (...args: unknown[]) => mockPublish(...args),
    clearPublished: () => mockClear(),
    isAvailable: () => mockIsAvailable(),
}));

const mockGetSessions = jest.fn();
jest.mock('../../src/repositories/workoutRepository', () => ({ workoutRepository: { getSessionsSince: () => mockGetSessions() } }));
jest.mock('../../src/repositories/workoutDayStatusRepository', () => ({ workoutDayStatusRepository: { getAllStatuses: async () => [] } }));
jest.mock('../../src/repositories/athleteRepository', () => ({ athleteRepository: { getProfile: async () => ({ weight: 80, height: 180, age: 30, sex: null }) } }));
jest.mock('../../src/repositories/programRepository', () => ({ programRepository: {} }));

import { syncTrainingDays } from '../../src/services/trainingDaysService';

describe('syncTrainingDays', () => {
    beforeEach(() => {
        [mockPublish, mockClear, mockIsAvailable, mockGetSessions].forEach((mock) => mock.mockReset());
        mockIsAvailable.mockReturnValue(true);
        mockGetSessions.mockResolvedValue([
            { date: new Date().toISOString(), durationMin: 61.7, warmupMin: 10.2, mesocycleId: 'a', week: 1, dayIndex: 0 },
        ]);
        useSettingsStore.setState({ language: 'es', shareTraining: true });
        useGymScheduleStore.setState({ ...DEFAULT_GYM_SCHEDULE, enabled: true, sessionStart: 10 * 60, travelMinutes: 15, prepMinutes: 15 });
        useProgramStore.setState({
            activeMacrocycleId: 'macro',
            macrocycles: [{
                id: 'macro', name: 'Plan', startDate: '2026-01-01T10:00:00.000Z',
                mesocycles: [{
                    id: 'a', name: 'Block', weeks: 4, focus: 'HighRep', progressionModel: 'Linear',
                    splitStrategy: 'Upper/Lower', sessionsPerWeek: 4, volumeRamp: false, targetRir: 1,
                }],
            }],
        });
    });

    it('publishes rows the contract accepts, named in the language of the app', async () => {
        await syncTrainingDays();
        const [dataset, rows] = mockPublish.mock.calls[0];
        expect(dataset).toBe('training_days');
        expect(validateRows('training_days', rows)).toEqual([]);
        expect(rows).toHaveLength(36);
        expect(rows[7].session_name).toBe('Torso A');
    });

    it('removes what was shared when sharing is off', async () => {
        useSettingsStore.setState({ shareTraining: false });
        await syncTrainingDays();
        expect(mockClear).toHaveBeenCalledTimes(1);
        expect(mockPublish).not.toHaveBeenCalled();
    });

    it('does nothing on a build without the library', async () => {
        mockIsAvailable.mockReturnValue(false);
        await syncTrainingDays();
        expect(mockClear).not.toHaveBeenCalled();
        expect(mockPublish).not.toHaveBeenCalled();
    });

    it('keeps working after a failure', async () => {
        const error = jest.spyOn(console, 'error').mockImplementation(() => {});
        mockPublish.mockRejectedValueOnce(new Error('no'));
        await syncTrainingDays();
        await syncTrainingDays();
        expect(mockPublish).toHaveBeenCalledTimes(2);
        error.mockRestore();
    });
});
