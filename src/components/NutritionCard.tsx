import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { addDays, localDate, read, watch, type DailyIntakeRow, type ReadResult } from 'shared-health-contract';
import { useT } from '../i18n/useT';
import { colors, spacing, typography } from '../theme/theme';
import { formatDecimal } from '../utils/number';
import { Card } from './common/Card';

/** Days Pollo y Arroz shares; any of them tells that sharing is on. */
const SHARED_DAYS = 28;

/** Reads the totals again on focus, when the app comes back and whenever Pollo y Arroz updates them. */
function useDailyIntake(): { result: ReadResult<DailyIntakeRow> | null; today: string } {
    const [state, setState] = useState<{ result: ReadResult<DailyIntakeRow> | null; today: string }>(() => ({ result: null, today: localDate() }));

    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            let unwatch: (() => void) | null = null;
            const load = async () => {
                const today = localDate();
                const result = await read('polloyarroz', 'daily_intake', { from: addDays(-SHARED_DAYS), to: today });
                if (!cancelled) setState({ result, today });
            };
            const start = () => {
                // Null while the other app is not installed: tried again on the way back.
                unwatch ??= watch('polloyarroz', 'daily_intake', () => void load());
                void load();
            };
            start();
            const appState = AppState.addEventListener('change', (s) => {
                if (s === 'active') start();
            });
            return () => {
                cancelled = true;
                unwatch?.();
                appState.remove();
            };
        }, [])
    );
    return state;
}

/**
 * Today's totals as logged in Pollo y Arroz, on the same phone. Only totals:
 * neither what was eaten nor when. Shown once sharing is turned on there.
 */
export const NutritionCard = () => {
    const { t, language } = useT();
    const { result, today } = useDailyIntake();

    if (result?.status === 'incompatible') {
        return (
            <Card>
                <Text style={styles.title}>{t('nutrition.title')}</Text>
                <Text style={styles.detail}>{t('nutrition.incompatible')}</Text>
            </Card>
        );
    }
    if (result?.status !== 'ok' || result.rows.length === 0) return null;

    const n = (value: number, decimals = false) => {
        const text = decimals ? formatDecimal(value) : String(Math.round(value));
        return language === 'es' ? text.replace('.', ',') : text;
    };
    const row = result.rows.find((r) => r.date === today);
    const extras = row
        ? [
            row.water_ml != null && t('nutrition.water', { n: n(row.water_ml) }),
            row.caffeine_mg != null && t('nutrition.caffeine', { n: n(row.caffeine_mg) }),
            row.creatine_g != null && t('nutrition.creatine', { n: n(row.creatine_g, true) }),
            row.collagen_g != null && t('nutrition.collagen', { n: n(row.collagen_g, true) }),
            row.vitamin_c_mg != null && t('nutrition.vitaminC', { n: n(row.vitamin_c_mg) }),
            row.vitamin_d_ug != null && t('nutrition.vitaminD', { n: n(row.vitamin_d_ug, true) }),
        ].filter((text) => text !== false)
        : [];
    const amount = (eaten: number, target: number | null) =>
        target == null ? n(eaten) : t('nutrition.ofTarget', { eaten: n(eaten), target: n(target) });

    return (
        <Card>
            <Text style={styles.title}>{t('nutrition.title')}</Text>
            {row ? (
                <>
                    <View style={styles.row}>
                        <Text style={styles.main}>{amount(row.kcal, row.kcal_target)} kcal</Text>
                        <Text style={styles.main}>{t('nutrition.protein', { amount: amount(row.protein_g, row.protein_target_g) })}</Text>
                    </View>
                    <Text style={styles.detail}>{t('nutrition.carbsFat', { carbs: n(row.carbs_g), fat: n(row.fat_g) })}</Text>
                    {extras.length > 0 && <Text style={styles.detail}>{extras.join(' • ')}</Text>}
                </>
            ) : (
                <Text style={styles.detail}>{t('nutrition.nothingToday')}</Text>
            )}
            <Text style={styles.source}>{t('nutrition.source')}</Text>
        </Card>
    );
};

const styles = StyleSheet.create({
    title: { ...typography.bodyBold, color: colors.text, marginBottom: spacing.s },
    row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.m, marginBottom: spacing.xs },
    main: { ...typography.bodyBold, color: colors.primary },
    detail: { ...typography.caption, color: colors.textSecondary },
    source: { ...typography.caption, color: colors.textDim, marginTop: spacing.s },
});
