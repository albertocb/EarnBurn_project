const assert = require('node:assert/strict');
const test = require('node:test');

const { firstShare, mergeReadings } = require('../.tmp-test/training/sharedBody.js');

const at = (day, hour = 12) => new Date(2026, 11, day, hour).toISOString();
const PROFILE = { name: 'A', age: 30, height: 180, weight: 80, bodyFat: 18, units: 'metric', sex: null };
const merge = (input) => mergeReadings({
    pending: {}, profile: PROFILE, history: [], ...input,
    readings: { weight: [], bodyFat: [], ...input.readings },
});

test('the newest reading becomes the current weight, and the last of each day goes to the history', () => {
    const { profile, entries } = merge({
        readings: { weight: [{ at: at(21, 21), value: 81 }, { at: at(20), value: 82 }, { at: at(21, 8), value: 81.5 }] },
    });
    assert.deepEqual(profile, { weight: 81 });
    assert.deepEqual(entries, [
        { date: '2026-12-20', weight: 82, bodyFat: 0 },
        { date: '2026-12-21', weight: 81, bodyFat: 0 },
    ]);
});

test('merging what is already here changes nothing, rounding of units included', () => {
    const history = [{ date: '2026-12-21', weight: 80, bodyFat: 18 }];
    assert.deepEqual(
        merge({ history, readings: { weight: [{ at: at(21), value: 80.004 }], bodyFat: [{ at: at(21), value: 18 }] } }),
        { profile: {}, entries: [] }
    );
});

test('a value typed here and not written yet competes by its time', () => {
    const readings = { weight: [{ at: at(21, 9), value: 81 }] };
    assert.deepEqual(merge({ readings, pending: { weight: { at: at(21, 10), value: 80 } } }).profile, {});
    assert.deepEqual(merge({ readings, pending: { weight: { at: at(21, 8), value: 80 } } }).profile, { weight: 81 });
});

test('a day with one value keeps the other from its entry, or from the entry before', () => {
    const history = [
        { date: '2026-12-21', weight: 79, bodyFat: 16 },
        { date: '2026-12-19', weight: 81, bodyFat: 17 },
    ];
    const { entries } = merge({
        history,
        readings: { weight: [{ at: at(20), value: 80.5 }], bodyFat: [{ at: at(21), value: 15 }] },
    });
    assert.deepEqual(entries, [
        { date: '2026-12-20', weight: 80.5, bodyFat: 17 },
        { date: '2026-12-21', weight: 79, bodyFat: 15 },
    ]);
});

test('a day before the whole history does not take a value measured later', () => {
    const history = [{ date: '2026-12-21', weight: 80, bodyFat: 18 }];
    const readings = { weight: [{ at: at(19), value: 79 }], bodyFat: [{ at: at(18), value: 19 }] };
    assert.deepEqual(merge({ history, readings: { weight: readings.weight } }).entries, [
        { date: '2026-12-19', weight: 79, bodyFat: 0 },
    ]);
    assert.deepEqual(merge({ history, readings: { bodyFat: readings.bodyFat } }).entries, []);
});

test('of two readings at the same moment, the one corrected last counts', () => {
    const { profile } = merge({
        readings: { weight: [
            { at: at(21), value: 90, modifiedAt: at(21, 13) },
            { at: at(21), value: 81, modifiedAt: at(21, 14) },
        ] },
    });
    assert.deepEqual(profile, { weight: 81 });
});

test('impossible values are ignored', () => {
    assert.deepEqual(
        merge({ readings: { weight: [{ at: at(21), value: 0 }, { at: 'x', value: 80 }], bodyFat: [{ at: at(21), value: 0 }] } }),
        { profile: {}, entries: [] }
    );
});

test('the first share is the last entry, at the start of its day, without the example values', () => {
    const example = { weight: 75, bodyFat: 15 };
    const history = [
        { date: '2026-12-21', weight: 80, bodyFat: 15 },
        { date: '2026-12-10', weight: 82, bodyFat: 20 },
    ];
    assert.deepEqual(firstShare(history, example), { weight: { at: at(21, 0), value: 80 } });
    assert.deepEqual(firstShare([], example), {});
});
