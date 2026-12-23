# Weight and body fat through Health Connect

EarnBurn and Pollo y Arroz share the weight and body fat through
[Health Connect](https://developer.android.com/health-and-fitness/health-connect),
Android's own health store, so a weight is logged once, in either app. Any
other app or smart scale that writes there works too. Nothing leaves the phone.

Off by default: Profile → "Weight and body fat with Health Connect". The switch
is hidden in Expo Go, which lacks the library.

## What Health Connect covers

Of what matters here it has weight, body fat, height and lean mass. It has
**no body circumferences** (waist, arm, thigh, chest):
[data types](https://developer.android.com/health-and-fitness/health-connect/data-types).
EarnBurn records them ([measurements.md](measurements.md)) but does not share
them yet. When it does, they go in a new dataset of
[shared_health_contract](https://github.com/albertocb/shared_health_contract),
like the training days. Lean mass is not shared: it follows from the other two.

## Where things are

- `src/training/sharedBody.ts`: pure logic, decides what changes. Tested in `tests/sharedBody.test.js`.
- `src/services/healthConnect.ts`: the only file that talks to the library.
- `src/services/bodySharingService.ts`: turns it on and off, and syncs.
- `src/store/sharedBodyStore.ts`: what was typed and is not written yet.
- `src/hooks/useBodySharingSync.ts`: syncs when a value is typed, and on opening the app or coming back to it.

## Rules

- **The newest reading wins**, whichever app wrote it. It becomes the weight in Profile, so also the one of the energy estimate shared with the training days.
- The last reading of each day goes to the trends, for the last 30 days. A weight from before any body fat was logged leaves that day out of the body fat and lean mass trends.
- **Only what is typed here is written.** What comes from another app is never written back, or two apps would echo each other for ever.
- One record per value and day (`clientRecordId` = `earnburn-weight-YYYY-MM-DD`): a correction on the same day replaces it.
- A value that cannot be written waits, and still counts by its time.
- Turning it on shares the last weight logged here, dated at the start of its day so any other reading of that day wins. The app's example values (75 kg, 15 %) are not shared.
- Turning it off stops reading and writing. What was written stays in Health Connect, where it can be deleted.
- A reading deleted in Health Connect stays in EarnBurn's trends if it had already arrived. The weight in Profile goes back to the newest one left there.
- Resetting EarnBurn's data does not turn this off: the shared weights come back on the next sync.

## What the app needs

- Android 8 (`minSdkVersion` 26, was 24). Built into Android 14 and later; before that it is an app from the Play Store.
- `react-native-health-connect` stays on **5.x**: 6 needs React Native 0.89.

## What Pollo y Arroz needs

Nothing here waits for it, but until it is done the weight is still typed twice.

1. The same library (5.x; its SDK 58 has React Native 0.88), its config plugin, `minSdkVersion` 26 and the four permissions: read and write for `Weight` and `BodyFat`.
2. Write each weigh-in typed there, with its own `clientRecordId` per day (`polloyarroz-weight-YYYY-MM-DD`) and a rising `clientRecordVersion`. Today's with the current time; an earlier day's at noon of that day.
3. Read on opening and coming back, and save the last reading of each day as that day's weigh-in, **without writing it back**. Those weigh-ins feed its trend and targets.
4. Delete its record when a weigh-in is deleted.
5. Body fat is a single value in its profile: read the newest, and write it when it is changed there. Its method (`body_fat_method`) has no place in Health Connect, so leave it unset for a value from another app.
6. In shared_health_contract, update the Health Connect table of `docs/contract.md`: `Weight` and `BodyFat` are written by both apps.
