import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Language, LANGUAGES } from '../i18n';
import { useT } from '../i18n/useT';
import { exportDiscomfortReport } from '../services/discomfortExport';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { DEFAULT_REPORT_PERIOD, REPORT_PERIODS, ReportPeriod } from '../training/discomfortReport';
import { Button } from './common/Button';

interface ExportReportSheetProps {
    visible: boolean;
    onClose: () => void;
}

const Chip = ({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID: string }) => (
    <Pressable
        onPress={onPress}
        style={[styles.chip, selected && styles.chipSelected]}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        testID={testID}
    >
        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
);

/**
 * The discomfort history as a PDF for a physiotherapist: pick the period and
 * the language (theirs may not be the app's), then share it.
 */
export const ExportReportSheet = ({ visible, onClose }: ExportReportSheetProps) => {
    const { t, language: appLanguage } = useT();
    const insets = useSafeAreaInsets();
    const [weeks, setWeeks] = useState<ReportPeriod>(DEFAULT_REPORT_PERIOD);
    const [language, setLanguage] = useState<Language>(appLanguage);
    const [working, setWorking] = useState(false);
    const [failed, setFailed] = useState(false);

    const create = async () => {
        setWorking(true);
        setFailed(false);
        try {
            await exportDiscomfortReport({ weeks, language });
            onClose();
        } catch (e) {
            console.error('Failed to export the discomfort report', e);
            setFailed(true);
        } finally {
            setWorking(false);
        }
    };

    return (
        <Modal visible={visible} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
            <View style={styles.overlay}>
                <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.cancel')} />
                <View style={[styles.sheet, { paddingBottom: spacing.l + insets.bottom }]} testID="export-sheet">
                    <View style={styles.header}>
                        <Text style={styles.title}>{t('export.title')}</Text>
                        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={t('common.cancel')}>
                            <Ionicons name="close" size={24} color={colors.textSecondary} />
                        </Pressable>
                    </View>
                    <Text style={styles.note}>{t('export.hint')}</Text>

                    <Text style={styles.section}>{t('export.period')}</Text>
                    <View style={styles.chips}>
                        {REPORT_PERIODS.map((option) => (
                            <Chip
                                key={option ?? 'all'}
                                label={option === null ? t('export.period.all') : t('export.period.weeks', { n: option })}
                                selected={weeks === option}
                                onPress={() => setWeeks(option)}
                                testID={`export-period-${option ?? 'all'}`}
                            />
                        ))}
                    </View>

                    <Text style={styles.section}>{t('export.language')}</Text>
                    <View style={styles.chips}>
                        {LANGUAGES.map((option) => (
                            <Chip
                                key={option.value}
                                label={option.label}
                                selected={language === option.value}
                                onPress={() => setLanguage(option.value)}
                                testID={`export-language-${option.value}`}
                            />
                        ))}
                    </View>

                    {failed && <Text style={styles.error} testID="export-failed">{t('export.failed')}</Text>}
                    <Button
                        title={working ? t('export.working') : t('export.create')}
                        onPress={create}
                        loading={working}
                        disabled={working}
                        style={styles.button}
                        testID="export-create"
                    />
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay },
    sheet: {
        backgroundColor: colors.surface,
        borderTopLeftRadius: borderRadius.xl,
        borderTopRightRadius: borderRadius.xl,
        padding: spacing.l,
    },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m },
    title: { ...typography.h2, color: colors.text, flex: 1 },
    note: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
    section: { ...typography.bodyBold, color: colors.text, marginTop: spacing.l, marginBottom: spacing.s },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
    chip: {
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.m,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.background,
    },
    chipSelected: { borderColor: colors.primary, backgroundColor: colors.surfaceHighlight },
    chipText: { ...typography.body, fontSize: 14, color: colors.text },
    chipTextSelected: { color: colors.primary },
    error: { ...typography.caption, color: colors.error, marginTop: spacing.m },
    button: { marginTop: spacing.l },
});
