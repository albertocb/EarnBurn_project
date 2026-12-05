import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { HoldButton } from '../../src/components/common/HoldButton';

jest.mock('expo-haptics', () => ({
    notificationAsync: jest.fn(() => Promise.resolve()),
    NotificationFeedbackType: { Warning: 'warning' },
}));

describe('HoldButton', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const setup = () => {
        const onConfirm = jest.fn();
        const screen = render(<HoldButton title="Hold to Reset Database" onConfirm={onConfirm} testID="hold" />);
        return { onConfirm, ...screen };
    };

    it('does nothing on a tap, and explains that it has to be held', () => {
        const { onConfirm, getByTestId, queryByTestId } = setup();
        expect(queryByTestId('hold-hint')).toBeNull();

        fireEvent(getByTestId('hold'), 'pressIn');
        fireEvent(getByTestId('hold'), 'pressOut');
        act(() => jest.advanceTimersByTime(5000));

        expect(onConfirm).not.toHaveBeenCalled();
        expect(getByTestId('hold-hint')).toBeTruthy();
    });

    it('cancels when released just before the time is up', () => {
        const { onConfirm, getByTestId } = setup();

        fireEvent(getByTestId('hold'), 'pressIn');
        act(() => jest.advanceTimersByTime(1900));
        fireEvent(getByTestId('hold'), 'pressOut');
        act(() => jest.advanceTimersByTime(5000));

        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('confirms once after being held for two seconds', () => {
        const { onConfirm, getByTestId, getByText } = setup();

        fireEvent(getByTestId('hold'), 'pressIn');
        expect(getByText('Keep holding…')).toBeTruthy();
        act(() => jest.advanceTimersByTime(1999));
        expect(onConfirm).not.toHaveBeenCalled();

        act(() => jest.advanceTimersByTime(1));
        expect(onConfirm).toHaveBeenCalledTimes(1);

        // Letting go afterwards neither fires again nor shows the hint.
        fireEvent(getByTestId('hold'), 'pressOut');
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(getByText('Hold to Reset Database')).toBeTruthy();
    });

    it('speaks the language chosen in settings', () => {
        const { useSettingsStore } = require('../../src/store/settingsStore');
        act(() => useSettingsStore.getState().setLanguage('es'));
        const { getByTestId, getByText } = setup();

        fireEvent(getByTestId('hold'), 'pressIn');
        expect(getByText('Sigue pulsando…')).toBeTruthy();
        fireEvent(getByTestId('hold'), 'pressOut');
        expect(getByText('Mantén pulsado el botón 2 segundos.')).toBeTruthy();
    });

    it('lets screen readers confirm through their long-press action', () => {
        const { onConfirm, getByTestId } = setup();
        fireEvent(getByTestId('hold'), 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });
});
