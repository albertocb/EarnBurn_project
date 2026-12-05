const test = require('node:test');
const assert = require('node:assert/strict');
const { installAppMocks } = require('./helpers/sqlite');

installAppMocks();

const { exercises } = require('../.tmp-test/data/exercises.js');
const { exerciseIconIds, getExerciseIcon, getWarmupFigure } = require('../.tmp-test/data/exerciseIcons.js');

test('every catalog exercise has a pictogram and every pictogram has an exercise', () => {
  const catalogIds = exercises.map((exercise) => exercise.id).sort();
  assert.deepEqual([...exerciseIconIds].sort(), catalogIds);
});

test('unknown exercises have no pictogram so the UI falls back to the group icon', () => {
  assert.equal(getExerciseIcon('custom-123'), undefined);
});

test('pictograms are well formed and fit their square viewBox', () => {
  for (const { id, name } of exercises) {
    const icon = getExerciseIcon(id);
    const [minX, minY, width, height] = icon.viewBox;
    assert.equal(width, height, `${name}: viewBox is not square`);
    assert.ok(icon.shapes.some((shape) => shape.layer === 'body'), `${name}: no athlete`);

    const inside = (x, y, pad) => {
      assert.ok(Number.isFinite(x) && Number.isFinite(y), `${name}: non-finite point`);
      assert.ok(x - pad >= minX - 0.01 && x + pad <= minX + width + 0.01, `${name}: x=${x} outside viewBox`);
      assert.ok(y - pad >= minY - 0.01 && y + pad <= minY + height + 0.01, `${name}: y=${y} outside viewBox`);
    };
    for (const shape of icon.shapes) {
      if (shape.kind === 'path') {
        assert.ok(shape.points.length >= 2, `${name}: path with one point`);
        shape.points.forEach(([x, y]) => inside(x, y, shape.width / 2));
      } else if (shape.kind === 'circle') {
        inside(shape.center[0], shape.center[1], shape.r + shape.width / 2);
      } else {
        inside(shape.center[0] - shape.rx, shape.center[1] - shape.ry, shape.width / 2);
        inside(shape.center[0] + shape.rx, shape.center[1] + shape.ry, shape.width / 2);
      }
    }
  }
});

test('the warm-up athlete stands inside the flame of the warm-up icon', () => {
  const shapes = getWarmupFigure();
  // Flame drawn in src/components/WarmupIcon.tsx: x 3.5–44.5, y -4–46.5.
  const flame = { minX: 3.5, maxX: 44.5, minY: -4, maxY: 46.5 };

  assert.equal(shapes.filter((shape) => shape.kind === 'circle').length, 1, 'one head');
  // Torso, shoulder line, two arms, two legs.
  assert.equal(shapes.filter((shape) => shape.kind === 'path').length, 6);
  for (const shape of shapes) {
    const points = shape.kind === 'path' ? shape.points : [shape.center];
    for (const [x, y] of points) {
      assert.ok(x > flame.minX && x < flame.maxX, `x=${x} outside the flame`);
      assert.ok(y > flame.minY && y < flame.maxY, `y=${y} outside the flame`);
    }
  }
});
