/**
 * Pictogram for every exercise in the catalog: a stick figure posed with
 * angles plus the equipment it uses. Pure data, no React Native imports, so
 * the app renders it with react-native-svg and tests can check it in Node.
 *
 * Angles are in degrees, SVG style: 0 points right, 90 points down. Side
 * views face right. A limb angle is absolute (not relative to its parent).
 */

export type Point = [number, number];

/** `body` is the athlete (full color), `gear` the equipment (dimmed). */
export type IconLayer = 'body' | 'gear';

export type IconShape =
    | { kind: 'path'; points: Point[]; layer: IconLayer; width: number; closed?: boolean }
    | { kind: 'circle'; center: Point; r: number; layer: IconLayer; width: number; filled?: boolean }
    | { kind: 'ellipse'; center: Point; rx: number; ry: number; layer: IconLayer; width: number };

export interface ExerciseIcon {
    /** Square viewBox fitted around the drawing: [minX, minY, size, size]. */
    viewBox: [number, number, number, number];
    shapes: IconShape[];
}

export const BODY_WIDTH = 3;
export const GEAR_WIDTH = 2.2;
const CABLE_WIDTH = 1.4;
const HEAD_R = 3.6;

const LENGTH = { torso: 13, neck: 5.8, upperArm: 7, forearm: 6.5, thigh: 9.5, shin: 9.5, foot: 3.5 };

/** [upper arm, forearm, length scale]; the scale fakes foreshortening in front views. */
type Arm = [number, number] | [number, number, number];
/** [thigh, shin, foot]; the foot segment is only drawn when given. */
type Leg = [number, number] | [number, number, number];

interface Pose {
    hip?: Point;
    /** Direction from hip to shoulder. */
    torso: number;
    /** Direction from shoulder to head; defaults to the torso. */
    head?: number;
    arms: Arm[];
    legs: Leg[];
    /** Front views: half shoulder width. The first arm hangs off the left end. */
    span?: number;
}

export interface Joints {
    head: Point;
    shoulder: Point;
    hip: Point;
    elbows: Point[];
    hands: Point[];
    knees: Point[];
    feet: Point[];
}

/** A shape before it is assigned to a layer (Omit applied to each union member). */
type GearShape = IconShape extends infer S ? (S extends IconShape ? Omit<S, 'layer'> : never) : never;

type Gear = (j: Joints) => GearShape[];

interface IconDef {
    pose: Pose;
    gear?: Gear;
}

// ── Geometry ───────────────────────────────────────────────────

const rad = (deg: number) => (deg * Math.PI) / 180;

function move(from: Point, angle: number, length: number): Point {
    return [from[0] + Math.cos(rad(angle)) * length, from[1] + Math.sin(rad(angle)) * length];
}

function add(p: Point, dx: number, dy: number): Point {
    return [p[0] + dx, p[1] + dy];
}

/** Offset in the torso's frame: `along` towards the shoulder, `back` behind it. */
function alongTorso(j: Joints, along: number, back: number): Point {
    const angle = Math.atan2(j.shoulder[1] - j.hip[1], j.shoulder[0] - j.hip[0]);
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    // Facing right, "behind" is the left-hand normal of the torso direction.
    return [j.shoulder[0] + ux * along + uy * back, j.shoulder[1] + uy * along - ux * back];
}

/** Segment a→b moved sideways by `offset` (positive = right of a→b). */
function parallel(a: Point, b: Point, offset: number, extendA = 0, extendB = 0): Point[] {
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const nx = -Math.sin(angle) * offset;
    const ny = Math.cos(angle) * offset;
    return [
        [a[0] + nx - Math.cos(angle) * extendA, a[1] + ny - Math.sin(angle) * extendA],
        [b[0] + nx + Math.cos(angle) * extendB, b[1] + ny + Math.sin(angle) * extendB],
    ];
}

function buildJoints(pose: Pose): Joints {
    const hip = pose.hip ?? [24, 26];
    const shoulder = move(hip, pose.torso, LENGTH.torso);
    const head = move(shoulder, pose.head ?? pose.torso, LENGTH.neck);
    const elbows: Point[] = [];
    const hands: Point[] = [];
    pose.arms.forEach(([upper, fore, scale = 1], index) => {
        const root = armRoot(pose, shoulder, index);
        const elbow = move(root, upper, LENGTH.upperArm * scale);
        elbows.push(elbow);
        hands.push(move(elbow, fore, LENGTH.forearm * scale));
    });
    const knees: Point[] = [];
    const feet: Point[] = [];
    pose.legs.forEach(([thigh, shin, foot]) => {
        const knee = move(hip, thigh, LENGTH.thigh);
        const ankle = move(knee, shin, LENGTH.shin);
        knees.push(knee);
        feet.push(foot === undefined ? ankle : move(ankle, foot, LENGTH.foot));
    });
    return { head, shoulder, hip, elbows, hands, knees, feet };
}

function armRoot(pose: Pose, shoulder: Point, index: number): Point {
    if (!pose.span) return shoulder;
    return add(shoulder, index === 0 ? -pose.span : pose.span, 0);
}

