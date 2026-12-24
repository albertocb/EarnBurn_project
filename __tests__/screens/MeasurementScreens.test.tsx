import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { AppState, Keyboard } from 'react-native';
import { useMeasurementStore } from '../../src/store/measurementStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { useUserStore } from '../../src/store/userStore';
import type { MeasurementEntry } from '../../src/training/measurements';
import { toLocalDayKey } from '../../src/utils/date';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
    const { useEffect } = jest.requireActual('react');
    return {
        Stack: { Screen: () => null },
        Redirect: () => null,
        useRouter: () => ({ push: mockPush, back: mockBack }),
        useNavigation: () => ({ dispatch: jest.fn() }),
        useLocalSearchParams: () => mockParams,
        useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    };
});
const mockPreventRemove = jest.fn();
jest.mock('@react-navigation/native', () => ({ usePreventRemove: (prevent: boolean) => mockPreventRemove(prevent) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
const mockPermission = jest.fn();
jest.mock('../../src/services/measurementReminderService', () => ({
    requestMeasurementReminderPermission: () => mockPermission(),
}));
const mockSaveDay = jest.fn();
const mockGetAll = jest.fn();
jest.mock('../../src/repositories/measurementRepository', () => ({
    measurementRepository: { saveDay: (...args: unknown[]) => mockSaveDay(...args), getAll: () => mockGetAll() },
}));
const mockLog = jest.fn();
const mockSessions = jest.fn();
jest.mock('../../src/repositories/workoutRepository', () => ({
    workoutRepository: { getTrainingLog: () => mockLog(), getSessionsSince: () => mockSessions() },
}));
jest.mock('../../src/repositories/athleteRepository', () => ({ athleteRepository: {} }));

import MeasurementsScreen from '../../app/measurements/index';
import LogMeasurementsScreen from '../../app/measurements/log';
import MeasurementScreen from '../../app/measurements/[site]';
import * as dialog from '../../src/store/dialogStore';

const daysAgo = (days: number) => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 12);
};
const dayKey = (days: number) => toLocalDayKey(daysAgo(days));
const entry = (days: number, place: MeasurementEntry['place'], valueCm: number): MeasurementEntry => ({ date: dayKey(days), place, valueCm });

const ENTRIES = [
    entry(30, 'armLeft', 37), entry(30, 'armRight', 37.4), entry(30, 'waist', 84),
    entry(2, 'armLeft', 38.2), entry(2, 'armRight', 38), entry(2, 'waist', 84),
];

const settle = async (element: React.ReactElement) => {
    const screen = render(element);
    await act(async () => {});
    return screen;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockParams = {};
    useSettingsStore.setState({ language: 'es', measureReminder: false });
    useMeasurementStore.setState({ entries: ENTRIES, isLoaded: true });
    useUserStore.setState((state) => ({ profile: { ...state.profile, units: 'metric' } }));
    mockSaveDay.mockResolvedValue(undefined);
    mockGetAll.mockResolvedValue(ENTRIES);
    mockSessions.mockResolvedValue([{ date: daysAgo(28).toISOString(), mesocycleId: 'a' }]);
    mockLog.mockResolvedValue([10, 11, 12, 13].map((days) => ({ exerciseName: 'Bicep Curl', date: daysAgo(days).toISOString(), setKind: null })));
});

describe('MeasurementsScreen', () => {
    it('starts empty, with a way in', async () => {
        useMeasurementStore.setState({ entries: [] });
        const screen = await settle(<MeasurementsScreen />);
        expect(screen.getByTestId('measure-empty')).toBeTruthy();
        fireEvent.press(screen.getByTestId('measure-log'));
        expect(mockPush).toHaveBeenCalledWith('/measurements/log');
    });

    it('lists the latest values and the change', async () => {
        const screen = await settle(<MeasurementsScreen />);
        expect(screen.getByText('38.2 / 38 cm')).toBeTruthy();
        expect(screen.getByText(/^Izquierdo · \+1\.2 cm desde el /)).toBeTruthy();
        expect(screen.getByText(/^Sin cambios desde el /)).toBeTruthy();
        fireEvent.press(screen.getByTestId('measure-site-arm'));
        expect(mockPush).toHaveBeenCalledWith({ pathname: '/measurements/[site]', params: { site: 'arm' } });
    });

    it('turns the reminder on only with permission to notify', async () => {
        const alert = jest.spyOn(dialog, 'showDialog').mockImplementation(() => {});
        const screen = await settle(<MeasurementsScreen />);
        mockPermission.mockResolvedValue(false);
        await act(async () => fireEvent(screen.getByTestId('measure-reminder'), 'valueChange', true));
        expect(alert).toHaveBeenCalled();
        expect(useSettingsStore.getState().measureReminder).toBe(false);

        mockPermission.mockResolvedValue(true);
        await act(async () => fireEvent(screen.getByTestId('measure-reminder'), 'valueChange', true));
        expect(useSettingsStore.getState().measureReminder).toBe(true);
    });
});

