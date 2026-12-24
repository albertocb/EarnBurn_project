import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));

import { NoticeHost } from '../../src/components/NoticeHost';
import { showNotice, useNoticeStore } from '../../src/store/noticeStore';

describe('NoticeHost', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        useNoticeStore.setState({ notice: null });
    });
    afterEach(() => jest.useRealTimers());

    it('goes away on its own, and a newer one replaces it with its own time', () => {
        const screen = render(<NoticeHost />);
        act(() => showNotice('First'));
        act(() => jest.advanceTimersByTime(3000));
        act(() => showNotice('Second', 'Details'));
        expect(screen.queryByText('First')).toBeNull();

        act(() => jest.advanceTimersByTime(3000));
        expect(screen.getByText('Details')).toBeTruthy();
        act(() => jest.advanceTimersByTime(1000));
        expect(screen.queryByTestId('notice')).toBeNull();
    });

    it('closes on a tap', () => {
        const screen = render(<NoticeHost />);
        act(() => showNotice('Saved'));
        fireEvent.press(screen.getByTestId('notice'));
        expect(screen.queryByTestId('notice')).toBeNull();
    });
});