function bodyShapes(pose: Pose, j: Joints): IconShape[] {
    const body = (points: Point[]): IconShape => ({ kind: 'path', points, layer: 'body', width: BODY_WIDTH });
    const shapes: IconShape[] = [body([j.hip, j.shoulder])];
    if (pose.span) shapes.push(body([add(j.shoulder, -pose.span, 0), add(j.shoulder, pose.span, 0)]));
    pose.arms.forEach((_, i) => shapes.push(body([armRoot(pose, j.shoulder, i), j.elbows[i], j.hands[i]])));
    pose.legs.forEach(([thigh, shin, foot], i) => {
        const points: Point[] = [j.hip, j.knees[i]];
        if (foot === undefined) points.push(j.feet[i]);
        else points.push(move(j.knees[i], shin, LENGTH.shin), j.feet[i]);
        shapes.push(body(points));
    });
    shapes.push({ kind: 'circle', center: j.head, r: HEAD_R, layer: 'body', width: 0, filled: true });
    return shapes;
}

// ── Equipment ──────────────────────────────────────────────────

const line = (...points: Point[]): GearShape => ({ kind: 'path', points, width: GEAR_WIDTH });
const thick = (...points: Point[]): GearShape => ({ kind: 'path', points, width: 3.4 });
const ring = (center: Point, r: number): GearShape => ({ kind: 'circle', center, r, width: GEAR_WIDTH });
const cable = (...points: Point[]): GearShape => ({ kind: 'path', points, width: CABLE_WIDTH });

/** A barbell seen end-on: one plate. */
const plate = (center: Point): GearShape[] => [ring(center, 4.2), { kind: 'circle', center, r: 1, width: 0, filled: true }];

/** A barbell seen from the front, centered on `center`. */
function barbell(center: Point, half = 12): GearShape[] {
    const [x, y] = center;
    return [
        line([x - half, y], [x + half, y]),
        thick([x - half + 1.5, y - 4], [x - half + 1.5, y + 4]),
        thick([x + half - 1.5, y - 4], [x + half - 1.5, y + 4]),
    ];
}

/** A dumbbell whose handle runs along `angle`. */
function dumbbell(center: Point, angle = 0): GearShape[] {
    const a = move(center, angle, 2.6);
    const b = move(center, angle + 180, 2.6);
    return [
        line(a, b),
        thick(move(a, angle + 90, 2.2), move(a, angle - 90, 2.2)),
        thick(move(b, angle + 90, 2.2), move(b, angle - 90, 2.2)),
    ];
}

function floorY(j: Joints): number {
    return Math.max(...j.feet.map((foot) => foot[1])) + BODY_WIDTH / 2 + GEAR_WIDTH / 2 + 0.2;
}

function floor(j: Joints, from?: number, to?: number): GearShape {
    const xs = j.feet.map((foot) => foot[0]);
    const y = floorY(j);
    return line([from ?? Math.min(...xs) - 8, y], [to ?? Math.max(...xs) + 8, y]);
}

/** Flat bench whose pad top sits at `top`, legs down to `ground`. */
function bench(x1: number, x2: number, top: number, ground: number): GearShape[] {
    return [line([x1, top], [x2, top]), line([x1 + 2, top], [x1 + 2, ground]), line([x2 - 2, top], [x2 - 2, ground])];
}

/** Cable from a hand to a pulley, with the pulley wheel. */
function pulley(hand: Point, wheel: Point): GearShape[] {
    return [cable(hand, wheel), ring(wheel, 1.6)];
}

/** Upright of a cable station or machine. */
const post = (x: number, top: number, bottom: number): GearShape => line([x, top], [x, bottom]);

/** Upward arrow, for shrugs and calf raises. */
const arrowUp = (center: Point): GearShape[] => [
    line(add(center, 0, 3.5), add(center, 0, -3)),
    line(add(center, -2.2, -0.8), add(center, 0, -3), add(center, 2.2, -0.8)),
];

/** Smith machine guide rail through the bar. */
const rail = (x: number, top: number, bottom: number): GearShape => ({ kind: 'path', points: [[x, top], [x, bottom]], width: 1.2 });

// ── Poses shared by several exercises ──────────────────────────

const STAND_SIDE: Leg[] = [[93, 90], [87, 90]];
const STAND_FRONT: Leg[] = [[101, 92], [79, 88]];
const SQUAT_LEGS: Leg[] = [[12, 105], [6, 110]];
const LUNGE_LEGS: Leg[] = [[15, 95], [100, 160]];
const KNEEL: Leg[] = [[95, 180]];

/** Arms holding a bar across the upper back, for any torso angle. */
function barOnBack(torso: number): Arm[] {
    return [[torso + 240, torso + 35]];
}
const backBar = (j: Joints) => alongTorso(j, 1.4, 2.2);

