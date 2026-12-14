import React from 'react';
import { Circle, Line } from 'react-native-svg';
import { colors } from '../theme/theme';

/** Every ring is drawn in a 200 × 200 box and scaled to its size. */
export const RING_BOX = 200;
const CENTER = RING_BOX / 2;

interface ArcProps {
    radius: number;
    width: number;
    color: string;
    /** Start and end as fractions of a full turn, clockwise from the top. */
    from?: number;
    to: number;
    opacity?: number;
    testID?: string;
}

/** A piece of a ring, or its whole track when it goes from 0 to 1. */
export const Arc = ({ radius, width, color, from = 0, to, opacity, testID }: ArcProps) => {
    const circumference = 2 * Math.PI * radius;
    const length = (to - from) * circumference;
    if (length <= 0) return null;

    return (
        <Circle
            cx={CENTER}
            cy={CENTER}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={width}
            strokeOpacity={opacity}
            strokeDasharray={`${length} ${circumference}`}
            strokeDashoffset={-from * circumference}
            transform={`rotate(-90 ${CENTER} ${CENTER})`}
            testID={testID}
        />
    );
};

interface TicksProps {
    /** Minutes into the hour: marks up to here are drawn brighter. */
    minutes: number;
    /** Only the quarter-hour marks, for small rings. */
    quartersOnly?: boolean;
}

/** Clock-face marks every five minutes, longer at each quarter hour. */
export const HourTicks = ({ minutes, quartersOnly = false }: TicksProps) => (
    <>
        {Array.from({ length: 12 }, (_, i) => i * 5)
            .filter((minute) => !quartersOnly || minute % 15 === 0)
            .map((minute) => {
                const angle = (minute / 60) * 2 * Math.PI - Math.PI / 2;
                const quarter = minute % 15 === 0;
                const inner = quarter ? 84 : 88;
                const outer = 97;
                return (
                    <Line
                        key={minute}
                        x1={CENTER + inner * Math.cos(angle)}
                        y1={CENTER + inner * Math.sin(angle)}
                        x2={CENTER + outer * Math.cos(angle)}
                        y2={CENTER + outer * Math.sin(angle)}
                        stroke={minute <= minutes ? colors.textSecondary : colors.textDisabled}
                        strokeWidth={quarter ? 4 : 2}
                        strokeLinecap="round"
                    />
                );
            })}
    </>
);
