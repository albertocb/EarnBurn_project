import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { useGymScheduleStore } from '../../src/store/gymScheduleStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { useSharedBodyStore } from '../../src/store/sharedBodyStore';
import { useUserStore } from '../../src/store/userStore';
import { useMeasurementStore } from '../../src/store/measurementStore';
import { toLocalDayKey } from '../../src/utils/date';
import { DEFAULT_GYM_SCHEDULE } from '../../src/training/gymReminders';

const mockIsAvailable = jest.fn();
jest.mock('shared-health-contract', () => ({ isAvailable: () => mockIsAvailable() }));
const mockHasHealthConnect = jest.fn();
jest.mock('../../src/services/healthConnect', () => ({ hasHealthConnect: () => mockHasHealthConnect(), openHealthConnectSettings: jest.fn() }));
const mockTurnOn = jest.fn();
const mockTurnOff = jest.fn();
jest.mock('../../src/services/bodySharingService', () => ({ turnOnBodySharing: () => mockTurnOn(), turnOffBodySharing: () => mockTurnOff() }));
const mockAskPermission = jest.fn(() => Promise.resolve(true));
jest.mock('../../src/services/sessionCheckService', () => ({ requestSessionCheckPermission: () => mockAskPermission() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('../../src/components/UpdateNotice', () => ({ UpdateSettings: () => null }));
jest.mock('../../src/db/reset', () => ({ resetDatabase: jest.fn() }));
jest.mock('../../src/repositories/athleteRepository', () => ({ athleteRepository: { updateProfile: jest.fn() } }));
jest.mock('../../src/repositories/measurementRepository', () => ({ measurementRepository: {} }));
jest.mock('../../src/repositories/programRepository', () => ({ programRepository: {} }));

import ProfileScreen from '../../app/(tabs)/profile';
import * as dialog from '../../src/store/dialogStore';

describe('ProfileScreen: sharing with Pollo y Arroz', () => {
    beforeEach(() => {
        mockIsAvailable.mockReturnValue(true);
        useSettingsStore.setState({ language: 'es', shareTraining: false });
        useGymScheduleStore.setState({ ...DEFAULT_GYM_SCHEDULE });
    });

    it('is off until turned on, then says the days ahead need the schedule', () => {
        const screen = render(<ProfileScreen />);
        expect(screen.getByTestId('profile-share-training').props.value).toBe(false);
        expect(screen.queryByText(/Activa «Mi horario»/)).toBeNull();

        fireEvent(screen.getByTestId('profile-share-training'), 'valueChange', true);
        expect(useSettingsStore.getState().shareTraining).toBe(true);
        expect(screen.getByText(/Activa «Mi horario»/)).toBeTruthy();
    });

    it('asks how hard the warm-up is only while sharing', () => {
        const screen = render(<ProfileScreen />);
        expect(screen.queryByTestId('profile-warmup-hard')).toBeNull();

        fireEvent(screen.getByTestId('profile-share-training'), 'valueChange', true);
        fireEvent.press(screen.getByTestId('profile-warmup-hard'));
        expect(useSettingsStore.getState().warmupEffort).toBe('hard');
        expect(screen.getByText(/Remo a 100 W o más/)).toBeTruthy();
    });

    it('does not ask for a schedule that is already on', () => {
        useSettingsStore.setState({ shareTraining: true });
        useGymScheduleStore.setState({ enabled: true });
        expect(render(<ProfileScreen />).queryByText(/Activa «Mi horario»/)).toBeNull();
    });

    it('is hidden on a build without the library', () => {
        mockIsAvailable.mockReturnValue(false);
        expect(render(<ProfileScreen />).queryByTestId('profile-share-training')).toBeNull();
    });
});

describe('ProfileScreen: still training?', () => {
    it('is on from the start, and asks for permission to notify when turned back on', () => {
        const screen = render(<ProfileScreen />);
        const toggle = () => screen.getByTestId('profile-session-check');
        expect(toggle().props.value).toBe(true);
        fireEvent(toggle(), 'valueChange', false);
        expect(useSettingsStore.getState().sessionCheck).toBe(false);
        expect(mockAskPermission).not.toHaveBeenCalled();
        fireEvent(toggle(), 'valueChange', true);
        expect(useSettingsStore.getState().sessionCheck).toBe(true);
        expect(mockAskPermission).toHaveBeenCalledTimes(1);
    });
});

describe('ProfileScreen: sex', () => {
    it('is unset until picked, and tapping it again takes it back', async () => {
        const screen = render(<ProfileScreen />);
        expect(useUserStore.getState().profile.sex).toBeNull();
        await act(async () => fireEvent.press(screen.getByTestId('profile-sex-male')));
        expect(useUserStore.getState().profile.sex).toBe('male');
        await act(async () => fireEvent.press(screen.getByTestId('profile-sex-male')));
        expect(useUserStore.getState().profile.sex).toBeNull();
    });
});

describe('ProfileScreen: body measurements', () => {
    it('says when it is time to measure again', () => {
        const daysAgo = (days: number) => toLocalDayKey(new Date(Date.now() - days * 86_400_000));
        useSettingsStore.setState({ language: 'es' });
        const measured = (days: number) =>
            act(() => useMeasurementStore.setState({ entries: [{ date: daysAgo(days), place: 'waist', valueCm: 84 }] }));
        const screen = render(<ProfileScreen />);
        expect(screen.getByText(/^Brazo, pecho, cintura/)).toBeTruthy();
        measured(10);
        expect(screen.getByText(/^Las últimas, el /)).toBeTruthy();
        measured(30);
        expect(screen.getByText(/^Toca volver a medirse/)).toBeTruthy();
    });
});

describe('ProfileScreen: weight with Health Connect', () => {
    beforeEach(() => {
        mockHasHealthConnect.mockReturnValue(true);
        mockTurnOn.mockReset();
        mockTurnOff.mockReset();
        useSettingsStore.setState({ language: 'es', shareBody: false });
        useSharedBodyStore.setState({ needsPermission: false });
    });

    it('explains what to do when the permission is refused', async () => {
        const alert = jest.spyOn(dialog, 'showDialog').mockImplementation(() => {});
        mockTurnOn.mockResolvedValue('denied');
        const screen = render(<ProfileScreen />);
        await act(async () => fireEvent(screen.getByTestId('profile-share-body'), 'valueChange', true));
        expect(alert.mock.calls[0][1]).toMatch(/Falta el permiso/);
        alert.mockRestore();
    });

    it('turns off, and asks again when the permission was taken away', async () => {
        useSettingsStore.setState({ shareBody: true });
        useSharedBodyStore.setState({ needsPermission: true });
        mockTurnOn.mockResolvedValue('on');
        const screen = render(<ProfileScreen />);
        await act(async () => fireEvent.press(screen.getByTestId('profile-body-allow')));
        expect(mockTurnOn).toHaveBeenCalledTimes(1);
        fireEvent(screen.getByTestId('profile-share-body'), 'valueChange', false);
        expect(mockTurnOff).toHaveBeenCalledTimes(1);
    });

    it('is hidden on a build without the library', () => {
        mockHasHealthConnect.mockReturnValue(false);
        expect(render(<ProfileScreen />).queryByTestId('profile-share-body')).toBeNull();
    });
});
