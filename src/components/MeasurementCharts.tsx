import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { colors, spacing, typography } from '../theme/theme';
import { MeasurementPoint } from '../training/measurements';
import type { WeekSets } from '../training/muscleSets';
import { formatDayMonth, parseLocalDay, startOfWeekKey } from '../utils/date';
import { formatDecimal } from '../utils/number';

/** Told apart by colour-blind eyes too, on the dark card. Left first, always. */
export const SERIES_COLORS = ['#00A6C2', '#C98500'] as const;

const AXIS_WIDTH = 36;
const RIGHT_PAD = 10;
const LINE_HEIGHT = 170;
const BARS_HEIGHT = 80;
const PAD_TOP = 10;
const MAX_BAR = 16;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The days both charts cover, so a week of training sits under its measurements. */
export interface ChartSpan {
    from: string;
    to: string;
}

function xScale(span: ChartSpan, width: number) {
    const start = parseLocalDay(span.from).getTime();
    // To the end of the last week, so its bar is as wide as the others.
    const lastMonday = parseLocalDay(startOfWeekKey(parseLocalDay(span.to))).getTime();
    const length = lastMonday + 7 * DAY_MS - start;
    const plot = width - AXIS_WIDTH - RIGHT_PAD;
    return {
        x: (day: string) => AXIS_WIDTH + ((parseLocalDay(day).getTime() - start) / length) * plot,
        dayWidth: (DAY_MS / length) * plot,
    };
}

/** Round ticks around the values: at least `minSpan` apart, so a millimetre does not look like a mountain. */
export function niceTicks(min: number, max: number, minSpan: number): number[] {
    const middle = (min + max) / 2;
    const low = Math.min(min, middle - minSpan / 2);
    const high = Math.max(max, middle + minSpan / 2);
    const step = [1, 2, 5, 10, 20, 50].find((size) => Math.ceil(high / size) - Math.floor(low / size) <= 4) ?? 100;
    const ticks: number[] = [];
    for (let tick = Math.floor(low / step) * step; tick < high + step; tick += step) ticks.push(tick);
    return ticks;
}

interface MeasurementChartProps {
    /** One line per side, oldest point first. */
    series: { label: string | null; points: MeasurementPoint[] }[];
    span: ChartSpan;
    blockStart: string | null;
    blockLabel: string;
    width: number;
    accessibilityLabel: string;
}

/** The values of one measurement over time, a line per side. */
export const MeasurementChart = ({ series, span, blockStart, blockLabel, width, accessibilityLabel }: MeasurementChartProps) => {
    const { x } = xScale(span, width);
    const values = series.flatMap(({ points }) => points.map((point) => point.value));
    const ticks = niceTicks(Math.min(...values), Math.max(...values), 3);
    const bottom = LINE_HEIGHT - 20;
    const low = ticks[0];
    const high = ticks[ticks.length - 1];
    const y = (value: number) => bottom - ((value - low) / (high - low)) * (bottom - PAD_TOP);
    const showBlock = blockStart !== null && blockStart >= span.from && blockStart <= span.to;
    const named = series.filter(({ label, points }) => label !== null && points.length > 0);

    return (
        <View>
            <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
                <Svg width={width} height={LINE_HEIGHT}>
                    {ticks.map((tick) => (
                        <G key={tick}>
                            <Line x1={AXIS_WIDTH} x2={width - RIGHT_PAD} y1={y(tick)} y2={y(tick)} stroke={colors.border} strokeWidth={1} />
                            <SvgText x={AXIS_WIDTH - 6} y={y(tick) + 4} fontSize={11} fill={colors.textSecondary} textAnchor="end">
                                {formatDecimal(tick)}
                            </SvgText>
                        </G>
                    ))}
                    {showBlock && (
                        <Line
                            x1={x(blockStart)}
                            x2={x(blockStart)}
                            y1={PAD_TOP}
                            y2={bottom}
                            stroke={colors.textSecondary}
                            strokeWidth={1.5}
                            strokeDasharray="6 4"
                        />
                    )}
                    {series.map(({ points }, index) => (
                        <G key={index}>
                            <Path
                                d={points.map((point, i) => `${i === 0 ? 'M' : 'L'}${x(point.date)} ${y(point.value)}`).join(' ')}
                                stroke={SERIES_COLORS[index]}
                                strokeWidth={2}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                fill="none"
                            />
                            {points.map((point) => (
                                <Circle
                                    key={point.date}
                                    cx={x(point.date)}
                                    cy={y(point.value)}
                                    r={5}
                                    fill={SERIES_COLORS[index]}
                                    stroke={colors.surface}
                                    strokeWidth={2}
                                />
                            ))}
                        </G>
                    ))}
                    <SpanLabels span={span} width={width} y={LINE_HEIGHT - 4} />
                </Svg>
            </View>
            {(named.length > 1 || showBlock) && (
                <View style={styles.legend}>
                    {named.length > 1 && series.map(({ label }, index) => (
                        <View key={index} style={styles.legendItem}>
                            <View style={[styles.swatch, { backgroundColor: SERIES_COLORS[index] }]} />
                            <Text style={styles.legendText}>{label}</Text>
                        </View>
                    ))}
                    {showBlock && (
                        <View style={styles.legendItem}>
                            <View style={styles.dash} />
                            <Text style={styles.legendText}>{`${blockLabel} · ${formatDayMonth(blockStart)}`}</Text>
                        </View>
                    )}
                </View>
            )}
        </View>
    );
};

