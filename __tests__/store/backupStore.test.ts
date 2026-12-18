import { AutoBackupWriter, resetBackupRun, useBackupStore } from '../../src/store/backupStore';

const FOLDER = 'content://docs/tree/primary%3ADocuments%2FEarnBurn';

function makeWriter(changes = 0) {
    const written: string[] = [];
    const removed: string[] = [];
    let counter = changes;
    const writer: AutoBackupWriter = {
        write: (_folder, name) => {
            written.push(name);
            return `${FOLDER}/${name}`;
        },
        remove: (uri) => {
            removed.push(uri);
        },
        changes: () => counter,
    };
    return { writer, written, removed, touch: () => (counter += 1) };
}

const at = (day: number, hour = 10) => new Date(2026, 11, day, hour);

describe('backupStore automatic backups', () => {
    beforeEach(() => {
        resetBackupRun();
        useBackupStore.setState({ autoEnabled: false, folderUri: null, autoFiles: [], lastAutoAt: null, lastAutoFailed: false });
    });

    it('does nothing until it is turned on with a folder', () => {
        const { writer, written } = makeWriter();
        expect(useBackupStore.getState().runAutoIfDue(writer, at(18))).toBe(false);
        useBackupStore.getState().setAuto(true);
        expect(useBackupStore.getState().autoEnabled).toBe(false);
        expect(written).toEqual([]);
    });

    it('writes once a day, again after changes, and keeps seven', () => {
        useBackupStore.getState().setAuto(true, FOLDER);
        const { writer, written, removed, touch } = makeWriter();

        expect(useBackupStore.getState().runAutoIfDue(writer, at(10))).toBe(true);
        expect(useBackupStore.getState().runAutoIfDue(writer, at(10, 12))).toBe(false);
        touch();
        expect(useBackupStore.getState().runAutoIfDue(writer, at(10, 20))).toBe(true);
        // The second copy of the day replaces the first.
        expect(removed).toEqual([`${FOLDER}/earnburn-auto-2026-12-10.earnburn`]);

        for (let day = 11; day <= 17; day += 1) useBackupStore.getState().runAutoIfDue(writer, at(day));
        const files = useBackupStore.getState().autoFiles;
        expect(files.map((file) => file.day)).toEqual([
            '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17',
        ]);
        expect(removed).toContain(`${FOLDER}/earnburn-auto-2026-12-10.earnburn`);
        expect(written).toHaveLength(9);
    });

    it('a new run that finds today\'s copy writes again only after changes', () => {
        useBackupStore.getState().setAuto(true, FOLDER);
        const first = makeWriter(3);
        useBackupStore.getState().runAutoIfDue(first.writer, at(18, 8));

        resetBackupRun();
        const second = makeWriter(40);
        expect(useBackupStore.getState().runAutoIfDue(second.writer, at(18, 12))).toBe(false);
        second.touch();
        expect(useBackupStore.getState().runAutoIfDue(second.writer, at(18, 13))).toBe(true);
    });

    it('records a failure and retries later', () => {
        useBackupStore.getState().setAuto(true, FOLDER);
        const failing: AutoBackupWriter = {
            write: () => {
                throw new Error('folder gone');
            },
            remove: () => {},
            changes: () => 0,
        };
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        expect(useBackupStore.getState().runAutoIfDue(failing, at(18))).toBe(false);
        warn.mockRestore();
        expect(useBackupStore.getState().lastAutoFailed).toBe(true);

        const { writer } = makeWriter();
        expect(useBackupStore.getState().runAutoIfDue(writer, at(18, 11))).toBe(true);
        expect(useBackupStore.getState().lastAutoFailed).toBe(false);
    });
});
