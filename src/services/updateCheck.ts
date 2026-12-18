/**
 * Finds out whether a newer EarnBurn has been published. The app is installed
 * from GitHub Releases (docs/RELEASING.md), so the newest release of the
 * repository is the newest version: no server or account is needed.
 */

export const REPOSITORY = 'albertocb/EarnBurn_project';
export const LATEST_RELEASE_API = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
export const RELEASES_PAGE = `https://github.com/${REPOSITORY}/releases/latest`;

/** The automatic check runs at most this often. A manual check always runs. */
export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** How many lines of the release notes are shown. */
const MAX_NOTES = 5;

export interface ReleaseInfo {
    /** Without the leading "v", e.g. "1.0.9". */
    version: string;
    /** Short lines of what changed, possibly empty. */
    notes: string[];
    /** The APK to download, or the release page when it has none. */
    downloadUrl: string;
    /** The page of the release on GitHub. */
    pageUrl: string;
}

function parts(version: string): number[] {
    return version
        .trim()
        .replace(/^v/i, '')
        .split(/[.+-]/)
        .slice(0, 3)
        .map((part) => parseInt(part, 10) || 0);
}

/** Positive when `a` is newer than `b`, negative when older, 0 when equal. */
export function compareVersions(a: string, b: string): number {
    const pa = parts(a);
    const pb = parts(b);
    for (let i = 0; i < 3; i++) {
        const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (diff !== 0) return diff;
    }
    return 0;
}

export function isNewer(latest: string, current: string): boolean {
    return compareVersions(latest, current) > 0;
}

/** Whether the automatic check should run now. */
export function isCheckDue(lastCheckedAt: number | null, now: number): boolean {
    return lastCheckedAt === null || now - lastCheckedAt >= CHECK_INTERVAL_MS || now < lastCheckedAt;
}

/**
 * The list items of release notes as plain lines. GitHub's generated notes
 * read "* Title by @user in https://…/pull/23"; only the title is kept.
 */
export function releaseNotes(body: string | null | undefined): string[] {
    if (!body) return [];
    return body
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => /^[*-]\s+/.test(line))
        .map((line) =>
            line
                .replace(/^[*-]\s+/, '')
                .replace(/\s+by @[\w-]+(\[bot\])?\s+in\s+https?:\/\/\S+$/i, '')
                .replace(/\*\*|__|`/g, '')
                .trim()
        )
        .filter((line) => line.length > 0)
        .slice(0, MAX_NOTES);
}

interface GitHubRelease {
    tag_name?: unknown;
    body?: unknown;
    html_url?: unknown;
    draft?: unknown;
    prerelease?: unknown;
    assets?: { name?: unknown; browser_download_url?: unknown }[];
}

/** Reads GitHub's answer for the latest release; null when it is not a usable release. */
export function parseRelease(json: unknown): ReleaseInfo | null {
    if (!json || typeof json !== 'object') return null;
    const release = json as GitHubRelease;
    if (typeof release.tag_name !== 'string' || release.draft === true || release.prerelease === true) return null;

    const version = release.tag_name.trim().replace(/^v/i, '');
    if (!/^\d+(\.\d+)*/.test(version)) return null;

    const pageUrl = typeof release.html_url === 'string' ? release.html_url : RELEASES_PAGE;
    const apk = (release.assets ?? []).find(
        (asset) => typeof asset.name === 'string' && asset.name.toLowerCase().endsWith('.apk')
            && typeof asset.browser_download_url === 'string'
    );

    return {
        version,
        notes: releaseNotes(typeof release.body === 'string' ? release.body : null),
        downloadUrl: apk ? (apk.browser_download_url as string) : pageUrl,
        pageUrl,
    };
}

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
}>;

/** The newest published release. Throws when GitHub cannot be reached or answers with an error. */
export async function fetchLatestRelease(fetchImpl: Fetch = fetch as unknown as Fetch): Promise<ReleaseInfo> {
    const response = await fetchImpl(LATEST_RELEASE_API, {
        headers: { Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    const release = parseRelease(await response.json());
    if (!release) throw new Error('The latest release has no version');
    return release;
}
