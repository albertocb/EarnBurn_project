/*
 * The discomfort report (src/training/discomfortReport.ts) as an A4 HTML page
 * for expo-print, in the language picked when exporting, which may differ from
 * the app's. Page 1 is the summary a physiotherapist reads in a minute; the
 * detail starts on page 2.
 */
import { Language, MessageKey, Params, PluralKey, translate, translatePlural } from '../i18n';
import { localizeExerciseName } from '../i18n/content';
import { describeRegion, describeSpot, describeZone } from '../i18n/discomfort';
import { formatScore } from '../training/discomfort';
import { ActiveZone, ChartBar, DiscomfortReportData, ReportEntry, ReportSet, ScoreRange } from '../training/discomfortReport';
import { formatWeight, Units, weightUnit } from '../utils/units';

/** English dates in the British style: the report may go to a physiotherapist in the UK. */
const REPORT_LOCALE: Record<Language, string> = { en: 'en-GB', es: 'es-ES' };

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]);

const formatRange = (range: ScoreRange | null) =>
    !range ? '—' : range.min === range.max ? `${range.min}/10` : `${range.min}–${range.max}/10`;

/** "60 kg × 8, 8, 7", or each set when the weight changed: "60 × 8, 65 × 6 kg". */
export function formatSets(sets: ReportSet[], units: Units, bodyweight: string): string {
    if (sets.length === 0) return '';
    const unit = weightUnit(units);
    const amount = (set: ReportSet) => (set.holdSeconds !== null ? `${set.reps} × ${set.holdSeconds} s` : `${set.reps}`);
    const weights = new Set(sets.map((set) => set.weight));
    if (weights.size === 1) {
        const weight = sets[0].weight;
        const load = weight > 0 ? `${formatWeight(weight, units)} ${unit}` : bodyweight;
        const holds = sets[0].holdSeconds !== null;
        return `${load}${holds ? ': ' : ' × '}${sets.map(amount).join(', ')}`;
    }
    return `${sets.map((set) => `${set.weight > 0 ? formatWeight(set.weight, units) : '0'} × ${amount(set)}`).join(', ')} ${unit}`;
}

const STYLE = `
@page { size: A4; margin: 14mm 14mm 14mm 14mm; }
* { box-sizing: border-box; }
body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #1a1a1a; font-size: 10pt; line-height: 1.35; margin: 0; }
h1 { font-size: 16pt; margin: 0 0 2pt; }
h2 { font-size: 11.5pt; margin: 12pt 0 5pt; padding-bottom: 2pt; border-bottom: 1px solid #ccc; }
.meta { color: #444; margin: 0; }
.note { color: #555; font-size: 8.5pt; margin: 3pt 0 0; }
.physio { margin: 8pt 0 0; padding: 5pt 8pt; border-left: 3px solid #c62828; background: #fdecea; }
table { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
th { text-align: left; font-weight: 600; color: #444; border-bottom: 1px solid #999; padding: 3pt 4pt; vertical-align: bottom; }
td { border-bottom: 1px solid #e3e3e3; padding: 4pt 4pt; vertical-align: top; }
td.num { white-space: nowrap; }
.zone { font-weight: 600; }
.sub { color: #555; font-size: 8pt; }
.up { color: #c62828; font-weight: 600; }
.down { color: #2e7d32; font-weight: 600; }
.charts { display: flex; flex-wrap: wrap; gap: 8pt 14pt; }
.chart { width: 48%; page-break-inside: avoid; }
.chart h3 { font-size: 9.5pt; margin: 0 0 2pt; }
.legend { font-size: 7.5pt; color: #555; margin-top: 1pt; }
.legend span { white-space: nowrap; margin-right: 8pt; }
.swatch { display: inline-block; width: 8pt; height: 8pt; vertical-align: -1pt; margin-right: 2pt; }
ul { margin: 0; padding-left: 14pt; }
li { margin: 1.5pt 0; }
.page2 { page-break-before: always; }
.entry td { font-size: 8.6pt; }
.quote { font-style: italic; color: #333; }
.footer { color: #777; font-size: 7.5pt; margin-top: 10pt; }
`;

const PAIN = '#e65100';
const RANGE = '#ffcc80';
const LOAD = '#1565c0';

