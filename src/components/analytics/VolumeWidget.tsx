import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { VolumeStat } from '../../services/analyticsService';
import { borderRadius, colors, spacing, typography } from '../../theme/theme';
import { useT } from '../../i18n/useT';
import { formatDayMonth } from '../../utils/date';
import { Units, weightUnit } from '../../utils/units';
import { Card } from '../common/Card';

const WEEKS_SHOWN = 5;

interface Props {
    data: VolumeStat[];
    units?: Units;
}

export const VolumeWidget = ({ data, units = 'metric' }: Props) => {
    // Scale to the tallest bar on screen; an old record week must not flatten the rest.
    const visible = data.slice(-WEEKS_SHOWN);
    const maxVol = Math.max(...visible.map(d => d.volume), 1);
    const { t } = useT();

    return (
        <Card style={styles.container}>
            <View style={styles.header}>
                <Ionicons name="bar-chart" size={20} color={colors.primary} />
                <Text style={styles.title}>{t('volume.title', { unit: weightUnit(units) })}</Text>
            </View>

            <View style={styles.chartContainer}>
                {visible.map((stat) => (
                    <View key={stat.date} style={styles.barGroup}>
                        <View style={styles.barTrack}>
                            <View
                                style={[
                                    styles.bar,
                                    { height: `${(stat.volume / maxVol) * 100}%` }
                                ]}
                            />
                        </View>
                        <Text style={styles.label}>{formatDayMonth(stat.date)}</Text>
                    </View>
                ))}
                {data.length === 0 && <Text style={styles.emptyText}>{t('volume.empty')}</Text>}
            </View>
        </Card>
    );
};

const styles = StyleSheet.create({
    container: {
        marginBottom: spacing.m,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: spacing.l,
    },
    title: {
        ...typography.h3,
        marginLeft: spacing.s,
    },
    chartContainer: {
        flexDirection: 'row',
        justifyContent: 'space-around',
        alignItems: 'flex-end',
        height: 150,
        paddingBottom: spacing.s,
    },
    barGroup: {
        alignItems: 'center',
        height: '100%',
        justifyContent: 'flex-end',
        flex: 1,
    },
    barTrack: {
        height: '85%',
        width: 12,
        backgroundColor: colors.surfaceHighlight,
        borderRadius: borderRadius.s,
        justifyContent: 'flex-end',
        overflow: 'hidden',
    },
    bar: {
        width: '100%',
        backgroundColor: colors.primary,
        borderRadius: borderRadius.s,
    },
    label: {
        ...typography.caption,
        marginTop: spacing.xs,
        color: colors.textSecondary,
    },
    emptyText: {
        ...typography.body,
        color: colors.textSecondary,
        position: 'absolute',
        bottom: 70,
        width: '100%',
        textAlign: 'center',
    }
});
