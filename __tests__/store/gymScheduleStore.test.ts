import { useGymScheduleStore } from '../../src/store/gymScheduleStore';

/** What a schedule saved before `daysChosen` existed becomes when read. */
const read = (saved: object) =>
    useGymScheduleStore.persist.getOptions().merge!(saved, useGymScheduleStore.getInitialState());

describe('gymScheduleStore', () => {
    it('takes other days than the default ones as chosen', () => {
        expect(read({ enabled: false, weekdays: [2, 4] }).daysChosen).toBe(true);
        expect(read({ enabled: false, weekdays: [1, 3, 5] }).daysChosen).toBe(false);
        expect(read({ enabled: false, weekdays: [1, 3, 5], daysChosen: true }).daysChosen).toBe(true);
    });

    it('keeps a saved start time and durations over the defaults', () => {
        const saved = { enabled: true, weekdays: [2, 4], sessionStart: 600, travelMinutes: 25, prepMinutes: 35 };
        expect(read(saved)).toMatchObject(saved);
    });
});