/** Bars of the worst discomfort and a line of the heaviest set, side by side in time. */
function chartSvg(bars: ChartBar[], dateLabel: (iso: string) => string, units: Units): string {
    const width = 330;
    const height = 132;
    const left = 22;
    const right = 34;
    const top = 8;
    const bottom = 20;
    const plotW = width - left - right;
    const plotH = height - top - bottom;
    const slot = plotW / bars.length;
    const barW = Math.max(3, slot * 0.6);
    const y = (score: number) => top + plotH - (score / 10) * plotH;
    const parts: string[] = [];

    for (const tick of [0, 5, 10]) {
        parts.push(`<line x1="${left}" x2="${left + plotW}" y1="${y(tick)}" y2="${y(tick)}" stroke="#e0e0e0" stroke-width="0.6"/>`);
        parts.push(`<text x="${left - 4}" y="${y(tick) + 3}" font-size="7" text-anchor="end" fill="${PAIN}">${tick}</text>`);
    }

    bars.forEach((bar, index) => {
        const x = left + index * slot + (slot - barW) / 2;
        if (bar.pain) {
            if (bar.pain.min === bar.pain.max) {
                parts.push(`<rect x="${x.toFixed(1)}" y="${y(bar.pain.max).toFixed(1)}" width="${barW.toFixed(1)}" height="${(y(0) - y(bar.pain.max)).toFixed(1)}" fill="${PAIN}"/>`);
            } else {
                parts.push(`<rect x="${x.toFixed(1)}" y="${y(bar.pain.max).toFixed(1)}" width="${barW.toFixed(1)}" height="${(y(0) - y(bar.pain.max)).toFixed(1)}" fill="${RANGE}"/>`);
                parts.push(`<rect x="${x.toFixed(1)}" y="${y(bar.pain.min).toFixed(1)}" width="${barW.toFixed(1)}" height="${(y(0) - y(bar.pain.min)).toFixed(1)}" fill="${PAIN}" opacity="0.55"/>`);
            }
        } else if (bar.reported) {
            parts.push(`<circle cx="${(x + barW / 2).toFixed(1)}" cy="${(y(0) - 3).toFixed(1)}" r="2.2" fill="none" stroke="${PAIN}" stroke-width="1"/>`);
        }
    });

    const loads = bars.map((bar) => bar.load).filter((load): load is number => load !== null && load > 0);
    if (loads.length > 0) {
        let low = Math.min(...loads);
        let high = Math.max(...loads);
        const pad = Math.max((high - low) * 0.15, high * 0.05, 1);
        low = Math.max(0, low - pad);
        high += pad;
        const ly = (load: number) => top + plotH - ((load - low) / (high - low)) * plotH;
        const points = bars
            .map((bar, index) => (bar.load !== null && bar.load > 0 ? `${(left + index * slot + slot / 2).toFixed(1)},${ly(bar.load).toFixed(1)}` : null))
            .filter((point): point is string => point !== null);
        if (points.length > 1) parts.push(`<polyline points="${points.join(' ')}" fill="none" stroke="${LOAD}" stroke-width="1.4"/>`);
        for (const point of points) {
            const [cx, cy] = point.split(',');
            parts.push(`<circle cx="${cx}" cy="${cy}" r="2" fill="${LOAD}"/>`);
        }
        for (const value of [low, high]) {
            parts.push(`<text x="${left + plotW + 4}" y="${ly(value) + 3}" font-size="7" fill="${LOAD}">${formatWeight(Math.round(value), units)}</text>`);
        }
    }

    const ticks = bars.length <= 4 ? bars.map((_, index) => index) : [0, Math.floor((bars.length - 1) / 2), bars.length - 1];
    for (const index of ticks) {
        const x = left + index * slot + slot / 2;
        parts.push(`<text x="${x.toFixed(1)}" y="${height - 6}" font-size="7" text-anchor="middle" fill="#666">${escapeHtml(dateLabel(bars[index].start))}</text>`);
    }
    parts.push(`<line x1="${left}" x2="${left + plotW}" y1="${y(0)}" y2="${y(0)}" stroke="#999" stroke-width="0.8"/>`);

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%">${parts.join('')}</svg>`;
}

