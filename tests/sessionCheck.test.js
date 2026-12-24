const test = require('node:test');
const assert = require('node:assert/strict');
const {
  activeElapsedMs,
  askAtMs,
  countTicked,
  DEFAULT_SESSION_MS,
  sessionCheckPhase,
  usualSessionMs,
} = require('../.tmp-test/training/sessionCheck.js');
const { formatHoursMinutes } = require('../.tmp-test/training/sessionClock.js');

const MIN = 60_000;
const START = 1_800_000_000_000;
const at = (minutes) => START + minutes * MIN;
const clock = (lastActivity, rest = {}) => ({
  isRunning: true,
  startedAtMs: START,
  accumulatedMs: 0,
  lastActivityAtMs: at(lastActivity),
  stillTraining: false,
  ...rest,
});
const HOUR = 60 * MIN;

test('the usual length is the median of the sessions saved, an hour until there are three', () => {
  const sessions = (...minutes) => minutes.map((durationMin) => ({ durationMin }));
  assert.equal(usualSessionMs([]), DEFAULT_SESSION_MS);
  assert.equal(usualSessionMs(sessions(40, 42)), DEFAULT_SESSION_MS);
  assert.equal(usualSessionMs(sessions(50, 70, 55)), 55 * MIN);
  // Clocks forgotten for hours, sessions opened and closed, and unknown lengths do not count.
  assert.equal(usualSessionMs(sessions(50, 70, 55, 9000, 2, null)), 55 * MIN);
});

test('asks past the usual length plus 15 min, only after 15 min idle', () => {
  // Left at minute 40: not before 75, however idle.
  assert.equal(askAtMs(clock(40), HOUR), at(75));
  assert.equal(sessionCheckPhase(clock(40), HOUR, at(74.9)), 'none');
  assert.equal(sessionCheckPhase(clock(40), HOUR, at(75)), 'ask');
  // Still ticking sets at minute 74: 15 min after the last one.
  assert.equal(askAtMs(clock(74), HOUR), at(89));
});

test('without an answer it pauses 15 min later, however late the app opens', () => {
  assert.equal(sessionCheckPhase(clock(70), HOUR, at(99.9)), 'ask');
  assert.equal(sessionCheckPhase(clock(70), HOUR, at(100)), 'pause');
  assert.equal(sessionCheckPhase(clock(70), HOUR, at(10_000)), 'pause');
  assert.equal(activeElapsedMs(clock(70), at(10_000)), 70 * MIN);
});

test('once still training, it asks again after 25 min idle', () => {
  assert.equal(askAtMs(clock(90, { stillTraining: true }), HOUR), at(115));
});

test('time already on the clock before a pause counts, and a stopped clock is never asked about', () => {
  const resumed = clock(5, { accumulatedMs: 50 * MIN });
  assert.equal(askAtMs(resumed, HOUR), at(25));
  assert.equal(activeElapsedMs(resumed, at(60)), 55 * MIN);
  assert.equal(sessionCheckPhase(clock(5, { isRunning: false, startedAtMs: null, accumulatedMs: 90 * MIN }), HOUR, at(500)), 'none');
  assert.equal(askAtMs(clock(0, { lastActivityAtMs: null }), HOUR), null);
});

test('sets and mini-sets ticked are counted', () => {
  assert.equal(countTicked({ a: [{ completed: true, minis: ['5', '4'] }, { completed: false }], b: [{ completed: true }] }), 4);
});

test('a length in hours and minutes', () => {
  assert.equal(formatHoursMinutes(48 * MIN + 59_000), '48 min');
  assert.equal(formatHoursMinutes(65 * MIN), '1 h 05 min');
});
