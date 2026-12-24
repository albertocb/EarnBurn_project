import { Ionicons } from '@expo/vector-icons';
import { Directory } from 'expo-file-system';
import { Stack } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { AppScreen } from '../src/components/AppScreen';
import { Button } from '../src/components/common/Button';
import { Card } from '../src/components/common/Card';
import { BackupError } from '../src/db/backupData';
import { dateLocale, Language } from '../src/i18n';
import { useT } from '../src/i18n/useT';
import { folderLabel } from '../src/services/backupSchedule';
import {
    autoBackupWriter,
    closeBackup,
    exportBackupToFolder,
    isPickerCancelled,
    pickBackup,
    restoreBackup,
    shareBackup,
} from '../src/services/backupService';
import { useBackupStore } from '../src/store/backupStore';
import { showDialog } from '../src/store/dialogStore';
import { useGymScheduleStore } from '../src/store/gymScheduleStore';
import { useMeasurementStore } from '../src/store/measurementStore';
import { showNotice } from '../src/store/noticeStore';
import { useProgramStore } from '../src/store/programStore';
import { useSettingsStore } from '../src/store/settingsStore';
import { useTimerStore } from '../src/store/timerStore';
import { useUserStore } from '../src/store/userStore';
import { useWorkoutDraftStore } from '../src/store/workoutDraftStore';
import { colors, spacing, typography } from '../src/theme/theme';

type Busy = 'export' | 'share' | 'restore' | 'folder' | null;

