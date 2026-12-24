# Releasing an APK

EarnBurn is installed on the phone from GitHub Releases, not from Play Store.
Each release is a tag (`v1.0.0`) with a signed APK attached. One command
builds, checks and publishes it.

## Once: the release key

Android only installs an update over the app when it is signed with the same
key as the installed version. Lose the key and the only way to install a new
version is to uninstall the app, which deletes everything logged in it. Keep
the key file **and** its password backed up, and never put either in this
repository: it is public.

Create the key with JDK 17's `keytool`. It asks for a password and for a
name, which only end up inside the certificate:

```bash
mkdir -p ~/.android-keys
```
```bash
/usr/lib/jvm/java-17-openjdk/bin/keytool -genkeypair -v -keystore ~/.android-keys/earnburn-release.jks -alias earnburn -keyalg RSA -keysize 4096 -validity 36500
```

Then tell Gradle where it is, in `~/.gradle/gradle.properties` (your home
folder, outside the project):

```properties
EARNBURN_UPLOAD_STORE_FILE=~/.android-keys/earnburn-release.jks
EARNBURN_UPLOAD_KEY_ALIAS=earnburn
EARNBURN_UPLOAD_STORE_PASSWORD=the password
EARNBURN_UPLOAD_KEY_PASSWORD=the password
```

`chmod 600 ~/.gradle/gradle.properties` keeps other users from reading it.

## Every release

From an up-to-date `master` with nothing uncommitted:

```bash
npm run release -- 1.0.1
```

It first waits for its turn to build (`scripts/turno.sh`, see `AGENTS.md`), so it
may sit for a while before starting.

The script (`scripts/release.sh`):

1. checks the key, JDK 17 (`/usr/lib/jvm/java-17-openjdk`, whatever the system default is), the Android SDK and `gh`;
2. sets `version` in `app.json` and raises `android.versionCode` by one (Android refuses an update whose versionCode is not higher);
3. runs typecheck, lint and both test suites;
4. generates `android/` with `expo prebuild` and builds the APK for arm64 phones;
5. checks the APK's package, version and signer; the first release pins the key's fingerprint in `scripts/release-signing.sha256`, and later releases must match it;
6. commits `Release 1.0.1`, tags `v1.0.1`, pushes both and creates the GitHub release with the APK.

`npm run release` with no version releases the one already in `app.json`
(this is how `1.0.0` is published). `npm run release -- --build-only` only
builds `dist/earnburn-<version>.apk`, for trying it out first.

Environment knobs: `ABIS=arm64-v8a,x86_64` also builds for the emulator,
`GRADLE_WORKERS=2` uses less memory on a busy machine.

The first build downloads Gradle and the native toolchain and takes a long
time; later ones reuse `~/.gradle`. Close the emulator and Metro first if
memory is short.

## On the phone

Open `https://github.com/albertocb/EarnBurn_project/releases/latest`, tap the
`.apk` under **Assets** and allow the browser to install apps when Android
asks. Play Protect may warn about an unknown developer; install anyway.

The app also looks for new versions itself: once a day when it opens, it
asks GitHub for the latest release (`src/services/updateCheck.ts`) and, if it
is newer than the installed `version`, shows a notice on the Plan tab with the
release notes and a **Download** button that opens the APK. Profile shows the
installed version and a **Check for updates** button. A release is only
offered if its tag is the version (`v1.0.9`), it is not a draft or pre-release,
and it has the `.apk` attached, which `npm run release` does.

[Obtainium](https://github.com/ImranR98/Obtainium) can follow the repository's
releases and install each new version, so updates need no browser.

If the phone says the app was not installed while updating, the APK is signed
with another key or its versionCode is not higher than the installed one.

## Not the same app as Expo Go

The installed app (`com.albertocb.earnburn`) and Expo Go keep separate data.
Developing in Expo Go does not touch the workouts logged in the installed app.
