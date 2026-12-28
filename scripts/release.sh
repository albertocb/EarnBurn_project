#!/usr/bin/env bash
# Builds a signed release APK of EarnBurn and publishes it as a GitHub release.
#
#   npm run release                  # release the version already in app.json
#   npm run release -- 1.0.1         # bump app.json to 1.0.1 first, then release it
#   npm run release -- --build-only  # only build dist/earnburn-<version>.apk: no commit, tag or upload
#
# It first waits for the build turn shared with the other apps (scripts/turno.sh).
#
# Needs the release key (see plugins/withReleaseSigning.js), JDK 17, the
# Android SDK and a logged-in `gh`. Optional environment:
#   ABIS=arm64-v8a           CPU architectures to build for (x86_64 for the emulator)
#   GRADLE_WORKERS=4         parallel Gradle workers; fewer uses less memory
#   JAVA_HOME_17=...         JDK 17 (default /usr/lib/jvm/java-17-openjdk)
#   ANDROID_HOME=...         Android SDK (default ~/Android/Sdk)
set -euo pipefail

cd "$(dirname "$0")/.."

ABIS="${ABIS:-arm64-v8a}"
GRADLE_WORKERS="${GRADLE_WORKERS:-4}"
JAVA_HOME_17="${JAVA_HOME_17:-/usr/lib/jvm/java-17-openjdk}"
ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
CERT_PIN="scripts/release-signing.sha256"
PACKAGE="com.albertocb.earnburn"

die() { echo "release: $*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }

BUILD_ONLY=false
NEW_VERSION=""
for arg in "$@"; do
    case "$arg" in
        --build-only) BUILD_ONLY=true ;;
        [0-9]*.[0-9]*.[0-9]*) NEW_VERSION="$arg" ;;
        *) die "unknown argument: $arg" ;;
    esac
done

# One Android build at a time on this computer, counting the other apps: wait for the turn.
# turno.sh sets TURNO_COMPILA to its own process id while this script runs inside a turn.
if [[ -z "${TURNO_COMPILA:-}" ]] || ! kill -0 "$TURNO_COMPILA" 2>/dev/null; then
    exec scripts/turno.sh --app earnburn compilar -- bash scripts/release.sh "$@"
fi

json() { node -p "require('./app.json').expo.$1"; }
CURRENT_VERSION="$(json version)"
CURRENT_CODE="$(json android.versionCode)"
VERSION="${NEW_VERSION:-$CURRENT_VERSION}"
VERSION_CODE="$CURRENT_CODE"
TAG="v$VERSION"

# ── Checks before spending half an hour on a build ──────────────────────────
step "Checking the setup"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "version must look like 1.2.3, not '$VERSION'"
[[ -x "$JAVA_HOME_17/bin/java" ]] || die "no JDK 17 at $JAVA_HOME_17 (set JAVA_HOME_17)"
[[ -d "$ANDROID_HOME/build-tools" ]] || die "no Android SDK at $ANDROID_HOME (set ANDROID_HOME)"
# shellcheck disable=SC2012  # build-tools folders are plain version numbers
BUILD_TOOLS="$ANDROID_HOME/build-tools/$(ls -1 "$ANDROID_HOME/build-tools" | sort -V | tail -1)"

GRADLE_PROPERTIES="${GRADLE_USER_HOME:-$HOME/.gradle}/gradle.properties"
signing_property() {
    local name="EARNBURN_UPLOAD_$1" env_name="ORG_GRADLE_PROJECT_EARNBURN_UPLOAD_$1"
    if [[ -n "${!env_name:-}" ]]; then echo "${!env_name}"; return; fi
    [[ -f "$GRADLE_PROPERTIES" ]] && sed -n "s/^$name=//p" "$GRADLE_PROPERTIES" | tail -1
}
KEYSTORE="$(signing_property STORE_FILE)"
[[ -n "$KEYSTORE" ]] || die "no release key configured: add the EARNBURN_UPLOAD_* properties to $GRADLE_PROPERTIES"
KEYSTORE="${KEYSTORE/#\~/$HOME}"
[[ -f "$KEYSTORE" ]] || die "the release key $KEYSTORE does not exist"
for property in KEY_ALIAS STORE_PASSWORD KEY_PASSWORD; do
    [[ -n "$(signing_property "$property")" ]] || die "EARNBURN_UPLOAD_$property is missing from $GRADLE_PROPERTIES"
done

