import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { getWarmupFigure } from '../data/exerciseIcons';
import { colors } from '../theme/theme';
import { renderShape } from './ExerciseIllustration';

/** In the pictograms' own units, so the figure from exerciseIcons sits inside the flame. */
const VIEW_BOX = '-2 -6 52 54';

/** Outer flame: a tall center tongue between the raised hands, one tongue on each side. */
const FLAME =
    'M24,-4 C26.5,3 32,7 34,14 C35.5,9.5 37.5,5.5 40.5,1.5 C44.5,9 45.5,18 44.5,27 ' +
    'C43.5,38 35,46.5 24,46.5 C13,46.5 4.5,38 3.5,27 C2.5,18 3.5,9 7.5,1.5 ' +
    'C10.5,5.5 12.5,9.5 14,14 C16,7 21.5,3 24,-4 Z';

/** Brighter core, low behind the body. */
const CORE =
    'M24,12 C27,18 32,23 32,31 C32,39 28.5,44 24,44 C19.5,44 16,39 16,31 ' +
    'C16,26 18.5,22.5 20.5,19.5 C21,22.5 22,24 23.2,25.2 C22.8,21 23,16.5 24,12 Z';

/** The flame is dimmed like pictogram equipment so the athlete reads first. */
const FLAME_OPACITY = 0.5;
const CORE_OPACITY = 0.45;

interface WarmupIconProps {
    size?: number;
    /** Color of the athlete. */
    color?: string;
    /** Whether the flame flickers; off while the warm-up is paused. */
    flicker?: boolean;
}

/** An athlete doing jumping jacks in front of a flame, drawn like the exercise pictograms. */
export const WarmupIcon = ({ size = 64, color = colors.warning, flicker = true }: WarmupIconProps) => {
    const flame = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (!flicker) {
            flame.setValue(1);
            return;
        }

        const step = (toValue: number, duration: number) =>
            Animated.timing(flame, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
        // Uneven steps so the flicker does not look like a metronome.
        const loop = Animated.loop(Animated.sequence([step(1.07, 420), step(0.96, 360), step(1.03, 300), step(1, 380)]));
        loop.start();
        return () => loop.stop();
    }, [flicker, flame]);

    return (
        <View style={{ width: size, height: size }} testID="warmup-icon">
            <Animated.View
                style={[StyleSheet.absoluteFill, { transformOrigin: 'bottom', transform: [{ scaleY: flame }] }]}
            >
                <Svg width={size} height={size} viewBox={VIEW_BOX}>
                    <Defs>
                        <LinearGradient id="warmupFlame" x1="0" y1="1" x2="0" y2="0">
                            <Stop offset="0" stopColor={colors.error} />
                            <Stop offset="1" stopColor={colors.warning} />
                        </LinearGradient>
                        <LinearGradient id="warmupCore" x1="0" y1="1" x2="0" y2="0">
                            <Stop offset="0" stopColor="#FF8A00" />
                            <Stop offset="1" stopColor="#FFE14D" />
                        </LinearGradient>
                    </Defs>
                    <Path d={FLAME} fill="url(#warmupFlame)" fillOpacity={FLAME_OPACITY} />
                    <Path d={CORE} fill="url(#warmupCore)" fillOpacity={CORE_OPACITY} />
                </Svg>
            </Animated.View>
            <Svg width={size} height={size} viewBox={VIEW_BOX} style={StyleSheet.absoluteFill}>
                {getWarmupFigure().map((shape, index) => renderShape(shape, index, color))}
            </Svg>
        </View>
    );
};