const squat = (torso: number): Pose => ({ torso, head: torso - 12, arms: barOnBack(torso), legs: SQUAT_LEGS });
const lunge: Pose = { torso: -88, arms: barOnBack(-88), legs: LUNGE_LEGS };
const hipThrust: Pose = { hip: [28, 27], torso: 180, head: 195, arms: [[-12, -15]], legs: [[0, 90]] };
const hipThrustBar = (j: Joints): Point => add(j.hip, 0, -4.9);
const CALF_LEGS: Leg[] = [[90, 90, 35], [90, 90, 35]];
/** Step under the toes, with the floor below it. */
const step = (j: Joints): GearShape[] => {
    const top = j.feet[0][1] + 2.6;
    return [
        line([j.feet[0][0] - 2, top], [j.feet[0][0] + 7, top], [j.feet[0][0] + 7, top + 4]),
        line([j.feet[0][0] - 12, top + 4], [j.feet[0][0] + 12, top + 4]),
        ...arrowUp([j.hip[0] - 8, j.hip[1] + 8]),
    ];
};

/** Lying on a flat bench, head to the left. */
const lying = (arms: Arm[]): Pose => ({ hip: [30, 28], torso: 180, arms, legs: [[25, 95], [20, 98]] });
const lyingBench: Gear = (j) => [...bench(11, 34, 31.2, floorY(j)), floor(j, 9, 44)];

/** Reclined on an incline bench, head up-left. */
const incline = (arms: Arm[]): Pose => ({ hip: [26, 32], torso: -150, head: -150, arms, legs: [[15, 95]] });
const inclineBench: Gear = (j) => [
    line(...parallel(j.hip, j.shoulder, -2.6, 1, 3)),
    line(add(j.hip, -3, 2.6), add(j.hip, 6, 2.6)),
    line(add(j.hip, 1, 2.6), add(j.hip, 1, floorY(j) - j.hip[1])),
    floor(j, 4, 44),
];

/** Seated upright facing right, with a seat and a backrest. */
const seated = (arms: Arm[], legs: Leg[] = [[0, 90]], hip: Point = [20, 30]): Pose => ({ hip, torso: -90, arms, legs });
const seat = (j: Joints, backrest = true): GearShape[] => {
    const top = j.hip[1] + 2.6;
    const ground = floorY(j);
    return [
        line([j.hip[0] - 5, top], [j.hip[0] + 7, top]),
        ...(backrest ? [line([j.hip[0] - 4.5, top], [j.hip[0] - 4.5, j.shoulder[1] + 1])] : []),
        line([j.hip[0] + 1, top], [j.hip[0] + 1, ground]),
        line([j.hip[0] - 5, ground], [j.hip[0] + 7, ground]),
    ];
};

/** Cable tower on the right: upright plus a pulley at `height`. */
const towerRight = (j: Joints, x: number, height: number, hand = j.hands[0]): GearShape[] => [
    post(x + 2, height - 3, floorY(j)),
    ...pulley(hand, [x, height]),
    floor(j),
];

const towerLeft = (j: Joints, x: number, height: number, hand = j.hands[0]): GearShape[] => [
    post(x - 2, height - 3, floorY(j)),
    ...pulley(hand, [x, height]),
    floor(j),
];

// ── Catalog ────────────────────────────────────────────────────

