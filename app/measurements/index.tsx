import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import React from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/common/Button';
import { Card } from '../../src/components/common/Card';
import { useMeasurementContext } from '../../src/hooks/useMeasurementContext';
import { describeChange } from '../../src/i18n/measurements';
import { useT } from '../../src/i18n/useT';
import { requestMeasurementReminderPermission } from '../../src/services/measurementReminderService';
import { showDialog } from '../../src/store/dialogStore';
import { useMeasurementStore } from '../../src/store/measurementStore';
import { useSettingsStore } from '../../src/store/settingsStore';
import { useUserStore } from '../../src/store/userStore';
import { colors, spacing, typography } from '../../src/theme/theme';
import { changeSinceBlock, changeSinceFirst, MEASUREMENT_SITES, pointsOf } from '../../src/training/measurements';
import { formatHeight, heightUnit } from '../../src/utils/units';

/** Every measurement with its latest value and how it has changed; tapping one opens its charts. */
export default function MeasurementsScreen() {
    const router = useRouter();
    const { t, language } = useT();
    const entries = useMeasurementStore((state) => state.entries);
    const units = useUserStore((state) => state.profile.units);
    const reminder = useSettingsStore((state) => state.measureReminder);
    const setReminder = useSettingsStore((state) => state.setMeasureReminder);
    const context = useMeasurementContext();
    const unit = heightUnit(units);

    const toggleReminder = async (enabled: boolean) => {
        if (enabled && !(await requestMeasurementReminderPermission())) {
            showDialog(t('gym.denied.title'), t('measure.denied.message'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('gym.denied.open'), onPress: () => Linking.openSettings() },
            ], { tone: 'warning' });
            return;
        }
        setReminder(enabled);
    };

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            <Stack.Screen options={{ title: t('measure.title') }} />
            <Text style={styles.intro}>{t('measure.intro')}</Text>
            <Button title={t('measure.log')} onPress={() => router.push('/measurements/log')} style={styles.log} testID="measure-log" />

            {entries.length === 0 ? (
                <Text style={styles.empty} testID="measure-empty">{t('measure.empty')}</Text>
            ) : (
                <Card style={styles.list}>
                    {MEASUREMENT_SITES.map((site, index) => {
                        const sides = site.places.map(({ place, side }) => ({ place, side, points: pointsOf(entries, place) }));
                        const measured = sides.filter(({ points }) => points.length > 0);
                        const name = t(`measure.site.${site.id}`);
                        return (
                            <Pressable
                                key={site.id}
                                onPress={() => router.push({ pathname: '/measurements/[site]', params: { site: site.id } })}
                                style={[styles.row, index > 0 && styles.rowDivider]}
                                accessibilityRole="button"
                                testID={`measure-site-${site.id}`}
                            >
                                <View style={styles.flex}>
                                    <Text style={styles.name}>{name}</Text>
                                    {measured.length === 0 && <Text style={styles.detail}>{t('measure.none')}</Text>}
                                    {measured.map(({ place, side, points }) => {
                                        const change = changeSinceBlock(points, context?.blockStart ?? null) ?? changeSinceFirst(points);
                                        const parts = [
                                            side && t(`measure.side.${side}`),
                                            change && describeChange(change, units, language),
                                        ].filter(Boolean);
                                        return parts.length > 0 && <Text key={place} style={styles.detail}>{parts.join(' · ')}</Text>;
                                    })}
                                </View>
                                {measured.length > 0 && (
                                    <Text style={styles.value}>
                                        {`${measured.map(({ points }) => formatHeight(points[points.length - 1].value, units)).join(' / ')} ${unit}`}
                                    </Text>
                                )}
                                <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                            </Pressable>
                        );
                    })}
                </Card>
            )}

            <Card>
                <View style={styles.settingRow}>
                    <Text style={[styles.name, styles.flex]}>{t('measure.reminder')}</Text>
                    <Switch
                        value={reminder}
                        onValueChange={toggleReminder}
                        trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                        accessibilityLabel={t('measure.reminder')}
                        testID="measure-reminder"
                    />
                </View>
                <Text style={styles.hint}>{t('measure.reminder.hint')}</Text>
                {reminder && entries.length === 0 && <Text style={styles.hint}>{t('measure.reminder.first')}</Text>}
            </Card>
            <Text style={styles.hint}>{t('measure.disclaimer')}</Text>
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    scroll: { padding: spacing.m },
    flex: { flex: 1 },
    intro: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.m },
    log: { marginBottom: spacing.l },
    empty: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.l },
    list: { paddingVertical: 0 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s, paddingVertical: spacing.m },
    rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
    name: { ...typography.body, color: colors.text },
    detail: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    value: { ...typography.bodyBold, color: colors.text },
    settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m },
    hint: { ...typography.caption, color: colors.textDim, marginTop: spacing.s },
});
