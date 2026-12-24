type Task = (body: { data: unknown; error: null }) => Promise<void>;
let mockTask: Task;
jest.mock('expo-task-manager', () => ({ defineTask: (_name: string, task: Task) => { mockTask = task; } }));
jest.mock('expo-notifications', () => ({ registerTaskAsync: () => Promise.resolve(null) }));
const mockAnswer = jest.fn();
const mockSync = jest.fn(() => Promise.resolve());
jest.mock('../../src/services/sessionCheckService', () => ({
    answerSessionCheck: (...args: unknown[]) => mockAnswer(...args),
    syncSessionCheck: () => mockSync(),
}));

import '../../src/services/sessionCheckTask';

const run = (identifier: string, content: object) =>
    mockTask({ data: { actionIdentifier: 'still', notification: { request: { identifier, content } } }, error: null });

describe('sessionCheckTask', () => {
    beforeEach(() => jest.clearAllMocks());

    it('applies an answer, with its data as an object or as text', async () => {
        await run('session-check', { data: { askedAbout: 5 } });
        await run('session-check', { dataString: '{"askedAbout":5}' });
        expect(mockAnswer.mock.calls).toEqual([['still', 5], ['still', 5]]);
        expect(mockSync).toHaveBeenCalledTimes(2);
    });

    it('leaves other notifications alone', async () => {
        await run('gym-2026-12-24', {});
        await mockTask({ data: { notification: null, data: {} }, error: null });
        expect(mockAnswer).not.toHaveBeenCalled();
    });
});
