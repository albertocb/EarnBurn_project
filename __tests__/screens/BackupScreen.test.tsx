import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { useBackupStore } from '../../src/store/backupStore';
import { useSettingsStore } from '../../src/store/settingsStore';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }: { children?: React.ReactNode }) => children ?? null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

const FOLDER = 'content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FEarnBurn';
const mockPickDirectory = jest.fn();
jest.mock('expo-file-system', () => ({ Directory: { pickDirectoryAsync: (...args: unknown[]) => mockPickDirectory(...args) } }));

const mockExport = jest.fn();
const mockPickBackup = jest.fn();
const mockRestore = jest.fn();
jest.mock('../../src/services/backupService', () => ({
    autoBackupWriter: { write: (_folder: string, name: string) => `${_folder}/${name}`, remove: jest.fn(), changes: () => 0 },
    closeBackup: jest.fn(),
    exportBackupToFolder: (...args: unknown[]) => mockExport(...args),
    isPickerCancelled: (e: Error) => /cancel/i.test(e?.message ?? ''),
    pickBackup: () => mockPickBackup(),
    restoreBackup: (...args: unknown[]) => mockRestore(...args),
    shareBackup: jest.fn(),
}));
jest.mock('../../src/repositories/measurementRepository', () => ({ measurementRepository: { getAll: jest.fn().mockResolvedValue([]) } }));
jest.mock('../../src/store/programStore', () => ({
    useProgramStore: { getState: () => ({ reset: jest.fn(), init: jest.fn().mockResolvedValue(undefined) }) },
}));
jest.mock('../../src/store/userStore', () => ({
    useUserStore: { getState: () => ({ reset: jest.fn(), init: jest.fn().mockResolvedValue(undefined) }) },
}));

import BackupScreen from '../../app/backup';
import { BackupError } from '../../src/db/backupData';
import * as dialog from '../../src/store/dialogStore';
import * as notices from '../../src/store/noticeStore';

describe('BackupScreen', () => {
    beforeEach(() => {
        useSettingsStore.setState({ language: 'es' });
        useBackupStore.setState({ autoEnabled: false, folderUri: null, lastExportFolderUri: null, autoFiles: [], lastAutoAt: null, lastAutoFailed: false });
        jest.clearAllMocks();
    });

    it('exports to the folder picked and remembers it', async () => {
        mockExport.mockResolvedValue({ folderUri: FOLDER, fileName: 'earnburn-2026-12-18-0905.earnburn' });
        const alert = jest.spyOn(notices, 'showNotice').mockImplementation(() => {});
        const screen = render(<BackupScreen />);

        await act(async () => fireEvent.press(screen.getByTestId('backup-export')));
        expect(alert).toHaveBeenCalledWith('Copia guardada', 'earnburn-2026-12-18-0905.earnburn en Documents/EarnBurn.');
        expect(useBackupStore.getState().lastExportFolderUri).toBe(FOLDER);
    });

    it('turns the daily backup on in a picked folder and writes today\'s copy', async () => {
        mockPickDirectory.mockResolvedValue({ uri: FOLDER });
        const screen = render(<BackupScreen />);

        await act(async () => fireEvent(screen.getByTestId('backup-auto'), 'valueChange', true));
        await waitFor(() => expect(screen.getByTestId('backup-folder')).toHaveTextContent('Carpeta: Documents/EarnBurn'));
        expect(useBackupStore.getState().autoEnabled).toBe(true);
        expect(useBackupStore.getState().autoFiles).toHaveLength(1);
        expect(screen.getByTestId('backup-last')).toHaveTextContent(/Última copia/);
    });

    it('stays off when the folder picker is cancelled', async () => {
        mockPickDirectory.mockRejectedValue(new Error('The file picker was cancelled by the user'));
        const screen = render(<BackupScreen />);

        await act(async () => fireEvent(screen.getByTestId('backup-auto'), 'valueChange', true));
        expect(useBackupStore.getState().autoEnabled).toBe(false);
    });

    it('explains a file that is not a backup', async () => {
        mockPickBackup.mockRejectedValue(new BackupError('notBackup', 'nope'));
        const alert = jest.spyOn(dialog, 'showDialog').mockImplementation(() => {});
        const screen = render(<BackupScreen />);

        await act(async () => fireEvent.press(screen.getByTestId('backup-restore')));
        expect(alert).toHaveBeenCalledWith('No se pudo restaurar', 'Ese archivo no es una copia de EarnBurn.', undefined, { tone: 'warning' });
        expect(mockRestore).not.toHaveBeenCalled();
    });

    it('restores only after confirming', async () => {
        const picked = { info: { appVersion: '1.0.9', createdAt: '2026-12-18T09:00:00.000Z', settings: {}, format: 1, lastMigrationAt: 1 } };
        mockPickBackup.mockResolvedValue(picked);
        mockRestore.mockResolvedValue(undefined);
        const alert = jest.spyOn(dialog, 'showDialog').mockImplementation(() => {});
        const notice = jest.spyOn(notices, 'showNotice').mockImplementation(() => {});
        const screen = render(<BackupScreen />);

        await act(async () => fireEvent.press(screen.getByTestId('backup-restore')));
        const [title, message, buttons] = alert.mock.calls[0];
        expect(title).toBe('¿Restaurar esta copia?');
        expect(message).toContain('versión 1.0.9');
        expect(mockRestore).not.toHaveBeenCalled();

        await act(async () => {
            await buttons?.find((button) => button.text === 'Restaurar')?.onPress?.();
        });
        expect(mockRestore).toHaveBeenCalledWith(picked);
        expect(notice).toHaveBeenLastCalledWith('Copia restaurada', 'Tus datos ya son los de la copia.');
    });
});