const ICONS: Record<string, IconDef> = {
    // Barbell Squat
    '1': { pose: squat(-62), gear: (j) => [...plate(backBar(j)), floor(j)] },
    // Bench Press
    '2': { pose: lying([[-90, -90]]), gear: (j) => [...plate(j.hands[0]), ...lyingBench(j)] },
    // Deadlift
    '3': {
        pose: { torso: -22, head: -12, arms: [[90, 90]], legs: [[15, 105], [10, 108]] },
        gear: (j) => [...plate(j.hands[0]), floor(j, undefined, j.hands[0][0] + 8)],
    },
    // Overhead Press
    '4': {
        pose: { torso: -90, span: 4, arms: [[-140, -95], [-40, -85]], legs: STAND_FRONT },
        gear: (j) => [...barbell(add(j.hands[0], 9.9, 0)), floor(j)],
    },
    // Pull Up (wide grip)
    '5': {
        pose: { torso: -90, span: 4, arms: [[-150, -100], [-30, -80]], legs: [[96, 92], [84, 88]] },
        gear: (j) => [line(add(j.hands[0], -4, 0), add(j.hands[1], 4, 0))],
    },
    // Dumbbell Row
    '6': {
        pose: { hip: [16, 24], torso: -8, head: -5, arms: [[70, 95], [125, 90]], legs: [[82, 95], [100, 92]] },
        gear: (j) => [
            ...bench(j.hands[0][0] - 4, j.hands[0][0] + 9, j.hands[0][1] + 2.6, floorY(j)),
            ...dumbbell(j.hands[1]),
            floor(j, undefined, j.hands[0][0] + 11),
        ],
    },
    // Leg Press
    '7': {
        pose: { hip: [18, 32], torso: -125, head: -110, arms: [[100, 70]], legs: [[-35, -30], [-40, -25]] },
        gear: (j) => {
            const platform = move(j.feet[0], -30, 2.4);
            return [
                line(...parallel(j.hip, j.shoulder, 2.6, 2, 2)),
                line(add(j.hip, -1, 2.8), add(j.hip, 6, 2.8)),
                line(move(platform, 60, 6), move(platform, 240, 6)),
                line(add(j.hip, 3, 2.8), [j.hip[0] + 3, 42]),
                line([6, 42], [42, 42]),
            ];
        },
    },
    // Romanian Deadlift
    '8': {
        pose: { torso: -25, head: -15, arms: [[105, 100]], legs: [[65, 90], [70, 88]] },
        gear: (j) => [...plate(j.hands[0]), floor(j)],
    },
    // Incline Dumbbell Press
    '9': { pose: incline([[-80, -85]]), gear: (j) => [...dumbbell(j.hands[0]), ...inclineBench(j)] },
    // Lat Pulldown
    '10': {
        pose: seated([[-60, -100]], [[0, 90]], [22, 30]),
        gear: (j) => [
            line(add(j.hands[0], -4.5, 0), add(j.hands[0], 4.5, 0)),
            ...pulley(j.hands[0], add(j.hands[0], 0, -5)),
            ring(add(j.knees[0], 0, -3.9), 1.8),
            ...seat(j, false),
        ],
    },
    // Leg Extension
    '11': {
        pose: seated([[95, 60]], [[0, -5]]),
        gear: (j) => [ring(add(j.feet[0], 0.5, 3.1), 1.8), ...seat(j)],
    },
    // Leg Curl (lying)
    '12': {
        pose: { hip: [28, 28], torso: 180, head: 185, arms: [[135, 90]], legs: [[0, -100]] },
        gear: (j) => [ring(add(j.feet[0], -2.9, 1), 1.8), ...bench(12, 40, 31.2, 42)],
    },
    // Lateral Raise
    '13': {
        pose: { torso: -90, span: 4, arms: [[180, 180], [0, 0]], legs: STAND_FRONT },
        gear: (j) => [...dumbbell(j.hands[0], 90), ...dumbbell(j.hands[1], 90), floor(j)],
    },
    // Triceps Pushdown
    '14': {
        pose: { hip: [22, 27], torso: -86, head: -88, arms: [[92, 60]], legs: STAND_SIDE },
        gear: (j) => [line(add(j.hands[0], -2, 1), add(j.hands[0], 2, -1)), ...towerRight(j, 36, 4)],
    },
    // Bicep Curl
    '15': {
        pose: { torso: -90, arms: [[95, -45]], legs: STAND_SIDE },
        gear: (j) => [...dumbbell(j.hands[0], 45), floor(j)],
    },
    // Face Pull
    '16': {
        pose: { hip: [20, 27], torso: -94, head: -90, arms: [[-12, -8]], legs: [[80, 95], [105, 92]] },
        gear: (j) => towerRight(j, 42, j.hands[0][1]),
    },
    // Calf Raise (machine)
    '17': {
        pose: { torso: -90, arms: [[60, -10]], legs: CALF_LEGS },
        gear: (j) => [line(j.hands[0], [j.hands[0][0], j.feet[0][1] + 6.6]), ...step(j)],
    },
    // Bulgarian Split Squat
    '18': {
        pose: { torso: -88, arms: [[90, 90]], legs: [[10, 95], [110, 200]] },
        gear: (j) => {
            const ground = floorY({ ...j, feet: [j.feet[0]] });
            return [
                ...dumbbell(j.hands[0]),
                ...bench(4, 17, j.feet[1][1] + 2.6, ground),
                line([2, ground], [42, ground]),
            ];
        },
    },
    // Hip Thrust
    '19': {
        pose: hipThrust,
        gear: (j) => [...plate(hipThrustBar(j)), ...bench(7, 18, j.shoulder[1] + 2.8, floorY(j)), floor(j, 5, 44)],
    },
    // Cable Fly
    '20': {
        pose: { torso: -90, span: 4, arms: [[160, 170], [20, 10]], legs: STAND_FRONT },
        gear: (j) => [
            ...pulley(j.hands[0], add(j.shoulder, -21, -12)),
            ...pulley(j.hands[1], add(j.shoulder, 21, -12)),
            floor(j),
        ],
    },
    // Lat Prayer (kneeling)
    '21': {
        pose: { hip: [22, 30], torso: -78, head: -75, arms: [[-55, -55]], legs: KNEEL },
        gear: (j) => [...pulley(j.hands[0], add(j.hands[0], 6, -6)), floor(j, undefined, j.hands[0][0] + 6)],
    },
    // Pendulum Squat
    '22': {
        pose: { hip: [22, 28], torso: -105, head: -95, arms: [[110, -40]], legs: [[5, 100]] },
        gear: (j) => {
            const plateFoot = j.feet[0];
            return [
                line(...parallel(j.hip, j.shoulder, 2.6, 2, 1)),
                line(add(plateFoot, -5, 3), add(plateFoot, 6, 1)),
                line(add(plateFoot, 0, 2.6), add(plateFoot, 0, 8)),
                line(add(plateFoot, -10, 8), add(plateFoot, 12, 8)),
            ];
        },
    },
    // Assisted Pull-Up Machine
    '23': {
        pose: { hip: [24, 28], torso: -90, arms: [[-80, -95]], legs: KNEEL },
        gear: (j) => {
            const pad = j.knees[0][1] + 2.8;
            const top = j.hands[0][1];
            return [line(add(j.hands[0], -3, 0), [34, top], [34, pad + 6], [8, pad + 6]), thick([12, pad], [30, pad]), line([24, pad], [24, pad + 6])];
        },
    },
    // Incline Bench Press
    '24': { pose: incline([[-80, -85]]), gear: (j) => [...plate(j.hands[0]), ...inclineBench(j)] },
    // Decline Bench Press
    '25': {
        pose: { hip: [30, 25], torso: 160, head: 160, arms: [[-90, -90]], legs: [[0, 80]] },
        gear: (j) => [
            ...plate(j.hands[0]),
            line(...parallel(j.shoulder, j.hip, -2.6, 4, 2)),
            ring(add(j.feet[0], 1.2, 2.6), 1.8),
            line(add(j.hip, 0, 2.6), [j.hip[0], 42]),
            line(add(j.feet[0], 1.2, 4.4), [j.feet[0][0] + 1.2, 42]),
            line([8, 42], [44, 42]),
        ],
    },
    // Double Leg Drop (Abs)
    '26': {
        pose: { hip: [26, 36], torso: 180, arms: [[8, 0]], legs: [[-55, -55]] },
        gear: (j) => [line([4, j.hip[1] + 2.6], [44, j.hip[1] + 2.6])],
    },
    // Barbell Row
    '27': {
        pose: { hip: [22, 26], torso: -30, head: -25, arms: [[150, 85]], legs: [[70, 100], [75, 98]] },
        gear: (j) => [...plate(j.hands[0]), floor(j)],
    },
    // Pendlay Row
    '28': {
        pose: { hip: [20, 28], torso: -5, head: 0, arms: [[90, 90]], legs: [[55, 100], [60, 98]] },
        gear: (j) => [...plate(add(j.hands[0], 0, 1)), floor(j, undefined, j.hands[0][0] + 8)],
    },
    // Front Squat
    '29': {
        pose: { torso: -72, head: -80, arms: [[0, 0]], legs: SQUAT_LEGS },
        gear: (j) => [...plate(alongTorso(j, 0.5, -3.2)), floor(j)],
    },
    // Close-Grip Bench Press
    '30': { pose: lying([[-45, -100]]), gear: (j) => [...plate(j.hands[0]), ...lyingBench(j)] },
    // Barbell Lunge
    '31': { pose: lunge, gear: (j) => [...plate(backBar(j)), floor(j)] },
    // Good Morning
    '32': {
        pose: { torso: -12, head: -5, arms: barOnBack(-12), legs: [[95, 85], [92, 86]] },
        gear: (j) => [...plate(backBar(j)), floor(j)],
    },
    // Barbell Shrug
    '33': {
        pose: { torso: -90, span: 4, arms: [[95, 90], [85, 90]], legs: STAND_FRONT },
        gear: (j) => [
            ...barbell([j.shoulder[0], j.hands[0][1]]),
            ...arrowUp(add(j.shoulder, -10, -5)),
            ...arrowUp(add(j.shoulder, 10, -5)),
            floor(j),
        ],
    },
    // Smith Machine Squat
    '34': {
        pose: squat(-70),
        gear: (j) => {
            const bar = backBar(j);
            return [rail(bar[0], j.head[1] - 9, floorY(j)), ...plate(bar), floor(j)];
        },
    },
    // Smith Machine Split Squat
    '35': {
        pose: lunge,
        gear: (j) => {
            const bar = backBar(j);
            return [rail(bar[0], j.head[1] - 9, floorY(j)), ...plate(bar), floor(j)];
        },
    },
    // Smith Machine Hip Thrust
    '36': {
        pose: hipThrust,
        gear: (j) => {
            const bar = hipThrustBar(j);
            return [
                rail(bar[0], bar[1] - 14, floorY(j)),
                ...plate(bar),
                ...bench(7, 18, j.shoulder[1] + 2.8, floorY(j)),
                floor(j, 5, 44),
            ];
        },
    },
    // Smith Machine Calf Raise
    '37': {
        pose: { torso: -90, arms: barOnBack(-90), legs: CALF_LEGS },
        gear: (j) => {
            const bar = backBar(j);
            return [rail(bar[0], j.head[1] - 9, j.feet[0][1] + 6.6), ...plate(bar), ...step(j)];
        },
    },
    // Belt Squat
    '38': {
        pose: { torso: -80, head: -85, arms: [[75, 40]], legs: SQUAT_LEGS },
        gear: (j) => {
            const ground = floorY(j);
            return [
                cable(add(j.hip, 1, 0), [j.hip[0] + 1, ground]),
                thick([j.hip[0] - 2, ground], [j.hip[0] + 4, ground]),
                floor(j),
            ];
        },
    },
    // Nordic Hamstring Curl
    '39': {
        pose: { torso: -55, head: -50, arms: [[50, 50]], legs: [[125, 180]] },
        gear: (j) => [ring(add(j.feet[0], 1, -3), 1.8), floor(j, undefined, j.hands[0][0] + 4)],
    },
    // Reverse Nordic Curl
    '40': {
        pose: { torso: -120, head: -115, arms: [[0, 0]], legs: [[60, 180]] },
        gear: (j) => [floor(j, j.feet[0][0] - 6, j.knees[0][0] + 10)],
    },
    // Sled Push
    '41': {
        pose: { hip: [20, 26], torso: -35, head: -25, arms: [[-15, -10]], legs: [[40, 105], [125, 150]] },
        gear: (j) => {
            const ground = floorY(j);
            const x = j.hands[0][0];
            return [
                line(j.hands[0], [x + 1, ground - 3]),
                line([x - 4, ground - 3], [x + 7, ground - 3], [x + 5, ground], [x - 2, ground], [x - 4, ground - 3]),
                floor(j, undefined, x + 10),
            ];
        },
    },
    // Backward Sled Drag
    '42': {
        pose: { hip: [18, 26], torso: -100, head: -95, arms: [[10, 10]], legs: [[60, 95], [120, 100]] },
        gear: (j) => {
            const ground = floorY(j);
            return [
                cable(j.hands[0], [38, ground - 3]),
                line([34, ground - 3], [44, ground - 3], [42, ground], [36, ground], [34, ground - 3]),
                floor(j, undefined, 46),
            ];
        },
    },
    // Seated Cable Row
    '43': {
        pose: { hip: [16, 34], torso: -95, head: -92, arms: [[110, 0]], legs: [[-5, 5]] },
        gear: (j) => [
            line([j.hip[0] - 5, j.hip[1] + 2.6], [j.hip[0] + 6, j.hip[1] + 2.6]),
            line(add(j.feet[0], 2.6, -4), add(j.feet[0], 2.6, 3)),
            ...pulley(j.hands[0], [43, j.feet[0][1] - 1]),
            line([6, j.hip[1] + 6], [46, j.hip[1] + 6]),
        ],
    },
    // One-Arm Cable Row
    '44': {
        pose: { torso: -80, arms: [[150, 0]], legs: [[75, 95], [110, 95]] },
        gear: (j) => towerRight(j, 42, j.hands[0][1]),
    },
    // Cable Pullover (straight arm)
    '45': {
        pose: { torso: -60, head: -50, arms: [[-30, -30]], legs: [[80, 92], [95, 88]] },
        gear: (j) => towerRight(j, j.hands[0][0] + 4, j.hands[0][1] - 5),
    },
    // Cable Lateral Raise
    '46': {
        pose: { torso: -90, span: 4, arms: [[92, 90], [-5, 0]], legs: STAND_FRONT },
        gear: (j) => [
            ...pulley(j.hands[1], [j.shoulder[0] - 14, floorY(j) - 3]),
            post(j.shoulder[0] - 16, j.head[1], floorY(j)),
            floor(j),
        ],
    },
    // Cable Rear Delt Fly
    '47': {
        pose: { torso: -90, span: 4, arms: [[180, 180], [0, 0]], legs: STAND_FRONT },
        gear: (j) => [
            ...pulley(j.hands[0], add(j.shoulder, 19, -13)),
            ...pulley(j.hands[1], add(j.shoulder, -19, -13)),
            floor(j),
        ],
    },
    // Cable Triceps Overhead Extension
    '48': {
        pose: { hip: [26, 26], torso: -60, head: -55, arms: [[-45, -40]], legs: [[70, 95], [115, 95]] },
        gear: (j) => towerLeft(j, 6, j.shoulder[1]),
    },
    // Cable Hammer Curl (Rope)
    '49': {
        pose: { torso: -90, arms: [[95, -45]], legs: STAND_SIDE },
        gear: (j) => [
            line(add(j.hands[0], -1.5, -1.5), add(j.hands[0], 1.5, 1.5)),
            ...towerRight(j, 38, floorY(j) - 3),
        ],
    },
    // Cable Crunch (kneeling)
    '50': {
        pose: { hip: [22, 28], torso: 15, head: 50, arms: [[-60, 100]], legs: KNEEL },
        gear: (j) => [...pulley(j.hands[0], [j.hands[0][0] + 2, 2]), post(j.hands[0][0] + 5, 0, floorY(j)), floor(j)],
    },
    // Pallof Press
    '51': {
        pose: { torso: -90, span: 5, arms: [[60, 0, 0.55], [120, 180, 0.55]], legs: STAND_FRONT },
        gear: (j) => {
            const hands = j.hands[0];
            return [
                ...pulley(hands, [j.shoulder[0] + 19, hands[1]]),
                post(j.shoulder[0] + 21, hands[1] - 4, floorY(j)),
                floor(j),
            ];
        },
    },
    // Cable Pull-Through
    '52': {
        pose: { hip: [26, 26], torso: -25, head: -15, arms: [[110, 100]], legs: [[80, 92], [100, 88]] },
        gear: (j) => towerLeft(j, 6, floorY(j) - 3),
    },
    // Machine Preacher Curl
    '53': {
        pose: seated([[40, -70]], [[0, 90]], [18, 32]),
        gear: (j) => [
            line(...parallel(j.shoulder, j.elbows[0], 2.6, -2, 2)),
            ring(j.hands[0], 1.6),
            ...seat(j),
        ],
    },
    // Machine Triceps Extension
    '54': {
        pose: seated([[10, 75]], [[0, 90]], [18, 32]),
        gear: (j) => [
            line(...parallel(j.shoulder, j.elbows[0], 2.6, -2, 2)),
            ring(j.hands[0], 1.6),
            ...seat(j),
        ],
    },
    // Dips
    '55': {
        pose: { torso: -90, span: 4.5, arms: [[100, 90], [80, 90]], legs: [[95, 70], [85, 110]] },
        gear: (j) => {
            const ground = floorY(j) + 5;
            return [
                ...j.hands.flatMap((hand) => [
                    thick(add(hand, -2.5, 2.2), add(hand, 2.5, 2.2)),
                    post(hand[0], hand[1] + 2.2, ground),
                ]),
                line([j.hands[0][0] - 6, ground], [j.hands[1][0] + 6, ground]),
            ];
        },
    },
    // Chin Up (close grip)
    '56': {
        pose: { torso: -90, span: 4, arms: [[-100, -85], [-80, -95]], legs: [[96, 92], [84, 88]] },
        gear: (j) => [line(add(j.hands[0], -10, 0), add(j.hands[1], 10, 0))],
    },
    // Hanging Leg Raise
    '57': {
        pose: { hip: [24, 30], torso: -90, arms: [[-90, -90]], legs: [[0, 0]] },
        gear: (j) => [line(add(j.hands[0], -6, 0), add(j.hands[0], 6, 0))],
    },
    // Concept2 SkiErg
    '58': {
        pose: { hip: [20, 28], torso: -70, head: -70, arms: [[-45, -60]], legs: [[85, 95], [95, 90]] },
        gear: (j) => [
            ...pulley(j.hands[0], [38, 5]),
            post(40, 1, floorY(j)),
            ring([40, 4], 3.2),
            line([34, floorY(j)], [46, floorY(j)]),
            floor(j, undefined, 46),
        ],
    },
    // Concept2 BikeErg
    '59': {
        pose: { hip: [18, 26], torso: -45, head: -40, arms: [[25, 10]], legs: [[20, 100], [70, 110]] },
        gear: (j) => [
            line(add(j.hip, -3, 2.6), add(j.hip, 4, 2.6)),
            line(add(j.hip, 1, 2.6), [22, 41], [36, 40]),
            ring([36, 38], 6),
            line([38, 32], add(j.hands[0], 1, 0)),
            line([10, 46], [44, 46]),
        ],
    },
    // Treadmill Run
    '60': {
        pose: { hip: [22, 24], torso: -78, head: -78, arms: [[60, -30], [125, 110]], legs: [[40, 110], [115, 160]] },
        gear: (j) => {
            const belt = j.feet[0][1] + 2.6;
            return [line([4, belt], [40, belt]), line([40, belt], [42, 14]), line([42, 14], [36, 16])];
        },
    },
    // Stair Stepper
    '61': {
        pose: { hip: [22, 24], torso: -82, head: -82, arms: [[70, 0]], legs: [[30, 95], [95, 90]] },
        gear: (j) => {
            const high = j.feet[0];
            const low = j.feet[1];
            const lowY = low[1] + 2.6;
            const highY = high[1] + 2.6;
            const step = lowY - highY;
            return [
                line(
                    [low[0] - 6, lowY],
                    [high[0] - 3, lowY],
                    [high[0] - 3, highY],
                    [high[0] + 6, highY],
                    [high[0] + 6, highY - step],
                    [high[0] + 12, highY - step],
                ),
                line(j.hands[0], [j.hands[0][0], highY - step]),
            ];
        },
    },
    // Elliptical
    '62': {
        pose: { hip: [22, 24], torso: -84, arms: [[30, -30]], legs: [[80, 100], [100, 95]] },
        gear: (j) => {
            const feetY = Math.max(j.feet[0][1], j.feet[1][1]);
            const center: Point = [(j.feet[0][0] + j.feet[1][0]) / 2, feetY + 1];
            return [
                { kind: 'ellipse', center, rx: 8, ry: 3, width: GEAR_WIDTH },
                line(j.hands[0], [center[0] + 10, feetY + 4]),
                line([center[0] - 10, feetY + 6], [center[0] + 14, feetY + 6]),
            ];
        },
    },
    // Row Machine
    '63': {
        pose: { hip: [16, 36], torso: -110, head: -100, arms: [[80, -5]], legs: [[-5, 5]] },
        gear: (j) => [
            line([6, j.hip[1] + 2.6], [44, j.hip[1] + 2.6]),
            line(add(j.feet[0], 2.6, -4), add(j.feet[0], 2.6, 2.6)),
            cable(j.hands[0], [42, j.hip[1] - 4]),
            ring([42, j.hip[1] - 4], 4),
        ],
    },

    // ── Holds: a stop in front of what would move ──
    // Isometric Knee Extension: the pad held against a pin, knee bent
    '64': {
        pose: seated([[95, 60]], [[0, 50]]),
        gear: (j) => {
            const pad = add(j.feet[0], 1.6, -1.9);
            return [ring(pad, 1.8), line(add(pad, 3.4, -4.5), add(pad, 3.4, 4.5)), ...seat(j)];
        },
    },
    // Isometric Calf Raise: on the toes, bar on the back pushing up into the pins
    '65': {
        pose: { torso: -90, arms: barOnBack(-90), legs: CALF_LEGS },
        gear: (j) => {
            const bar = backBar(j);
            const top = j.feet[0][1] + 2.6;
            return [
                line(add(bar, -6, -5.5), add(bar, 6, -5.5)),
                rail(bar[0], j.head[1] - 9, top + 4),
                ...plate(bar),
                line([j.feet[0][0] - 2, top], [j.feet[0][0] + 7, top], [j.feet[0][0] + 7, top + 4]),
                line([j.feet[0][0] - 12, top + 4], [j.feet[0][0] + 12, top + 4]),
            ];
        },
    },
    // Dead Hang: from the front, arms straight up beside the head
    '66': {
        pose: { torso: -90, span: 4, arms: [[-100, -100], [-80, -80]], legs: [[96, 92], [84, 88]] },
        gear: (j) => [line(add(j.hands[0], -5, 0), add(j.hands[1], 5, 0))],
    },
    // Farmer Carry: from the front, a dumbbell hanging in each hand
    '67': {
        pose: { torso: -90, span: 4, arms: [[112, 104], [68, 76]], legs: STAND_FRONT },
        gear: (j) => [...dumbbell(add(j.hands[0], 0, 1), 0), ...dumbbell(add(j.hands[1], 0, 1), 0), floor(j)],
    },
    // Deadlift Top Hold: standing tall, the bar lifted off the pins
    '68': {
        pose: { torso: -90, arms: [[95, 88]], legs: STAND_SIDE },
        gear: (j) => {
            const bar = j.hands[0];
            return [
                post(bar[0] + 7, bar[1] - 10, floorY(j)),
                line(add(bar, 2, 5.5), [bar[0] + 7, bar[1] + 5.5]),
                ...plate(bar),
                floor(j),
            ];
        },
    },

    // Shallow Decline Weighted Sit-Ups: halfway up, a plate held on the chest,
    // the back pad sloping gently down to the head end and the feet hooked at the top
    '69': {
        pose: { hip: [24, 30], torso: -125, head: -112, arms: [[60, -76]], legs: [[-35, 45]] },
        gear: (j) => {
            const ground = 40;
            const knee = add(j.knees[0], 0.5, 2.6);
            const roller = add(j.feet[0], 2.2, -1.4);
            return [
                ...plate(add(j.hands[0], 0, 1)),
                line([5, 35.8], add(j.hip, 1, 2.6), knee),
                line([8, 35.3], [8, ground]),
                line(knee, [knee[0], ground]),
                ring(roller, 1.8),
                line(add(roller, 0, 1.8), [roller[0], ground]),
                line([3, ground], [45, ground]),
            ];
        },
    },
};

