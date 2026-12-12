import React from 'react';
import { Insets, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';
import { useT } from '../i18n/useT';
import { colors, typography } from '../theme/theme';
import { BodyRegion, BodySide, DiscomfortZone, zoneKey } from '../training/discomfort';
import { describeRegion } from '../i18n/discomfort';

export type BodyView = 'front' | 'back';

/** Drawn in a 200 × 370 box. */
const VIEW_WIDTH = 200;
const VIEW_HEIGHT = 370;
/** Width over height of the figure. */
export const BODY_MAP_RATIO = VIEW_WIDTH / VIEW_HEIGHT;

/** Which half of the screen a part is on. Facing you, a person's right is on your left. */
type ScreenHalf = 'left' | 'right';

interface Part {
    /** Null for parts that are only drawn (head, upper arms, forearms, belly). */
    region: BodyRegion | null;
    half?: ScreenHalf;
    shape: 'circle' | 'rect';
    x: number;
    y: number;
    /** Width and height; for a circle, its diameter twice. */
    w: number;
    h: number;
}

const circle = (region: BodyRegion | null, cx: number, cy: number, r: number, half?: ScreenHalf): Part =>
    ({ region, half, shape: 'circle', x: cx - r, y: cy - r, w: 2 * r, h: 2 * r });
const rect = (region: BodyRegion | null, x: number, y: number, w: number, h: number, half?: ScreenHalf): Part =>
    ({ region, half, shape: 'rect', x, y, w, h });

/** Both halves of a paired part: the one given on the left of the screen, mirrored on the right. */
const pair = (make: (x: number, half: ScreenHalf) => Part, x: number, width: number): Part[] =>
    [make(x, 'left'), make(VIEW_WIDTH - x - width, 'right')];

const LIMBS: Part[] = [
    circle(null, 100, 28, 20),
    rect('neck', 91, 48, 18, 14),
    ...pair((x, half) => rect(null, x, 86, 16, 38, half), 46, 16),
    ...pair((x, half) => circle('shoulder', x + 14, 74, 14, half), 50, 28),
    ...pair((x, half) => circle('elbow', x + 9, 132, 9, half), 45, 18),
    ...pair((x, half) => rect(null, x, 142, 16, 38, half), 46, 16),
    ...pair((x, half) => rect('wristHand', x, 182, 20, 30, half), 44, 20),
    ...pair((x, half) => rect('hipThigh', x, 152, 23, 84, half), 76, 23),
    ...pair((x, half) => circle('knee', x + 12, 248, 12, half), 75.5, 24),
    ...pair((x, half) => rect('lowerLeg', x, 262, 19, 70, half), 78, 19),
    ...pair((x, half) => rect('ankleFoot', x, 336, 23, 22, half), 74, 23),
];

/**
 * Extra touch area, in points, for the small regions. Only towards parts that
 * cannot be tapped (the arms, the head), so it never takes a tap from a neighbour.
 */
const HIT_SLOP: Partial<Record<BodyRegion, Insets>> = {
    neck: { top: 8, left: 8, right: 8 },
    elbow: { top: 8, bottom: 8, left: 8, right: 8 },
    wristHand: { top: 8, bottom: 8, left: 8, right: 8 },
};

const PARTS: Record<BodyView, Part[]> = {
    front: [
        ...pair((x, half) => rect('chest', x, 64, 21, 40, half), 78, 21),
        rect(null, 80, 106, 40, 44),
        ...LIMBS,
    ],
    back: [
        rect('upperBack', 78, 64, 44, 46),
        rect('lowerBack', 80, 112, 40, 38),
        ...LIMBS,
    ],
};

/** The person's side for a part on one half of the screen. */
function sideOf(half: ScreenHalf | undefined, view: BodyView): BodySide | undefined {
    if (!half) return undefined;
    if (view === 'back') return half;
    return half === 'left' ? 'right' : 'left';
}

interface BodyMapProps {
    view: BodyView;
    selected?: DiscomfortZone;
    onSelect: (region: BodyRegion, side?: BodySide) => void;
    /** Width on screen; the height follows. */
    width: number;
    /** Fill colours for some zones, by `zoneKey`; a region's own key covers both sides. The selection wins. */
    marks?: Record<string, string>;
}

/**
 * A figure, from the front or the back, to point at where something hurts.
 * The drawing is decoration; each region is a button laid over it, so it can
 * be reached by touch and by screen readers alike.
 */
export const BodyMap = ({ view, selected, onSelect, width, marks }: BodyMapProps) => {
    const { t } = useT();
    const scale = width / VIEW_WIDTH;
    const height = VIEW_HEIGHT * scale;
    const parts = PARTS[view];

    const isSelected = (part: Part) =>
        part.region !== null && part.region === selected?.region && sideOf(part.half, view) === selected?.side;
    const markOf = (part: Part) =>
        part.region === null || !marks
            ? undefined
            : marks[zoneKey({ region: part.region, side: sideOf(part.half, view) })] ?? marks[part.region];
    const fillOf = (part: Part) =>
        part.region === null ? colors.surfaceHighlight : isSelected(part) ? colors.primary : markOf(part) ?? colors.dim;

    return (
        <View style={{ width, height }} testID={`body-map-${view}`}>
            <Svg width={width} height={height} viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}>
                {parts.map((part, index) =>
                    part.shape === 'circle' ? (
                        <Circle
                            key={index}
                            cx={part.x + part.w / 2}
                            cy={part.y + part.h / 2}
                            r={part.w / 2}
                            fill={fillOf(part)}
                            stroke={colors.background}
                            strokeWidth={2}
                        />
                    ) : (
                        <Rect
                            key={index}
                            x={part.x}
                            y={part.y}
                            width={part.w}
                            height={part.h}
                            rx={Math.min(10, part.w / 2)}
                            fill={fillOf(part)}
                            stroke={colors.background}
                            strokeWidth={2}
                        />
                    )
                )}
            </Svg>

            {parts.map((part, index) => {
                const region = part.region;
                if (region === null) return null;
                const side = sideOf(part.half, view);
                return (
                    <Pressable
                        key={index}
                        onPress={() => onSelect(region, side)}
                        hitSlop={HIT_SLOP[region]}
                        style={[
                            styles.hit,
                            { left: part.x * scale, top: part.y * scale, width: part.w * scale, height: part.h * scale },
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected(part) }}
                        accessibilityLabel={describeRegion({ region, side }, t)}
                        testID={`body-${view}-${region}${side ? `-${side}` : ''}`}
                    />
                );
            })}

            {/* Which side is which: facing you, the person's right is on your left. */}
            <Text style={[styles.sideLabel, { left: 0 }]}>{t(view === 'front' ? 'discomfort.side.right' : 'discomfort.side.left')}</Text>
            <Text style={[styles.sideLabel, { right: 0 }]}>{t(view === 'front' ? 'discomfort.side.left' : 'discomfort.side.right')}</Text>
        </View>
    );
};

const styles = StyleSheet.create({
    hit: { position: 'absolute' },
    sideLabel: { ...typography.caption, color: colors.textSecondary, position: 'absolute', top: 0 },
});
