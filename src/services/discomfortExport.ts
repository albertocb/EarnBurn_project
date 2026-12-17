import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { exercises } from '../data/exercises';
import { Language, translate } from '../i18n';
import { athleteRepository } from '../repositories/athleteRepository';
import { workoutRepository } from '../repositories/workoutRepository';
import { buildDiscomfortReport, periodStart, ReportPeriod } from '../training/discomfortReport';
import { toLocalDayKey } from '../utils/date';
import { discomfortReportHtml } from './discomfortReportHtml';

/** The name a profile has until the athlete sets one: not worth printing. */
const DEFAULT_NAME = 'Campeón';

const catalogByName = new Map(exercises.map((exercise) => [exercise.name, exercise]));

/**
 * Builds the discomfort report for a physiotherapist as a PDF and opens the
 * share sheet with it (WhatsApp, mail, print, save). Everything happens on
 * the phone; nothing is uploaded.
 */
export async function exportDiscomfortReport(options: { weeks: ReportPeriod; language: Language }): Promise<void> {
    const { weeks, language } = options;
    const now = new Date();
    const reports = await workoutRepository.getDiscomfortHistory();
    const from = periodStart(reports, now, weeks);
    const [sets, profile] = await Promise.all([workoutRepository.getSetsSince(from.toISOString()), athleteRepository.getProfile()]);

    const data = buildDiscomfortReport({ reports, sets, catalogByName, now, weeks });
    const name = profile?.name?.trim();
    const html = discomfortReportHtml(data, {
        language,
        units: profile?.units ?? 'metric',
        athleteName: name && name !== DEFAULT_NAME ? name : undefined,
    });

    const { uri } = await Print.printToFileAsync({ html });
    // A name that says what it is when it arrives in a chat, instead of a random one.
    const file = new File(Paths.cache, `${translate(language, 'report.fileName')}-${toLocalDayKey(now)}.pdf`);
    if (file.exists) file.delete();
    new File(uri).move(file);

    await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: translate(language, 'report.title'),
    });
}