// ── Public API ─────────────────────────────────────────────────

const MIN_SIZE = 40;
const PADDING = 1.5;

function fit(shapes: IconShape[]): ExerciseIcon['viewBox'] {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const extend = (x: number, y: number, pad: number) => {
        minX = Math.min(minX, x - pad);
        minY = Math.min(minY, y - pad);
        maxX = Math.max(maxX, x + pad);
        maxY = Math.max(maxY, y + pad);
    };
    for (const shape of shapes) {
        if (shape.kind === 'path') shape.points.forEach(([x, y]) => extend(x, y, shape.width / 2));
        else if (shape.kind === 'circle') extend(shape.center[0], shape.center[1], shape.r + shape.width / 2);
        else {
            extend(shape.center[0] - shape.rx, shape.center[1] - shape.ry, shape.width / 2);
            extend(shape.center[0] + shape.rx, shape.center[1] + shape.ry, shape.width / 2);
        }
    }
    const size = Math.max(maxX - minX, maxY - minY, MIN_SIZE - 2 * PADDING) + 2 * PADDING;
    const round = (value: number) => Math.round(value * 100) / 100;
    return [round((minX + maxX - size) / 2), round((minY + maxY - size) / 2), round(size), round(size)];
}

const cache = new Map<string, ExerciseIcon>();

