import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { describeRegion, describeZone } from '../i18n/discomfort';
import { useT } from '../i18n/useT';
import { DraftCheckIn, DraftDiscomfort } from '../store/workoutDraftStore';
import { borderRadius, colors, spacing, typography } from '../theme/theme';
import { FollowUp, NEXT_MORNING_ANSWERS, NextMorning } from '../training/discomfort';
import { Card } from './common/Card';

type CheckInKind = 'morning' | 'spot';

interface DiscomfortCheckInProps {
    /** Zones that bothered during the last session, to ask how they were the next morning. */
    followUps: FollowUp[];
    checkIn: DraftCheckIn;
    /** This session's reports. */
    reports: DraftDiscomfort[];
    onFollowUp: (reportIds: string[], answer: NextMorning) => void;
    onNo: (kind: CheckInKind) => void;
    /** Opens the figure to say where. */
    onReport: (kind: CheckInKind) => void;
    onEdit: (reportId: string) => void;
    onDismiss: () => void;
}

const Choice = ({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID?: string }) => (
    <Pressable
        onPress={onPress}
        style={[styles.choice, selected && styles.choiceSelected]}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        testID={testID}
    >
        <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text>
    </Pressable>
);

/**
 * Short questions at the start of a session, shown while some discomfort was
 * reported in the last two weeks: how last session's zones were the next
 * morning, and the two early signs (morning stiffness, pain in one spot).
 * Every question can be left unanswered.
 */
export const DiscomfortCheckIn = ({ followUps, checkIn, reports, onFollowUp, onNo, onReport, onEdit, onDismiss }: DiscomfortCheckInProps) => {
    const { t } = useT();

    const question = (kind: CheckInKind) => {
        const made = reports.filter((report) => report.kind === kind);
        const saidNo = kind === 'morning' ? checkIn.noMorning : checkIn.noSpot;
        return (
            <View style={styles.question} key={kind}>
                <Text style={styles.questionText}>{t(kind === 'morning' ? 'checkIn.morning' : 'checkIn.spot')}</Text>
                {made.length === 0 ? (
                    <View style={styles.choices}>
                        <Choice label={t('common.no')} selected={!!saidNo} onPress={() => onNo(kind)} testID={`check-in-${kind}-no`} />
                        <Choice label={t('common.yes')} selected={false} onPress={() => onReport(kind)} testID={`check-in-${kind}-yes`} />
                    </View>
                ) : (
                    <View style={styles.choices}>
                        {made.map((report) => (
                            <Pressable
                                key={report.id}
                                onPress={() => onEdit(report.id)}
                                style={[styles.choice, styles.choiceSelected]}
                                accessibilityRole="button"
                                accessibilityLabel={t('discomfort.a11y.edit', { zone: describeZone(report, t) })}
                            >
                                <Text style={styles.choiceTextSelected}>{describeRegion(report, t)}</Text>
                            </Pressable>
                        ))}
                        <Pressable onPress={() => onReport(kind)} hitSlop={8} style={styles.another}>
                            <Ionicons name="add" size={16} color={colors.secondary} />
                            <Text style={styles.link}>{t('checkIn.another')}</Text>
                        </Pressable>
                    </View>
                )}
            </View>
        );
    };

    const answered = followUps.some((item) => checkIn.followUps[item.reportIds[0]])
        || checkIn.noMorning || checkIn.noSpot
        || reports.some((report) => report.kind !== 'exercise');

    return (
        <View testID="discomfort-check-in">
        <Card style={styles.card}>
            <Text style={styles.title}>{t('checkIn.title')}</Text>

            {followUps.map((item) => {
                const answer = checkIn.followUps[item.reportIds[0]];
                return (
                    <View style={styles.question} key={item.reportIds[0]}>
                        <Text style={styles.questionText}>{t('checkIn.followUp', { zone: describeRegion(item.zone, t) })}</Text>
                        <View style={styles.choices}>
                            {NEXT_MORNING_ANSWERS.map((option) => (
                                <Choice
                                    key={option}
                                    label={t(`checkIn.nextMorning.${option}`)}
                                    selected={answer === option}
                                    onPress={() => onFollowUp(item.reportIds, option)}
                                    testID={`follow-up-${item.reportIds[0]}-${option}`}
                                />
                            ))}
                        </View>
                    </View>
                );
            })}

            {question('morning')}
            {question('spot')}

            <Pressable onPress={onDismiss} hitSlop={8} style={styles.dismiss} testID="check-in-dismiss">
                <Text style={styles.link}>{t(answered ? 'checkIn.done' : 'checkIn.skip')}</Text>
            </Pressable>
        </Card>
        </View>
    );
};

const styles = StyleSheet.create({
    card: { borderColor: colors.secondary, marginBottom: spacing.l },
    title: { ...typography.bodyBold, color: colors.secondary },
    question: { marginTop: spacing.m },
    questionText: { ...typography.body, color: colors.text, fontSize: 15 },
    choices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.s, marginTop: spacing.s },
    choice: {
        paddingVertical: spacing.xs + 2,
        paddingHorizontal: spacing.m,
        borderRadius: borderRadius.round,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.background,
    },
    choiceSelected: { borderColor: colors.secondary },
    choiceText: { ...typography.body, fontSize: 14, color: colors.text },
    choiceTextSelected: { ...typography.body, fontSize: 14, color: colors.secondary },
    another: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    link: { ...typography.bodyBold, color: colors.secondary, fontSize: 14 },
    dismiss: { alignSelf: 'flex-end', marginTop: spacing.m },
});
