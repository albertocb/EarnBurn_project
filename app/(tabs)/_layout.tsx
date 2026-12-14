import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWorkoutDraftStore } from '../../src/store/workoutDraftStore';
import { useT } from '../../src/i18n/useT';
import { colors } from '../../src/theme/theme';

const TAB_BAR_HEIGHT = 60;
const TAB_BAR_PADDING = 8;

export default function TabLayout() {
    // The app draws edge to edge, so the bar has to make room for the system
    // navigation area itself; a fixed height would leave it underneath.
    const insets = useSafeAreaInsets();
    const hasWorkout = useWorkoutDraftStore((state) => state.draft !== null);
    const { t } = useT();

    return (
        <Tabs
            screenOptions={{
                headerShown: false,
                tabBarStyle: {
                    backgroundColor: colors.surface,
                    borderTopColor: colors.border,
                    height: TAB_BAR_HEIGHT + insets.bottom,
                    paddingBottom: TAB_BAR_PADDING + insets.bottom,
                    paddingTop: TAB_BAR_PADDING,
                },
                tabBarActiveTintColor: colors.primary,
                tabBarInactiveTintColor: colors.textDim,
                // The library's default is 10, too small to read at a glance.
                tabBarLabelStyle: { fontSize: 12 },
            }}
        >
            <Tabs.Screen
                name="index"
                options={{
                    title: t('tabs.plan'),
                    tabBarIcon: ({ color, size }) => <Ionicons name="calendar" size={size} color={color} />,
                }}
            />
            <Tabs.Screen
                name="workout"
                options={{
                    title: t('tabs.workout'),
                    tabBarIcon: ({ color, size }) => <Ionicons name="barbell" size={size} color={color} />,
                    // A dot while a workout is in progress.
                    tabBarBadge: hasWorkout ? '' : undefined,
                    tabBarBadgeStyle: { backgroundColor: colors.accent },
                }}
            />
            <Tabs.Screen
                name="profile"
                options={{
                    title: t('tabs.profile'),
                    tabBarIcon: ({ color, size }) => <Ionicons name="person" size={size} color={color} />,
                }}
            />
        </Tabs>
    );
}