describe('MeasurementScreen', () => {
    it('shows the change of the block, the sides and the sets in between', async () => {
        mockParams = { site: 'arm' };
        const screen = await settle(<MeasurementScreen />);
        // More than the tape can be wrong by on the left; not on the right.
        expect(screen.getAllByText(/^Izquierdo · \+1\.2 cm/)).toHaveLength(2);
        expect(screen.getAllByText('Puede ser solo la cinta')).toHaveLength(2);
        expect(screen.getByTestId('measure-sides').props.children).toMatch(/^El izquierdo mide 0\.2 cm más/);
        // 4 sets in the 4 weeks between the two measurements.
        expect(screen.getByTestId('measure-sets-biceps').props.children).toMatch(/^1 de media/);
        expect(screen.getByLabelText('Series semanales de Tríceps')).toBeTruthy();
        expect(screen.getByLabelText(/^Gráfica de Brazo del /)).toBeTruthy();

        fireEvent.press(screen.getByTestId(`measure-day-${dayKey(30)}`));
        expect(mockPush).toHaveBeenCalledWith({ pathname: '/measurements/log', params: { date: dayKey(30) } });
    });

    it('compares the waist with no muscle, and draws no chart from a single value', async () => {
        mockParams = { site: 'waist' };
        useMeasurementStore.setState({ entries: [entry(2, 'waist', 84)] });
        const screen = await settle(<MeasurementScreen />);
        expect(screen.queryByLabelText(/^Gráfica/)).toBeNull();
        expect(screen.queryByLabelText(/^Series semanales/)).toBeNull();
        expect(screen.getByText(/Con una segunda medida/)).toBeTruthy();
    });
});

describe('LogMeasurementsScreen', () => {
    it('saves only what was typed, with a decimal comma, and leaves', async () => {
        const screen = await settle(<LogMeasurementsScreen />);
        expect(screen.getByTestId('measure-input-armLeft').props.placeholder).toBe('38.2');
        fireEvent.changeText(screen.getByTestId('measure-input-armLeft'), '38,5');
        expect(mockPreventRemove).toHaveBeenLastCalledWith(true);
        await act(async () => fireEvent.press(screen.getByTestId('measure-save')));
        expect(mockSaveDay).toHaveBeenCalledWith(dayKey(0), { armLeft: 38.5 });
        expect(mockPreventRemove).toHaveBeenLastCalledWith(false);
        expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it('refuses a slip of the finger and says the range', async () => {
        const screen = await settle(<LogMeasurementsScreen />);
        fireEvent.changeText(screen.getByTestId('measure-input-waist'), '840');
        await act(async () => fireEvent.press(screen.getByTestId('measure-save')));
        expect(mockSaveDay).not.toHaveBeenCalled();
        expect(screen.getByText('Cintura: ese valor no parece correcto. Entre 40 y 200 cm.')).toBeTruthy();
        expect(screen.getByText('No se ha guardado: revisa lo marcado en rojo.')).toBeTruthy();
    });

    it('says it next to the box as soon as it is left, not while typing', async () => {
        const screen = await settle(<LogMeasurementsScreen />);
        const message = 'Brazo: ese valor no parece correcto. Entre 15 y 70 cm.';
        const left = screen.getByTestId('measure-input-armLeft');
        fireEvent(left, 'focus');
        fireEvent.changeText(left, '3');
        expect(screen.queryByText(message)).toBeNull();
        fireEvent(left, 'blur');
        expect(screen.getByText(message)).toBeTruthy();
        fireEvent.changeText(left, '38');
        expect(screen.queryByText(message)).toBeNull();
    });

    it('also says it when the keyboard is closed without leaving the box', async () => {
        const listen = jest.spyOn(Keyboard, 'addListener');
        const screen = await settle(<LogMeasurementsScreen />);
        fireEvent(screen.getByTestId('measure-input-waist'), 'focus');
        fireEvent.changeText(screen.getByTestId('measure-input-waist'), '840');
        const hidden = listen.mock.calls.filter(([event]) => event === 'keyboardDidHide').map(([, listener]) => listener);
        act(() => hidden.forEach((listener) => listener({} as never)));
        expect(screen.getByText('Cintura: ese valor no parece correcto. Entre 40 y 200 cm.')).toBeTruthy();
        listen.mockRestore();
    });

    it('corrects an earlier day; an emptied box deletes its value', async () => {
        mockParams = { date: dayKey(30) };
        const screen = await settle(<LogMeasurementsScreen />);
        expect(screen.getByTestId('measure-input-armRight').props.value).toBe('37.4');
        fireEvent.changeText(screen.getByTestId('measure-input-armRight'), '');
        await act(async () => fireEvent.press(screen.getByTestId('measure-save')));
        expect(mockSaveDay).toHaveBeenCalledWith(dayKey(30), { armRight: null });
    });

    it('stores centimetres when inches are typed', async () => {
        useUserStore.setState((state) => ({ profile: { ...state.profile, units: 'imperial' } }));
        const screen = await settle(<LogMeasurementsScreen />);
        fireEvent.changeText(screen.getByTestId('measure-input-waist'), '33');
        await act(async () => fireEvent.press(screen.getByTestId('measure-save')));
        expect(mockSaveDay.mock.calls[0][1].waist).toBeCloseTo(83.82);
    });

    it('lets go of the field when the app is left, keeping what was typed', async () => {
        const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
        const screen = await settle(<LogMeasurementsScreen />);
        fireEvent.changeText(screen.getByTestId('measure-input-waist'), '83');
        const listeners = (AppState.addEventListener as jest.Mock).mock.calls.filter(([event]) => event === 'change').map(([, listener]) => listener);
        act(() => listeners.forEach((listener) => listener('background')));
        expect(dismiss).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('measure-input-waist').props.value).toBe('83');
        dismiss.mockRestore();
    });

    it('opens the guide of one measurement at a time', async () => {
        const screen = await settle(<LogMeasurementsScreen />);
        fireEvent.press(screen.getByTestId('measure-guide-arm'));
        expect(screen.getByText(/^Contraído: codo doblado a 90°/)).toBeTruthy();
        fireEvent.press(screen.getByTestId('measure-guide-waist'));
        expect(screen.queryByText(/^Contraído/)).toBeNull();
    });
});
