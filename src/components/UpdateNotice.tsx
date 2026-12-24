import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n/useT';
import { ReleaseInfo } from '../services/updateCheck';
import { showDialog } from '../store/dialogStore';
import { availableUpdate, CURRENT_VERSION, useUpdateStore } from '../store/updateStore';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { Button } from './common/Button';
import { Card } from './common/Card';

function useOpenDownload() {
    const { t } = useT();
    return (release: ReleaseInfo) => {
        Linking.openURL(release.downloadUrl).catch(() => showDialog(t('update.openFailed'), undefined, undefined, { tone: 'warning' }));
    };
}

const ReleaseDetails = ({ release }: { release: ReleaseInfo }) => {
    const { t } = useT();
    const openDownload = useOpenDownload();

    return (
        <>
            {release.notes.length > 0 && (
                <View style={styles.notes}>
                    <Text style={styles.notesTitle}>{t('update.whatsNew')}</Text>
                    {release.notes.map((note, index) => (
                        <Text key={index} style={styles.note}>{`• ${note}`}</Text>
                    ))}
                </View>
            )}
            <Button
                title={t('update.download')}
                onPress={() => openDownload(release)}
                style={styles.download}
                testID="update-download"
            />
            <Text style={styles.hint}>{t('update.installHint')}</Text>
        </>
    );
};

/** A quiet notice on the Plan tab when a newer version is published. It can be closed until the next one. */
export const UpdateBanner = () => {
    const { t } = useT();
    const latest = useUpdateStore((state) => state.latest);
    const dismissedVersion = useUpdateStore((state) => state.dismissedVersion);
    const dismiss = useUpdateStore((state) => state.dismiss);

    const update = availableUpdate(latest);
    if (!update || update.version === dismissedVersion) return null;

    return (
        <Card style={styles.banner}>
            <View style={styles.bannerHeader}>
                <Ionicons name="cloud-download-outline" size={20} color={colors.secondary} />
                <Text style={styles.title}>{t('update.available', { version: update.version })}</Text>
                <Pressable
                    onPress={() => dismiss(update.version)}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityLabel={t('update.dismiss')}
                    testID="update-dismiss"
                >
                    <Ionicons name="close" size={20} color={colors.textSecondary} />
                </Pressable>
            </View>
            <ReleaseDetails release={update} />
        </Card>
    );
};

/** The version of the app and a button to look for a newer one, in Profile. */
export const UpdateSettings = () => {
    const { t } = useT();
    const latest = useUpdateStore((state) => state.latest);
    const status = useUpdateStore((state) => state.status);
    const check = useUpdateStore((state) => state.check);
    // "Up to date" only answers a check asked for here.
    const [checkedHere, setCheckedHere] = useState(false);

    const update = availableUpdate(latest);
    const checking = status === 'checking';

    const runCheck = async () => {
        await check();
        setCheckedHere(true);
    };

    return (
        <Card>
            <View style={styles.settingRow}>
                <Text style={styles.settingText}>{t('update.version', { version: CURRENT_VERSION })}</Text>
                <Pressable
                    onPress={runCheck}
                    disabled={checking}
                    accessibilityRole="button"
                    style={styles.checkButton}
                    hitSlop={4}
                    testID="update-check"
                >
                    {checking && <ActivityIndicator size="small" color={colors.primary} />}
                    <Text style={styles.checkText}>{checking ? t('update.checking') : t('update.check')}</Text>
                </Pressable>
            </View>
            {update ? (
                <View style={styles.settingResult}>
                    <Text style={styles.title}>{t('update.available', { version: update.version })}</Text>
                    <ReleaseDetails release={update} />
                </View>
            ) : (
                checkedHere && !checking && (
                    <Text style={[styles.result, status === 'error' && styles.resultError]}>
                        {status === 'error' ? t('update.failed') : t('update.upToDate')}
                    </Text>
                )
            )}
        </Card>
    );
};

const styles = StyleSheet.create({
    banner: { borderColor: colors.secondary },
    bannerHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
    title: { ...typography.bodyBold, color: colors.text, flex: 1 },
    notes: { marginTop: spacing.s },
    notesTitle: { ...typography.caption, color: colors.textSecondary, fontWeight: '700', marginBottom: 2 },
    note: { ...typography.caption, color: colors.textSecondary },
    download: { marginTop: spacing.m },
    hint: { ...typography.caption, color: colors.textDim, marginTop: spacing.s },
    settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m },
    settingText: { ...typography.body, color: colors.text },
    settingResult: { marginTop: spacing.m },
    checkButton: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
        paddingHorizontal: spacing.m,
        paddingVertical: spacing.xs,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.primary,
    },
    checkText: { ...typography.caption, color: colors.primary, fontWeight: '600' },
    result: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.s },
    resultError: { color: colors.error },
});