if [[ "$BUILD_ONLY" == false ]]; then
    [[ "$(git branch --show-current)" == master ]] || die "releases are built from master"
    [[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "commit or stash your changes first"
    gh auth status >/dev/null 2>&1 || die "log in to GitHub first: gh auth login"
    git fetch --quiet --tags origin
    [[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/master)" ]] || die "master is not in step with origin/master: pull or push first"
    git rev-parse -q --verify "refs/tags/$TAG" >/dev/null && die "$TAG already exists: pass a newer version"
fi

if [[ -n "$NEW_VERSION" && "$NEW_VERSION" != "$CURRENT_VERSION" ]]; then
    [[ "$(printf '%s\n%s\n' "$CURRENT_VERSION" "$NEW_VERSION" | sort -V | tail -1)" == "$NEW_VERSION" ]] \
        || die "$NEW_VERSION is older than the current $CURRENT_VERSION"
    # Android only updates over an app with a higher versionCode.
    VERSION_CODE=$((CURRENT_CODE + 1))
fi

# app.json and package.json are put back if the script stops before publishing.
APP_JSON_BACKUP="$(mktemp)"
cp app.json "$APP_JSON_BACKUP"
PACKAGE_JSON_BACKUP=""
restore() {
    if [[ -f "$APP_JSON_BACKUP" ]]; then mv "$APP_JSON_BACKUP" app.json; fi
    if [[ -n "$PACKAGE_JSON_BACKUP" && -f "$PACKAGE_JSON_BACKUP" ]]; then mv "$PACKAGE_JSON_BACKUP" package.json; fi
}
trap restore EXIT

node -e "
const fs = require('fs');
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
app.expo.version = '$VERSION';
app.expo.android.versionCode = $VERSION_CODE;
fs.writeFileSync('app.json', JSON.stringify(app, null, 2) + '\n');
"
echo "EarnBurn $VERSION (versionCode $VERSION_CODE), for $ABIS"

if [[ "$BUILD_ONLY" == false ]]; then
    step "Running the checks"
    npm run -s typecheck
    npm run -s lint
    npm test --silent
    npm run -s test:ui -- --silent
fi

# ── Build ────────────────────────────────────────────────────────────────────
step "Generating the Android project"
# prebuild rewrites the "ios" script in package.json; keep the file as it was.
PACKAGE_JSON_BACKUP="$(mktemp)"
cp package.json "$PACKAGE_JSON_BACKUP"
npx expo prebuild --platform android --clean --no-install
mv "$PACKAGE_JSON_BACKUP" package.json

step "Building the APK (the first build downloads several GB and takes a while)"
(
    cd android
    JAVA_HOME="$JAVA_HOME_17" ANDROID_HOME="$ANDROID_HOME" ./gradlew assembleRelease \
        -PreactNativeArchitectures="$ABIS" --max-workers="$GRADLE_WORKERS" --no-daemon
)

APK="android/app/build/outputs/apk/release/app-release.apk"
[[ -f "$APK" ]] || die "no signed APK was produced: check the EARNBURN_UPLOAD_* properties"

# ── Make sure it is the APK we mean to ship ──────────────────────────────────
step "Checking the APK"
BADGING="$("$BUILD_TOOLS/aapt2" dump badging "$APK")"
BADGING="${BADGING%%$'\n'*}"  # the first line; piping into head would kill aapt2 with SIGPIPE
echo "$BADGING"
[[ "$BADGING" == *"name='$PACKAGE'"* ]] || die "the APK's package is not $PACKAGE"
[[ "$BADGING" == *"versionCode='$VERSION_CODE'"* ]] || die "the APK's versionCode is not $VERSION_CODE"
[[ "$BADGING" == *"versionName='$VERSION'"* ]] || die "the APK's version is not $VERSION"

CERTS="$(PATH="$JAVA_HOME_17/bin:$PATH" "$BUILD_TOOLS/apksigner" verify --print-certs "$APK" 2>/dev/null)"
grep -q 'CN=Android Debug' <<<"$CERTS" && die "the APK is signed with the debug key"
# Build-tools 36 starts these lines with "Signer #1 certificate", 37 with "V2 Signer: certificate".
cert_field() { sed -n "s/^.*certificate $1: //p" <<<"$CERTS" | sort -u; }
FINGERPRINT="$(cert_field 'SHA-256 digest')"
[[ "$FINGERPRINT" =~ ^[0-9a-f]{64}$ ]] || die "could not read a single signing certificate from $BUILD_TOOLS/apksigner: ${CERTS:-no output}"
echo "Signed by: $(cert_field DN)"
echo "SHA-256:   $FINGERPRINT"

# The APK is public: nothing of this computer may be in it (plugins/withPrivateBuild.js).
# grep reads everything (-c): stopping at the first match would break the pipe and hide it.
[[ "$(unzip -p "$APK" | grep -caF "$HOME/")" == 0 ]] || die "the APK holds paths of this computer's home folder"
DEV_SERVER="$("$BUILD_TOOLS/aapt2" dump resources "$APK" | grep -A1 'string/react_native_dev_server_ip$')"
[[ "$DEV_SERVER" == *'"localhost"'* ]] || die "the APK holds a development server address other than localhost"

mkdir -p dist
OUTPUT="dist/earnburn-$VERSION.apk"
cp "$APK" "$OUTPUT"

if [[ "$BUILD_ONLY" == true ]]; then
    restore
    printf '\nBuilt %s (%s). Nothing was committed or published.\n' "$OUTPUT" "$(du -h "$OUTPUT" | cut -f1)"
    exit 0
fi

# A phone refuses an update signed by another key, so the key is pinned.
if [[ -f "$CERT_PIN" ]]; then
    [[ "$(cat "$CERT_PIN")" == "$FINGERPRINT" ]] \
        || die "this APK is signed with a different key than earlier releases ($CERT_PIN): phones would refuse it as an update"
else
    echo "$FINGERPRINT" > "$CERT_PIN"
    echo "First release: pinned the signing key in $CERT_PIN"
fi

# ── Publish ──────────────────────────────────────────────────────────────────
step "Publishing $TAG"
rm -f "$APP_JSON_BACKUP"
git add app.json "$CERT_PIN"
if ! git diff --cached --quiet; then
    git commit --quiet -m "Release $VERSION"
fi
git tag -a "$TAG" -m "EarnBurn $VERSION"
git push --atomic origin master "$TAG"
gh release create "$TAG" "$OUTPUT" --title "EarnBurn $VERSION" --generate-notes --latest \
    || die "$TAG is pushed but the release was not created; retry with: gh release create $TAG $OUTPUT --title 'EarnBurn $VERSION' --generate-notes --latest"

printf '\nPublished: %s\n' "$(gh release view "$TAG" --json url -q .url)"
echo "On the phone: https://github.com/$(gh repo view --json nameWithOwner -q .nameWithOwner)/releases/latest"
