import { DiscomfortZone, isPairedRegion } from '../training/discomfort';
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