/** The report as a whole HTML document. */
export function discomfortReportHtml(
    data: DiscomfortReportData,
    options: { language: Language; units: Units; athleteName?: string }
): string {
    const { language, units } = options;
    const t = (key: MessageKey, params?: Params) => translate(language, key, params);
    const tp = (key: PluralKey, count: number, params?: Params) => translatePlural(language, key, count, params);
    const locale = REPORT_LOCALE[language];
    const now = new Date(data.to);
    const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
    const shortDate = (iso: string) => {
        const value = new Date(iso);
        return value.toLocaleDateString(locale, {
            day: 'numeric',
            month: 'short',
            ...(value.getFullYear() === now.getFullYear() ? {} : { year: '2-digit' }),
        });
    };
    const exerciseName = (name: string) => escapeHtml(localizeExerciseName(name, language));
    const region = (zone: ActiveZone['zone']) => escapeHtml(describeRegion(zone, t));

    const html: string[] = [];
    html.push(`<!DOCTYPE html><html lang="${language}"><head><meta charset="utf-8"><title>${escapeHtml(t('report.title'))}</title><style>${STYLE}</style></head><body>`);

    // Header
    html.push(`<h1>${escapeHtml(t('report.title'))}</h1>`);
    if (options.athleteName) html.push(`<p class="meta">${escapeHtml(t('report.athlete', { name: options.athleteName }))}</p>`);
    html.push(`<p class="meta">${escapeHtml(t('report.period', { from: date(data.from), to: date(data.to) }))}</p>`);
    html.push(`<p class="note">${escapeHtml(t('report.disclaimer'))} ${escapeHtml(t('report.scale'))}${data.hasRanges ? ` ${escapeHtml(t('report.scale.ranges'))}` : ''}</p>`);

    if (data.physio.length > 0) {
        const items = data.physio.map((item) => escapeHtml(t(`physio.${item.reason}`, { zone: describeRegion(item.zone, t) })));
        html.push(`<div class="physio"><strong>${escapeHtml(t('report.physio'))}</strong> ${items.join(' ')}</div>`);
    }

    // Current zones
    html.push(`<h2>${escapeHtml(t('report.active'))}</h2>`);
    if (data.active.length === 0) {
        html.push(`<p>${escapeHtml(t('report.active.none'))}</p>`);
    } else {
        html.push('<table><thead><tr>');
        for (const key of ['zone', 'dates', 'sessions', 'worst', 'latest', 'trend', 'warmup', 'nextMorning', 'exercises'] as const) {
            html.push(`<th>${escapeHtml(t(`report.col.${key}`))}</th>`);
        }
        html.push('</tr></thead><tbody>');
        for (const zone of data.active) {
            const spots = zone.spots.map((spot) => describeSpot({ ...zone.zone, spot }, t)).filter((text): text is string => !!text);
            const answeredNextMorning = zone.nextMorning.fine + zone.nextMorning.same + zone.nextMorning.worse;
            const trend = zone.trend ? `<span class="${zone.trend}">${escapeHtml(t(`report.trend.${zone.trend}`))}</span>` : '—';
            html.push('<tr>');
            html.push(`<td><div class="zone">${region(zone.zone)}</div>${spots.length > 0 ? `<div class="sub">${escapeHtml(spots.join('; '))}</div>` : ''}${
                zone.mornings.count > 0 ? `<div class="sub">${escapeHtml(t('report.mornings', { n: zone.mornings.count, worse: zone.mornings.worse }))}</div>` : ''
            }</td>`);
            html.push(`<td class="num">${escapeHtml(shortDate(zone.firstDate))} – ${escapeHtml(shortDate(zone.lastDate))}</td>`);
            html.push(`<td class="num">${zone.sessions}</td>`);
            html.push(`<td class="num">${formatRange(zone.worst)}</td>`);
            html.push(`<td class="num">${formatRange(zone.latest)}</td>`);
            html.push(`<td class="num">${trend}</td>`);
            html.push(`<td class="num">${zone.eased.yes + zone.eased.no > 0 ? escapeHtml(t('report.count.yesNo', zone.eased)) : '—'}</td>`);
            html.push(`<td>${answeredNextMorning > 0 ? escapeHtml(t('report.count.nextMorning', zone.nextMorning)) : '—'}</td>`);
            html.push(`<td>${zone.exercises.length > 0 ? zone.exercises.map((item) => `${exerciseName(item.name)} (${item.count})`).join(', ') : '—'}</td>`);
            html.push('</tr>');
        }
        html.push('</tbody></table>');

        // Evolution
        html.push(`<h2>${escapeHtml(t('report.chart.title'))}</h2><div class="charts">`);
        const hasRangeBars = data.active.some((zone) => zone.bars.some((bar) => bar.pain && bar.pain.min !== bar.pain.max));
        for (const zone of data.active) {
            const legend = [`<span><i class="swatch" style="background:${PAIN}"></i>${escapeHtml(tp('report.chart.pain', data.barDays / 7))}</span>`];
            if (hasRangeBars) legend.push(`<span><i class="swatch" style="background:${RANGE}"></i>${escapeHtml(t('report.chart.range'))}</span>`);
            if (zone.bars.some((bar) => !bar.pain && bar.reported)) {
                legend.push(`<span>○ ${escapeHtml(t('report.chart.reported'))}</span>`);
            }
            if (zone.chartExercise && zone.bars.some((bar) => bar.load !== null && bar.load > 0)) {
                legend.push(`<span><i class="swatch" style="background:${LOAD}"></i>${escapeHtml(t('report.chart.load', {
                    exercise: localizeExerciseName(zone.chartExercise, language),
                    unit: weightUnit(units),
                }))}</span>`);
            }
            html.push(`<div class="chart"><h3>${escapeHtml(describeZone({ ...zone.zone, spot: zone.spots.length === 1 ? zone.spots[0] : undefined }, t))}</h3>`);
            html.push(chartSvg(zone.bars, shortDate, units));
            html.push(`<div class="legend">${legend.join('')}</div></div>`);
        }
        html.push('</div>');
    }

    if (data.settled.length > 0) {
        html.push(`<h2>${escapeHtml(t('report.settled'))}</h2><ul>`);
        for (const zone of data.settled) {
            html.push(`<li>${escapeHtml(tp('report.settled.line', zone.count, {
                zone: describeRegion(zone.zone, t),
                first: shortDate(zone.firstDate),
                last: shortDate(zone.lastDate),
            }))}</li>`);
        }
        html.push('</ul>');
    }

    // Page 2: what the app changed, then every report.
    if (data.changes.length > 0 || data.entries.length > 0) {
        html.push('<div class="page2">');
        if (data.changes.length > 0) {
            html.push(`<h2>${escapeHtml(t('report.changes'))}</h2><ul>`);
            for (const change of data.changes) {
                const text = t(`report.change.${change.kind}`, {
                    zone: describeRegion(change.zone, t),
                    cause: change.cause ? t(`history.cause.${change.cause}`) : '',
                });
                html.push(`<li><strong>${escapeHtml(shortDate(change.date))}</strong> · ${escapeHtml(text)}</li>`);
            }
            html.push('</ul>');
        }

        if (data.entries.length > 0) {
            html.push(`<h2>${escapeHtml(t('report.detail'))}</h2><table class="entry"><tbody>`);
            for (const entry of data.entries) html.push(entryRow(entry));
            html.push('</tbody></table>');
            if (data.omitted > 0) html.push(`<p class="note">${escapeHtml(tp('report.omitted', data.omitted))}</p>`);
        }
        html.push('</div>');
    }

    html.push(`<p class="footer">${escapeHtml(t('report.generated', { date: date(data.to) }))} · EarnBurn</p>`);
    html.push('</body></html>');
    return html.join('');

    function entryRow({ report, sets }: ReportEntry): string {
        const what: string[] = [];
        if (report.kind === 'exercise') {
            what.push(escapeHtml(t('discomfort.in', { exercise: localizeExerciseName(report.exerciseName ?? '', language) })));
            const lifted = formatSets(sets, units, t('report.bodyweight'));
            if (lifted) what.push(escapeHtml(lifted));
        } else {
            what.push(escapeHtml(t(report.kind === 'morning' ? 'history.kind.morning' : 'history.kind.spot')));
            if (report.trend) what.push(escapeHtml(t(`history.trend.${report.trend}`)));
        }
        const how: string[] = [];
        if (report.easedWithWarmup !== undefined) how.push(escapeHtml(t(report.easedWithWarmup ? 'history.eased.yes' : 'history.eased.no')));
        if (report.nextMorning) how.push(escapeHtml(t(`history.nextMorning.${report.nextMorning}`).toLocaleLowerCase(REPORT_LOCALE[language])));
        const note = report.note ? `<div class="quote">${language === 'es' ? '«' : '“'}${escapeHtml(report.note)}${language === 'es' ? '»' : '”'}</div>` : '';
        return `<tr><td class="num">${escapeHtml(shortDate(report.date))}</td><td><span class="zone">${escapeHtml(describeZone(report, t))}</span><div class="sub">${what.join(' · ')}</div>${note}</td><td class="num"><strong>${formatScore(report) ?? '—'}</strong></td><td class="sub">${how.join(' · ')}</td></tr>`;
    }
}
