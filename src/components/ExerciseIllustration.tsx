import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, Polyline } from 'react-native-svg';
import { getExerciseIcon, IconShape } from '../data/exerciseIcons';

/** Accent per muscle group + pattern: tile background and pictogram color. */
const GROUP_STYLE: Record<string, { icon: keyof typeof Ionicons.glyphMap; bg: string; color: string }> = {
    'Upper-Push': { icon: 'barbell-outline', bg: 'rgba(212,255,0,0.12)', color: '#D4FF00' },
    'Upper-Pull': { icon: 'fitness-outline', bg: 'rgba(0,229,255,0.12)', color: '#00E5FF' },
    'Upper-Isolation': { icon: 'flash-outline', bg: 'rgba(212,255,0,0.12)', color: '#D4FF00' },
    'Lower-Squat': { icon: 'body-outline', bg: 'rgba(0,255,133,0.12)', color: '#00FF85' },
    'Lower-Hinge': { icon: 'body-outline', bg: 'rgba(0,255,133,0.12)', color: '#00FF85' },
    'Lower-Lunge': { icon: 'walk-outline', bg: 'rgba(0,255,133,0.12)', color: '#00FF85' },
    'Lower-Isolation': { icon: 'body-outline', bg: 'rgba(0,255,133,0.12)', color: '#00FF85' },
    'Core-Isolation': { icon: 'shield-outline', bg: 'rgba(255,193,7,0.12)', color: '#FFC107' },
    'Cardio-Cardio': { icon: 'heart-outline', bg: 'rgba(255,68,68,0.12)', color: '#FF4444' },
    'Full Body-Carry': { icon: 'walk-outline', bg: 'rgba(0,229,255,0.12)', color: '#00E5FF' },
};

const DEFAULT_STYLE = { icon: 'barbell-outline' as const, bg: 'rgba(212,255,0,0.12)', color: '#D4FF00' };

/** Equipment is drawn dimmer than the athlete so the movement reads first. */
const GEAR_OPACITY = 0.5;

export function getGroupStyle(group: string, pattern: string) {
    return GROUP_STYLE[`${group}-${pattern}`] || GROUP_STYLE[`${group}-Isolation`] || DEFAULT_STYLE;
}

interface ExerciseIllustrationProps {
    /** Catalog id; picks the exercise's pictogram. */
    exerciseId?: string;
    /** Muscle group: sets the accent color and the fallback icon. */
    group: string;
    pattern?: string;
    /** Tile size (default 56). */
    size?: number;
}

/** One shape of a pictogram as an SVG element; also used by the warm-up icon. */
export function renderShape(shape: IconShape, index: number, color: string) {
    const opacity = shape.layer === 'gear' ? GEAR_OPACITY : 1;
    if (shape.kind === 'path') {
        return (
            <Polyline
                key={index}
                points={shape.points.map(([x, y]) => `${x},${y}`).join(' ')}
                fill="none"
                stroke={color}
                strokeOpacity={opacity}
                strokeWidth={shape.width}
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        );
    }
    if (shape.kind === 'circle') {
        return shape.filled ? (
            <Circle key={index} cx={shape.center[0]} cy={shape.center[1]} r={shape.r} fill={color} fillOpacity={opacity} />
        ) : (
            <Circle
                key={index}
                cx={shape.center[0]}
                cy={shape.center[1]}
                r={shape.r}
                fill="none"
                stroke={color}
                strokeOpacity={opacity}
                strokeWidth={shape.width}
            />
        );
    }
    return (
        <Ellipse
            key={index}
            cx={shape.center[0]}
            cy={shape.center[1]}
            rx={shape.rx}
            ry={shape.ry}
            fill="none"
            stroke={color}
            strokeOpacity={opacity}
            strokeWidth={shape.width}
        />
    );
}

export const ExerciseIllustration: React.FC<ExerciseIllustrationProps> = ({
    exerciseId,
    group,
    pattern = 'Isolation',
    size = 56,
}) => {
    const { icon: fallbackIcon, bg, color } = getGroupStyle(group, pattern);
    const pictogram = exerciseId ? getExerciseIcon(exerciseId) : undefined;
    const tileStyle = { width: size, height: size, borderRadius: size * 0.22, backgroundColor: bg };

    if (pictogram) {
        const drawingSize = size * 0.84;
        return (
            <View style={[styles.container, tileStyle]} testID="exercise-illustration">
                <Svg width={drawingSize} height={drawingSize} viewBox={pictogram.viewBox.join(' ')} testID="exercise-pictogram">
                    {pictogram.shapes.map((shape, index) => renderShape(shape, index, color))}
                </Svg>
            </View>
        );
    }

    return (
        <View style={[styles.container, tileStyle]} testID="exercise-illustration">
            <Ionicons name={fallbackIcon} size={size * 0.45} color={color} testID="exercise-fallback-icon" />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
});
