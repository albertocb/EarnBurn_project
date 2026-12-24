import { Stack, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../src/components/common/Button';
import { Input } from '../../src/components/common/Input';
import { showDialog } from '../../src/store/dialogStore';
import { useProgramStore } from '../../src/store/programStore';
import { useT } from '../../src/i18n/useT';
import { colors, spacing } from '../../src/theme/theme';

export default function CreateMacrocycle() {
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const createMacrocycle = useProgramStore((state) => state.createMacrocycle);
    const router = useRouter();
    const { t } = useT();

    const handleCreate = async () => {
        if (!name.trim() || saving) return;

        setSaving(true);
        try {
            await createMacrocycle(name);
        } catch {
            setSaving(false);
            showDialog(t('macro.failed'), t('common.nothingSaved'), undefined, { tone: 'warning' });
            return;
        }
        router.back();
    };

    return (
        <SafeAreaView style={styles.container}>
            <Stack.Screen options={{ title: t('macro.title'), headerBackTitle: t('common.cancel') }} />
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.content}>
                <View style={{ flex: 1 }}>
                    <Input
                        label={t('macro.name')}
                        placeholder={t('macro.placeholder')}
                        value={name}
                        onChangeText={setName}
                        autoFocus
                        maxLength={40}
                        returnKeyType="done"
                        onSubmitEditing={handleCreate}
                    />
                </View>
                <Button title={t('macro.create')} onPress={handleCreate} loading={saving} disabled={!name.trim() || saving} />
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    content: { flex: 1, padding: spacing.l },
});
