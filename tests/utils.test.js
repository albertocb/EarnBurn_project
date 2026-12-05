process.env.TZ = 'Europe/Madrid';

const test = require('node:test');
const assert = require('node:assert/strict');
const { formatDayMonth, parseLocalDay, startOfWeekKey, toLocalDayKey } = require('../.tmp-test/utils/date.js');
const { formatDecimal, parseDecimal, parseWholeNumber } = require('../.tmp-test/utils/number.js');
const { displayToCm, displayToKg, formatHeight, formatWeight, heightUnit, weightUnit } = require('../.tmp-test/utils/units.js');

test('parseDecimal accepts a comma or a point as the decimal mark', () => {
  assert.equal(parseDecimal('72,5'), 72.5);
  assert.equal(parseDecimal('72.5'), 72.5);
  assert.equal(parseDecimal(' 80 '), 80);
  assert.equal(parseDecimal('72.'), 72);
  assert.equal(parseDecimal('.5'), 0.5);
  assert.equal(parseDecimal('0'), 0);
});

test('parseDecimal rejects anything that is not a plain number', () => {
  for (const text of ['', ' ', '.', ',', '-5', '1,2,3', '1.2.3', '7e2', 'abc', '12kg', 'Infinity']) {
    assert.equal(parseDecimal(text), null, `"${text}"`);
  }
});

test('parseWholeNumber accepts digits only', () => {
  assert.equal(parseWholeNumber('8'), 8);
  assert.equal(parseWholeNumber(' 12 '), 12);
  assert.equal(parseWholeNumber('0'), 0);
  for (const text of ['', '8.5', '8,5', '-3', 'ten', '1e3']) {
    assert.equal(parseWholeNumber(text), null, `"${text}"`);
  }
});

test('formatDecimal keeps at most one decimal', () => {
  assert.equal(formatDecimal(72.5), '72.5');
  assert.equal(formatDecimal(70), '70');
  assert.equal(formatDecimal(72.46), '72.5');
  assert.equal(formatDecimal(102.0583), '102.1');
});

test('local day keys do not shift with the UTC date', () => {
  // 00:30 on 11 January in Madrid is still 10 January in UTC.
  const justAfterMidnight = new Date('2026-01-10T23:30:00.000Z');
  assert.equal(toLocalDayKey(justAfterMidnight), '2026-01-11');
  assert.equal(toLocalDayKey(parseLocalDay('2026-01-11')), '2026-01-11');
  assert.equal(parseLocalDay('2026-01-11').getHours(), 0);
  assert.equal(formatDayMonth('2026-01-05'), '5/1');
});

test('weeks start on Monday', () => {
  assert.equal(startOfWeekKey(parseLocalDay('2026-01-05')), '2026-01-05'); // Monday
  assert.equal(startOfWeekKey(parseLocalDay('2026-01-08')), '2026-01-05'); // Thursday
  assert.equal(startOfWeekKey(parseLocalDay('2026-01-11')), '2026-01-05'); // Sunday
  assert.equal(startOfWeekKey(parseLocalDay('2026-01-12')), '2026-01-12'); // next Monday
  assert.equal(startOfWeekKey(parseLocalDay('2026-03-01')), '2026-02-23'); // across a month
});

test('metric values pass through unchanged', () => {
  assert.equal(weightUnit('metric'), 'kg');
  assert.equal(heightUnit('metric'), 'cm');
  assert.equal(formatWeight(82.5, 'metric'), '82.5');
  assert.equal(displayToKg(82.5, 'metric'), 82.5);
  assert.equal(formatHeight(175, 'metric'), '175');
});

test('imperial values convert at the edge and survive a round trip', () => {
  assert.equal(weightUnit('imperial'), 'lb');
  assert.equal(heightUnit('imperial'), 'in');
  assert.equal(formatWeight(100, 'imperial'), '220.5');
  assert.equal(formatHeight(177.8, 'imperial'), '70');

  for (const pounds of [45, 135, 225, 132.5, 405]) {
    assert.equal(formatWeight(displayToKg(pounds, 'imperial'), 'imperial'), String(pounds));
  }
  assert.equal(formatHeight(displayToCm(70, 'imperial'), 'imperial'), '70');
});
