import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n/useT';
import { DialogButton, DialogTone, useDialogStore } from '../store/dialogStore';
import { borderRadius, colors, spacing, typography } from '../theme/theme';

const TONES: Record<DialogTone, { color: string; background: string; icon: keyof typeof Ionicons.glyphMap }> = {
    info: { color: colors.primary, background: colors.primaryBg, icon: 'information-circle-outline' },
    warning: { color: colors.warning, background: colors.warningBg, icon: 'warning-outline' },
    danger: { color: colors.error, background: colors.errorBg, icon: 'trash-outline' },
};

/** Draws the dialogs asked for with showDialog. Mounted once, in the root layout. */
export const DialogHost = () => {
    const { t } = useT();
    const dialog = useDialogStore((state) => state.queue[0]);
    const close = useDialogStore((state) => state.close);

    if (!dialog) return null;

    const tone = dialog.tone ?? (dialog.buttons.some((button) => button.style === 'destructive') ? 'danger' : 'info');
    const { color, background, icon } = TONES[tone];
    const buttons: DialogButton[] = dialog.buttons.length > 0 ? dialog.buttons : [{ text: t('common.ok') }];

    // Actions on top, the way out at the bottom. One of them is filled: the one
    // marked as primary, or else the first action.
    const ordered = [...buttons.filter((b) => b.style !== 'cancel'), ...buttons.filter((b) => b.style === 'cancel')];
    const filled = ordered.find((b) => b.primary) ?? ordered[0];
    const sorted = [filled, ...ordered.filter((b) => b !== filled)];

    const press = (button: DialogButton) => {
        // A second tap before the next render must not answer twice.
        if (useDialogStore.getState().queue[0]?.id !== dialog.id) return;
        close(dialog.id);
        button.onPress?.();
    };

    const dismiss = () => {
        if (!dialog.cancelable || useDialogStore.getState().queue[0]?.id !== dialog.id) return;
        close(dialog.id);
        dialog.onDismiss?.();
    };

    return (
        <Modal
            key={dialog.id}
            visible
            transparent
            animationType="fade"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={dismiss}
        >
            <View style={styles.overlay}>
                <Pressable style={styles.backdrop} onPress={dismiss} accessible={false} testID="dialog-backdrop" />
                <View style={styles.box} accessibilityViewIsModal testID="dialog">
                    <ScrollView style={styles.scroll} contentContainerStyle={styles.content} bounces={false}>
                        <View style={[styles.icon, { backgroundColor: background }]}>
                            <Ionicons name={icon} size={28} color={color} />
                        </View>
                        <Text style={styles.title} accessibilityRole="header">{dialog.title}</Text>
                        {!!dialog.message && <Text style={styles.message}>{dialog.message}</Text>}
                    </ScrollView>
                    <View style={styles.buttons}>
                        {sorted.map((button) => {
                            const isFilled = button === filled;
                            const isCancel = button.style === 'cancel';
                            return (
                                <Pressable
                                    key={button.text}
                                    onPress={() => press(button)}
                                    accessibilityRole="button"
                                    style={({ pressed }) => [
                                        styles.button,
                                        isFilled
                                            ? { backgroundColor: color, borderColor: color }
                                            : isCancel ? styles.cancel : styles.other,
                                        pressed && styles.pressed,
                                    ]}
                                >
                                    <Text style={[styles.buttonText, isFilled && styles.filledText]}>{button.text}</Text>
                                </Pressable>
                            );
                        })}
                    </View>
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.l },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay },
    box: {
        width: '100%',
        maxWidth: 420,
        maxHeight: '90%',
        backgroundColor: colors.surface,
        borderRadius: borderRadius.xl,
        borderWidth: 1,
        borderColor: colors.border,
        padding: spacing.l,
    },
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { alignItems: 'center' },
    icon: {
        width: 56,
        height: 56,
        borderRadius: borderRadius.round,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: spacing.m,
    },
    title: { ...typography.h3, textAlign: 'center' },
    message: { ...typography.body, textAlign: 'center', marginTop: spacing.s, lineHeight: 22 },
    buttons: { gap: spacing.s, marginTop: spacing.l },
    button: {
        minHeight: 52,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: spacing.s,
        paddingHorizontal: spacing.m,
    },
    other: { backgroundColor: colors.surfaceHighlight, borderColor: colors.surfaceHighlight },
    cancel: { backgroundColor: 'transparent', borderColor: colors.dim },
    pressed: { opacity: 0.8 },
    buttonText: { ...typography.button, color: colors.text, textAlign: 'center' },
    filledText: { color: colors.background },
});
