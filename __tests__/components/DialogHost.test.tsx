import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { DialogHost } from '../../src/components/DialogHost';
import { showDialog, useDialogStore } from '../../src/store/dialogStore';

describe('DialogHost', () => {
    beforeEach(() => useDialogStore.setState({ queue: [] }));

    it('shows one dialog at a time, and the next once it is answered', () => {
        const onDelete = jest.fn(() => showDialog('Done'));
        const screen = render(<DialogHost />);
        act(() => {
            showDialog('Delete?', 'For good.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: onDelete },
            ]);
            showDialog('Second');
        });
        expect(screen.getByText('For good.')).toBeTruthy();
        expect(screen.queryByText('Second')).toBeNull();

        fireEvent.press(screen.getByText('Delete'));
        expect(onDelete).toHaveBeenCalledTimes(1);
        expect(screen.getByText('Second')).toBeTruthy();

        fireEvent.press(screen.getByText('OK'));
        fireEvent.press(screen.getByText('OK'));
        expect(screen.queryByTestId('dialog')).toBeNull();
    });

    it('asks only once when the same dialog is requested twice', () => {
        const screen = render(<DialogHost />);
        act(() => {
            showDialog('Same', 'Message');
            showDialog('Same', 'Message');
        });
        fireEvent.press(screen.getByText('OK'));
        expect(screen.queryByTestId('dialog')).toBeNull();

        // Once answered, it can be asked again.
        act(() => showDialog('Same', 'Message'));
        expect(screen.getByText('Same')).toBeTruthy();
    });

    it('closes on a tap outside only when cancelable', () => {
        const onDismiss = jest.fn();
        const screen = render(<DialogHost />);
        act(() => showDialog('Fixed'));
        fireEvent.press(screen.getByTestId('dialog-backdrop', { includeHiddenElements: true }));
        expect(screen.getByText('Fixed')).toBeTruthy();
        fireEvent.press(screen.getByText('OK'));

        act(() => showDialog('Loose', undefined, [{ text: 'Cancel', style: 'cancel' }], { cancelable: true, onDismiss }));
        fireEvent.press(screen.getByTestId('dialog-backdrop', { includeHiddenElements: true }));
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('dialog')).toBeNull();
    });
});