function formatBackupDate(value: string | number, language: Language): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString(dateLocale(language), {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

/** Brings every store in line with the database and settings just restored. */
async function reloadStores() {
    useWorkoutDraftStore.getState().clearDraft();
    useTimerStore.getState().stop();
    await Promise.all([useSettingsStore.persist.rehydrate(), useGymScheduleStore.persist.rehydrate()]);
    useProgramStore.getState().reset();
    useUserStore.getState().reset();
    useMeasurementStore.getState().reset();
    await Promise.all([
        useProgramStore.getState().init(),
        useUserStore.getState().init(),
        useMeasurementStore.getState().init(),
    ]);
}

/**
 * Exporting, restoring and the daily automatic backup. Everything stays on
 * the phone, in the folders the athlete picks; nothing is uploaded.
 */
export default function BackupScreen() {
    const { t, language } = useT();
    const backup = useBackupStore();
    const [busy, setBusy] = useState<Busy>(null);

    const failed = (title: string, message: string, error: unknown) => {
        console.error(title, error);
        showDialog(title, message, undefined, { tone: 'warning' });
    };

    const exportToPhone = async () => {
        setBusy('export');
        try {
            const result = await exportBackupToFolder(backup.lastExportFolderUri);
            if (!result) return;
            backup.setLastExportFolder(result.folderUri);
            showNotice(
                t('backup.export.done'),
                t('backup.export.doneMessage', { file: result.fileName, folder: folderLabel(result.folderUri) })
            );
        } catch (e) {
            failed(t('backup.export.failed'), t('backup.export.failedMessage'), e);
        } finally {
            setBusy(null);
        }
    };

    const share = async () => {
        setBusy('share');
        try {
            await shareBackup(t('backup.share.title'));
        } catch (e) {
            failed(t('backup.export.failed'), t('backup.export.failedMessage'), e);
        } finally {
            setBusy(null);
        }
    };

    const restore = async () => {
        setBusy('restore');
        let picked: Awaited<ReturnType<typeof pickBackup>>;
        try {
            picked = await pickBackup();
        } catch (e) {
            setBusy(null);
            if (e instanceof BackupError) {
                showDialog(t('backup.restore.failed'), t(e.code === 'newerApp' ? 'backup.restore.newerApp' : 'backup.restore.notBackup'), undefined, { tone: 'warning' });
            } else {
                failed(t('backup.restore.failed'), t('backup.restore.failedMessage'), e);
            }
            return;
        }
        if (!picked) {
            setBusy(null);
            return;
        }
        const chosen = picked;
        let settled = false;
        const dropChoice = () => {
            if (settled) return;
            settled = true;
            closeBackup(chosen);
            setBusy(null);
        };

        showDialog(
            t('backup.restore.confirmTitle'),
            t('backup.restore.confirmMessage', {
                date: formatBackupDate(chosen.info.createdAt, language),
                version: chosen.info.appVersion,
            }),
            [
                {
                    text: t('common.cancel'),
                    style: 'cancel',
                    onPress: dropChoice,
                },
                {
                    text: t('backup.restore.confirm'),
                    style: 'destructive',
                    onPress: async () => {
                        if (settled) return;
                        settled = true;
                        try {
                            await restoreBackup(chosen);
                        } catch (e) {
                            setBusy(null);
                            failed(t('backup.restore.failed'), t('backup.restore.failedMessage'), e);
                            return;
                        }
                        await reloadStores();
                        setBusy(null);
                        showNotice(t('backup.restore.done'), t('backup.restore.doneMessage'));
                    },
                },
            ],
            {
                cancelable: true,
                onDismiss: dropChoice,
            }
        );
    };

    const pickFolder = async (): Promise<string | null> => {
        try {
            const folder = await Directory.pickDirectoryAsync(backup.folderUri ?? undefined);
            return folder.uri;
        } catch (e) {
            if (!isPickerCancelled(e)) failed(t('backup.export.failed'), t('backup.export.failedMessage'), e);
            return null;
        }
    };

    /** Turns the daily backup on in `folderUri` and writes today's copy at once. */
    const startAuto = (folderUri: string) => {
        backup.setAuto(true, folderUri);
        useBackupStore.getState().runAutoIfDue(autoBackupWriter);
    };

    const toggleAuto = async (enabled: boolean) => {
        if (!enabled) {
            backup.setAuto(false);
            return;
        }
        if (backup.folderUri && !backup.lastAutoFailed) {
            startAuto(backup.folderUri);
            return;
        }
        setBusy('folder');
        const folderUri = await pickFolder();
        setBusy(null);
        if (folderUri) startAuto(folderUri);
    };

    const changeFolder = async () => {
        setBusy('folder');
        const folderUri = await pickFolder();
        setBusy(null);
        if (folderUri) startAuto(folderUri);
    };

    return (
        <AppScreen contentContainerStyle={styles.scroll}>
            <Stack.Screen options={{ title: t('backup.title') }} />

            <Card>
                <View style={styles.heading}>
                    <Ionicons name="download-outline" size={22} color={colors.primary} />
                    <Text style={styles.cardTitle}>{t('backup.export.title')}</Text>
                </View>
                <Text style={styles.hint}>{t('backup.export.hint')}</Text>
                <Button
                    title={t('backup.export.save')}
                    onPress={exportToPhone}
                    loading={busy === 'export'}
                    disabled={busy !== null}
                    style={styles.button}
                    testID="backup-export"
                />
                <Button
                    title={t('backup.export.share')}
                    variant="secondary"
                    onPress={share}
                    loading={busy === 'share'}
                    disabled={busy !== null}
                    style={styles.button}
                    testID="backup-share"
                />
            </Card>

            <Card>
                <View style={styles.settingRow}>
                    <View style={[styles.heading, styles.flex]}>
                        <Ionicons name="time-outline" size={22} color={colors.secondary} />
                        <Text style={[styles.cardTitle, styles.flex]}>{t('backup.auto.title')}</Text>
                    </View>
                    <Switch
                        value={backup.autoEnabled}
                        onValueChange={toggleAuto}
                        disabled={busy !== null}
                        trackColor={{ false: colors.surfaceHighlight, true: colors.primary }}
                        testID="backup-auto"
                    />
                </View>
                <Text style={styles.hint}>{t('backup.auto.hint')}</Text>
                {backup.autoEnabled && backup.folderUri && (
                    <>
                        <View style={styles.divider} />
                        <Text style={styles.settingText} testID="backup-folder">
                            {t('backup.auto.folder', { folder: folderLabel(backup.folderUri) })}
                        </Text>
                        <Text style={styles.hint} testID="backup-last">
                            {backup.lastAutoAt
                                ? t('backup.auto.last', { date: formatBackupDate(backup.lastAutoAt, language) })
                                : t('backup.auto.never')}
                        </Text>
                        {backup.lastAutoFailed && <Text style={styles.alert}>{t('backup.auto.failed')}</Text>}
                        <Button
                            title={t('backup.auto.change')}
                            variant="outline"
                            onPress={changeFolder}
                            disabled={busy !== null}
                            style={styles.button}
                            testID="backup-change-folder"
                        />
                    </>
                )}
            </Card>

            <Card>
                <View style={styles.heading}>
                    <Ionicons name="refresh-outline" size={22} color={colors.warning} />
                    <Text style={styles.cardTitle}>{t('backup.restore.title')}</Text>
                </View>
                <Text style={styles.hint}>{t('backup.restore.hint')}</Text>
                <Button
                    title={t('backup.restore.pick')}
                    variant="outline"
                    onPress={restore}
                    loading={busy === 'restore'}
                    disabled={busy !== null}
                    style={styles.button}
                    testID="backup-restore"
                />
            </Card>
        </AppScreen>
    );
}

const styles = StyleSheet.create({
    scroll: { padding: spacing.m },
    flex: { flex: 1 },
    heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
    cardTitle: { ...typography.bodyBold, color: colors.text },
    settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.m },
    settingText: { ...typography.body, color: colors.text },
    hint: { ...typography.caption, color: colors.textDim, marginTop: spacing.s },
    alert: { ...typography.alert, color: colors.warning, marginTop: spacing.s },
    divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.m },
    button: { marginTop: spacing.m },
});
