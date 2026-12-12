import { DiscomfortZone, isPairedRegion } from '../training/discomfort';
import type { DiscomfortAdvice } from '../training/discomfortRules';
import type { MessageKey, Params } from './index';

type Translate = (key: MessageKey, params?: Params) => string;

/** "Right knee", "Lower back". */
export function describeRegion(zone: Pick<DiscomfortZone, 'region' | 'side'>, t: Translate): string {
    const key = zone.side && isPairedRegion(zone.region) ? `zone.${zone.region}.${zone.side}` : `zone.${zone.region}`;
    return t(key as MessageKey);
}

/** "Below the kneecap (patellar tendon)", or null without a spot. */
export function describeSpot(zone: DiscomfortZone, t: Translate): string | null {
    return zone.spot ? t(`spot.${zone.region}.${zone.spot}` as MessageKey) : null;
}

/** The region, and the spot after it when there is one. */
export function describeZone(zone: DiscomfortZone, t: Translate): string {
    const spot = describeSpot(zone, t);
    return spot ? `${describeRegion(zone, t)} · ${spot}` : describeRegion(zone, t);
}

/** One line of advice for an exercise, from the discomfort reported on its zones. */
export function describeAdvice(advice: DiscomfortAdvice, t: Translate): string {
    const zone = describeRegion(advice.zone, t);
    let text: string;
    switch (advice.kind) {
        case 'return':
            return t(advice.step === 0 ? 'discomfort.advice.return.first' : 'discomfort.advice.return.last', { zone });
        case 'hold':
            text = t('discomfort.advice.hold', { zone });
            break;
        default:
            text = t(`discomfort.advice.${advice.kind}`, { zone, cause: t(`discomfort.cause.${advice.cause}`) });
    }
    return advice.secondary ? `${text} ${t('discomfort.advice.secondary')}` : text;
}