/** The pictogram for a catalog exercise, or undefined when there is none. */
export function getExerciseIcon(exerciseId: string): ExerciseIcon | undefined {
    const cached = cache.get(exerciseId);
    if (cached) return cached;
    const def = ICONS[exerciseId];
    if (!def) return undefined;

    const joints = buildJoints(def.pose);
    const gear = (def.gear?.(joints) ?? []).map((shape) => ({ ...shape, layer: 'gear' }) as IconShape);
    const shapes = [...gear, ...bodyShapes(def.pose, joints)];
    const icon = { viewBox: fit(shapes), shapes };
    cache.set(exerciseId, icon);
    return icon;
}

export const exerciseIconIds = Object.keys(ICONS);

/** Jumping jack seen from the front: the athlete on the warm-up screen. Hip at the default [24, 26]. */
const WARMUP_POSE: Pose = { torso: -90, span: 4, arms: [[-140, -112], [-40, -68]], legs: [[114, 106], [66, 74]] };

let warmupFigure: IconShape[] | undefined;

/** The warm-up athlete, in the same units and style as the exercise pictograms. */
export function getWarmupFigure(): IconShape[] {
    warmupFigure ??= bodyShapes(WARMUP_POSE, buildJoints(WARMUP_POSE));
    return warmupFigure;
}
