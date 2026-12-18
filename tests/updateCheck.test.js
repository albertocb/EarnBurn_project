const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CHECK_INTERVAL_MS,
  compareVersions,
  fetchLatestRelease,
  isCheckDue,
  isNewer,
  parseRelease,
  releaseNotes,
  RELEASES_PAGE,
} = require('../.tmp-test/services/updateCheck.js');

// The shape GitHub returns for /releases/latest, trimmed to what is read.
const release = {
  tag_name: 'v1.0.9',
  html_url: 'https://github.com/albertocb/EarnBurn_project/releases/tag/v1.0.9',
  draft: false,
  prerelease: false,
  body: [
    "## What's Changed",
    '* Check for updates from the app by @albertocb in https://github.com/albertocb/EarnBurn_project/pull/24',
    '* Export the discomfort history as a PDF for a physiotherapist by @albertocb in https://github.com/albertocb/EarnBurn_project/pull/23',
    '',
    '',
    '**Full Changelog**: https://github.com/albertocb/EarnBurn_project/compare/v1.0.8...v1.0.9',
  ].join('\n'),
  assets: [
    { name: 'earnburn-1.0.9.apk', browser_download_url: 'https://github.com/albertocb/EarnBurn_project/releases/download/v1.0.9/earnburn-1.0.9.apk' },
  ],
};

test('versions compare by number, not as text', () => {
  assert.ok(isNewer('1.0.10', '1.0.9'));
  assert.ok(isNewer('v1.1.0', '1.0.99'));
  assert.ok(isNewer('2.0', '1.9.9'));
  assert.equal(compareVersions('v1.0.8', '1.0.8'), 0);
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
  assert.ok(!isNewer('1.0.8', '1.0.8'));
  assert.ok(!isNewer('1.0.7', '1.0.8'));
});

test('a release is read into its version, notes and APK', () => {
  assert.deepEqual(parseRelease(release), {
    version: '1.0.9',
    notes: [
      'Check for updates from the app',
      'Export the discomfort history as a PDF for a physiotherapist',
    ],
    downloadUrl: 'https://github.com/albertocb/EarnBurn_project/releases/download/v1.0.9/earnburn-1.0.9.apk',
    pageUrl: release.html_url,
  });
});

test('without an APK the download opens the release page', () => {
  const parsed = parseRelease({ ...release, assets: [{ name: 'notes.txt', browser_download_url: 'https://x/notes.txt' }] });
  assert.equal(parsed.downloadUrl, release.html_url);
  assert.equal(parseRelease({ tag_name: 'v1.0.9' }).downloadUrl, RELEASES_PAGE);
});

test('drafts, pre-releases and answers without a version are not offered', () => {
  assert.equal(parseRelease({ ...release, draft: true }), null);
  assert.equal(parseRelease({ ...release, prerelease: true }), null);
  assert.equal(parseRelease({ ...release, tag_name: 'latest' }), null);
  assert.equal(parseRelease({ message: 'Not Found' }), null);
  assert.equal(parseRelease(null), null);
});

test('release notes keep at most five plain lines', () => {
  const body = Array.from({ length: 8 }, (_, i) => `- **Change ${i}**`).join('\n');
  assert.deepEqual(releaseNotes(body), ['Change 0', 'Change 1', 'Change 2', 'Change 3', 'Change 4']);
  assert.deepEqual(releaseNotes(''), []);
  assert.deepEqual(releaseNotes(null), []);
});

test('the automatic check runs at most once a day', () => {
  const now = Date.UTC(2026, 11, 18, 9);
  assert.ok(isCheckDue(null, now));
  assert.ok(!isCheckDue(now - CHECK_INTERVAL_MS + 60_000, now));
  assert.ok(isCheckDue(now - CHECK_INTERVAL_MS, now));
  // A clock set back must not stop checks for good.
  assert.ok(isCheckDue(now + 60_000, now));
});

test('fetchLatestRelease asks GitHub for the latest release', async () => {
  let asked;
  const info = await fetchLatestRelease(async (url) => {
    asked = url;
    return { ok: true, status: 200, json: async () => release };
  });
  assert.equal(asked, 'https://api.github.com/repos/albertocb/EarnBurn_project/releases/latest');
  assert.equal(info.version, '1.0.9');
});

test('fetchLatestRelease fails on an error answer', async () => {
  await assert.rejects(fetchLatestRelease(async () => ({ ok: false, status: 403, json: async () => ({}) })));
  await assert.rejects(fetchLatestRelease(async () => ({ ok: true, status: 200, json: async () => ({ message: 'x' }) })));
});
