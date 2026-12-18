import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Linking } from 'react-native';
import { useSettingsStore } from '../../src/store/settingsStore';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.8' } } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));

const mockFetchLatest = jest.fn();
jest.mock('../../src/services/updateCheck', () => ({
    ...jest.requireActual('../../src/services/updateCheck'),
    fetchLatestRelease: () => mockFetchLatest(),
}));

import { UpdateBanner, UpdateSettings } from '../../src/components/UpdateNotice';
import { useUpdateStore } from '../../src/store/updateStore';

const release = (version: string) => ({
    version,
    notes: ['Check for updates from the app'],
    downloadUrl: `https://github.com/albertocb/EarnBurn_project/releases/download/v${version}/earnburn-${version}.apk`,
    pageUrl: `https://github.com/albertocb/EarnBurn_project/releases/tag/v${version}`,
});

describe('update notice', () => {
    beforeEach(() => {
        mockFetchLatest.mockReset();
        useSettingsStore.setState({ language: 'es' });
        useUpdateStore.setState({ latest: null, lastCheckedAt: null, dismissedVersion: null, status: 'idle' });
    });

    it('shows nothing on the Plan tab when this build is the newest', () => {
        useUpdateStore.setState({ latest: release('1.0.8') });
        const screen = render(<UpdateBanner />);
        expect(screen.queryByText(/Hay una actualización/)).toBeNull();
    });

    it('offers a newer version with its notes and opens the APK', () => {
        const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
        useUpdateStore.setState({ latest: release('1.0.9') });
        const screen = render(<UpdateBanner />);

        expect(screen.getByText('Hay una actualización: v1.0.9')).toBeTruthy();
        expect(screen.getByText('• Check for updates from the app')).toBeTruthy();
        fireEvent.press(screen.getByText('Descargar'));
        expect(openURL).toHaveBeenCalledWith(release('1.0.9').downloadUrl);
    });

    it('stays closed for that version once dismissed, and comes back for the next one', () => {
        useUpdateStore.setState({ latest: release('1.0.9') });
        const screen = render(<UpdateBanner />);
        fireEvent.press(screen.getByLabelText('Ocultar este aviso'));
        expect(screen.queryByText(/Hay una actualización/)).toBeNull();

        act(() => useUpdateStore.setState({ latest: release('1.0.10') }));
        expect(screen.getByText('Hay una actualización: v1.0.10')).toBeTruthy();
    });

    it('checks on demand in Profile and says when the app is up to date', async () => {
        mockFetchLatest.mockResolvedValue(release('1.0.8'));
        const screen = render(<UpdateSettings />);
        expect(screen.getByText('Versión 1.0.8')).toBeTruthy();

        fireEvent.press(screen.getByText('Buscar actualizaciones'));
        await waitFor(() => expect(screen.getByText('Tienes la última versión.')).toBeTruthy());
        expect(useUpdateStore.getState().lastCheckedAt).not.toBeNull();
    });

    it('shows the new version in Profile when the check finds one', async () => {
        mockFetchLatest.mockResolvedValue(release('1.1.0'));
        const screen = render(<UpdateSettings />);
        fireEvent.press(screen.getByText('Buscar actualizaciones'));
        await waitFor(() => expect(screen.getByText('Hay una actualización: v1.1.0')).toBeTruthy());
        expect(screen.getByText('Descargar')).toBeTruthy();
    });

    it('says so when GitHub cannot be reached, and does not count it as a check', async () => {
        mockFetchLatest.mockRejectedValue(new Error('offline'));
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const screen = render(<UpdateSettings />);
        fireEvent.press(screen.getByText('Buscar actualizaciones'));
        await waitFor(() => expect(screen.getByText(/No se ha podido conectar con GitHub/)).toBeTruthy());
        expect(useUpdateStore.getState().lastCheckedAt).toBeNull();
    });

    it('checks automatically only once a day', async () => {
        mockFetchLatest.mockResolvedValue(release('1.0.9'));
        await useUpdateStore.getState().checkIfDue();
        await useUpdateStore.getState().checkIfDue();
        expect(mockFetchLatest).toHaveBeenCalledTimes(1);
    });
});
