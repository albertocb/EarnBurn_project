import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DialogHost } from '../src/components/DialogHost';
import { NoticeHost } from '../src/components/NoticeHost';
import { useRunMigrations } from '../src/db/migrations';
import { useAutoBackup } from '../src/hooks/useAutoBackup';
import { useBodySharingSync } from '../src/hooks/useBodySharingSync';
import { useGymReminderSync } from '../src/hooks/useGymReminderSync';
import { useMeasurementReminderSync } from '../src/hooks/useMeasurementReminderSync';
import { useSessionCheck } from '../src/hooks/useSessionCheck';
import { useTrainingDaysSync } from '../src/hooks/useTrainingDaysSync';
import { useMeasurementStore } from '../src/store/measurementStore';
import { useProgramStore } from '../src/store/programStore';
import { useTimerStore } from '../src/store/timerStore';
import { useUpdateStore } from '../src/store/updateStore';
import { useUserStore } from '../src/store/userStore';
import { useWorkoutDraftStore } from '../src/store/workoutDraftStore';
import { colors } from '../src/theme/theme';

export default function RootLayout() {
    const { success, error } = useRunMigrations();
    useGymReminderSync(success);
    useAutoBackup(success);
    useTrainingDaysSync(success);
    useMeasurementReminderSync(success);
    useBodySharingSync(success);
    useSessionCheck(success);

    useEffect(() => {
        if (success) {
            // Initialize stores once DB is ready
            useUserStore.getState().init();
            useProgramStore.getState().init();
            useMeasurementStore.getState().init();

            // The session clock is restored with the workout it belongs to.
            // Without one, a clock left running by a previous launch is stale.
            if (!useWorkoutDraftStore.getState().draft) {
                useTimerStore.getState().stop();
            }
        }
    }, [success]);

    // Look for a newer release when the app opens or comes back to the
    // foreground; the store keeps it to once a day.
    useEffect(() => {
        useUpdateStore.getState().checkIfDue();
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') useUpdateStore.getState().checkIfDue();
        });
        return () => subscription.remove();
    }, []);

    if (error) {
        return (
            <SafeAreaProvider>
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
                    <Text style={{ color: colors.error }}>Migration Error: {error.message}</Text>
                    <Text style={{ color: colors.textDim, fontSize: 12, marginTop: 10, padding: 20 }}>
                        {JSON.stringify(error, null, 2)}
                    </Text>
                </View>
            </SafeAreaProvider>
        );
    }

    if (!success) {
        return (
            <SafeAreaProvider>
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
                    <ActivityIndicator size="large" color={colors.primary} />
                </View>
            </SafeAreaProvider>
        );
    }

    return (
        <SafeAreaProvider>
            <View style={{ flex: 1, backgroundColor: colors.background }}>
                <StatusBar style="light" />
                <Stack
                    screenOptions={{
                        headerStyle: { backgroundColor: colors.background },
                        headerTintColor: colors.text,
                        headerTitleStyle: { fontWeight: 'bold' },
                        contentStyle: { backgroundColor: colors.background },
                        headerShown: true,
                        headerTitleAlign: 'center',
                        headerShadowVisible: false,
                    }}
                >
                    <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                    <Stack.Screen name="workout/discomfort" options={{ title: '' }} />
                    <Stack.Screen name="gym-schedule" options={{ title: '' }} />
                    <Stack.Screen name="days-off" options={{ title: '' }} />
                    <Stack.Screen name="backup" options={{ title: '' }} />
                    <Stack.Screen name="measurements/index" options={{ title: '' }} />
                    <Stack.Screen name="measurements/log" options={{ title: '' }} />
                    <Stack.Screen name="measurements/[site]" options={{ title: '' }} />
                    <Stack.Screen
                        name="workout/warmup"
                        options={{
                            title: 'Warm Up',
                            headerShown: false,
                            gestureEnabled: false,
                        }}
                    />
                </Stack>
                <NoticeHost />
                <DialogHost />
            </View>
        </SafeAreaProvider>
    );
}
