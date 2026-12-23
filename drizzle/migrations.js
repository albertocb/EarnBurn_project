// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo
// Updated to ensuring cache invalidation

import m0000 from './0000_abandoned_silhouette.sql';
import m0001 from './0001_eager_morbius.sql';
import m0002 from './0002_wakeful_hex.sql';
import m0003 from './0003_parallel_tag.sql';
import m0004 from './0004_powerful_lionheart.sql';
import m0005 from './0005_planning_fields.sql';
import m0006 from './0006_status_per_mesocycle.sql';
import m0007 from './0007_skipped_exercises.sql';
import m0008 from './0008_discomfort_reports.sql';
import m0009 from './0009_hold_seconds.sql';
import m0010 from './0010_set_kind.sql';
import m0011 from './0011_discomfort_score.sql';
import m0012 from './0012_sex_and_warmup.sql';
import m0013 from './0013_body_measurements.sql';
import journal from './meta/_journal.json';

export default {
  journal,
  migrations: {
    m0000,
    m0001,
    m0002,
    m0003,
    m0004,
    m0005,
    m0006,
    m0007,
    m0008,
    m0009,
    m0010,
    m0011,
    m0012,
    m0013
  }
}