const SpanLabels = ({ span, width, y }: { span: ChartSpan; width: number; y: number }) => (
    <>
        <SvgText x={AXIS_WIDTH} y={y} fontSize={11} fill={colors.textSecondary}>{formatDayMonth(span.from)}</SvgText>
        <SvgText x={width - RIGHT_PAD} y={y} fontSize={11} fill={colors.textSecondary} textAnchor="end">{formatDayMonth(span.to)}</SvgText>
    </>
);

interface WeeklySetsChartProps {
    weeks: WeekSets[];
    span: ChartSpan;
    width: number;
    accessibilityLabel: string;
}

/** The sets a muscle got each week, on the same time axis as the measurement above it. */
export const WeeklySetsChart = ({ weeks, span, width, accessibilityLabel }: WeeklySetsChartProps) => {
    const { x, dayWidth } = xScale(span, width);
    const top = Math.max(4, Math.ceil(Math.max(...weeks.map(({ sets }) => sets)) / 4) * 4);
    const bottom = BARS_HEIGHT - 4;
    const weekWidth = dayWidth * 7;
    const bar = Math.max(1, Math.min(MAX_BAR, weekWidth - 2));

    return (
        <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
            <Svg width={width} height={BARS_HEIGHT}>
                {[0, top].map((tick) => {
                    const tickY = tick === 0 ? bottom : PAD_TOP;
                    return (
                        <G key={tick}>
                            <Line x1={AXIS_WIDTH} x2={width - RIGHT_PAD} y1={tickY} y2={tickY} stroke={colors.border} strokeWidth={1} />
                            <SvgText x={AXIS_WIDTH - 6} y={tickY + 4} fontSize={11} fill={colors.textSecondary} textAnchor="end">{tick}</SvgText>
                        </G>
                    );
                })}
                {weeks.filter(({ sets }) => sets > 0).map(({ week, sets }) => {
                    const height = (sets / top) * (bottom - PAD_TOP);
                    return (
                        <Rect
                            key={week}
                            x={x(week) + (weekWidth - bar) / 2}
                            y={bottom - height}
                            width={bar}
                            height={height}
                            rx={Math.min(3, bar / 2)}
                            fill={colors.textSecondary}
                        />
                    );
                })}
            </Svg>
        </View>
    );
};

const styles = StyleSheet.create({
    legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.m, rowGap: spacing.xs, marginTop: spacing.s, marginLeft: AXIS_WIDTH },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
    swatch: { width: 10, height: 10, borderRadius: 5 },
    dash: { height: 12, borderLeftWidth: 2, borderStyle: 'dashed', borderColor: colors.textSecondary },
    legendText: { ...typography.caption, color: colors.textSecondary },
});
