import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { closeNotice, Notice, useNoticeStore } from '../store/noticeStore';
import { borderRadius, colors, spacing, typography } from '../theme/theme';

/** Clears the tab bar, on the screens that have one. */
const ABOVE_TAB_BAR = 72;

/** Long enough to read: four seconds, and more for a long text, up to eight. */
export const noticeDuration = ({ title, message = '' }: Pick<Notice, 'title' | 'message'>) =>
    Math.min(8000, Math.max(4000, (title.length + message.length) * 70));

const Bar = ({ notice }: { notice: Notice }) => {
    const insets = useSafeAreaInsets();
    // 0 is below its place and transparent, 1 is in it.
    const [shown] = useState(() => new Animated.Value(0));

    useEffect(() => {
        // A spring with a little bounce, so that the eye catches it.
        Animated.spring(shown, { toValue: 1, friction: 6, useNativeDriver: true }).start();
        const timer = setTimeout(() => closeNotice(notice.id), noticeDuration(notice));
        return () => clearTimeout(timer);
    }, [notice, shown]);

    const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [80, 0] });

    return (
        <View style={[styles.place, { bottom: insets.bottom + ABOVE_TAB_BAR }]} pointerEvents="box-none">
            <Animated.View style={{ opacity: shown, transform: [{ translateY }] }}>
                <Pressable
                    style={styles.bar}
                    onPress={() => closeNotice(notice.id)}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                    testID="notice"
                >
                    <Ionicons name={notice.kind === 'locked' ? 'lock-closed' : 'checkmark-circle'} size={28} color={notice.kind === 'locked' ? colors.primary : colors.success} />
                    <View style={styles.texts}>
                        <Text style={styles.title}>{notice.title}</Text>
                        {!!notice.message && <Text style={styles.message}>{notice.message}</Text>}
                    </View>
                </Pressable>
            </Animated.View>
        </View>
    );
};

/** Draws the notices asked for with showNotice. Mounted once, in the root layout. */
export const NoticeHost = () => {
    const notice = useNoticeStore((state) => state.notice);
    return notice ? <Bar key={notice.id} notice={notice} /> : null;
};

const styles = StyleSheet.create({
    place: { position: 'absolute', left: spacing.m, right: spacing.m },
    // Dark with a neon edge: it is noticed without glaring.
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.m,
        backgroundColor: colors.noticeBg,
        borderWidth: 1.5,
        borderColor: colors.primary,
        borderRadius: borderRadius.l,
        paddingVertical: spacing.m,
        paddingHorizontal: spacing.m,
        elevation: 12,
    },
    texts: { flex: 1 },
    title: { ...typography.bodyBold, color: colors.text },
    message: { ...typography.alert, fontWeight: '400', color: colors.text, marginTop: 2 },
});
