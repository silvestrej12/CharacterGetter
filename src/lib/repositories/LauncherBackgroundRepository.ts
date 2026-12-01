export interface LauncherBackgroundItem {
  id: string;
  biz: string;
  type: string;
  filename: string;
  localPath: string;
  remoteUrl: string;
  iconLocalPath?: string | null;
  iconRemoteUrl?: string | null;
  videoUrl?: string | null;
  themeUrl?: string | null;
  isCurrent: boolean;
  firstSeenAt?: string;
  lastSeenAt?: string;
  /** Date segment (YYYY-MM-DD) extracted from the HoYoPlay CDN path when available. */
  publishedDate?: string | null;
}

export interface LauncherBackgroundManifest {
  game: string;
  source: string;
  apiUrl: string;
  uigfArchiveUrl: string;
  updatedAt: string;
  backgrounds: LauncherBackgroundItem[];
}

export const UIGF_LAUNCHER_ARCHIVE_URL =
  "https://github.com/UIGF-org/HoYoPlay-Launcher-Background";

const MANIFEST_URL = "/assets/backgrounds/manifest.json";

/**
 * Extracts a YYYY-MM-DD date from official HoYoPlay CDN URLs like:
 * https://launcher-webstatic.hoyoverse.com/launcher-public/2026/11/23/<file>.webp
 */
export function extractPublishedDate(url?: string | null): string | null {
  if (!url) return null;
  const match = url.match(/\/(\d{4})\/(\d{2})\/(\d{2})\//);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

export function normalizeLauncherManifest(raw: Partial<LauncherBackgroundManifest>): LauncherBackgroundManifest {
  const rawItems = Array.isArray(raw.backgrounds) ? raw.backgrounds : [];
  const backgrounds: LauncherBackgroundItem[] = rawItems
    .filter((item): item is LauncherBackgroundItem => Boolean(item && (item.localPath || item.remoteUrl)))
    .map((item) => ({
      ...item,
      isCurrent: Boolean(item.isCurrent),
      publishedDate: item.publishedDate ?? extractPublishedDate(item.remoteUrl),
    }))
    .sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      return (b.publishedDate || b.lastSeenAt || "").localeCompare(
        a.publishedDate || a.lastSeenAt || ""
      );
    });

  return {
    game: raw.game || "hk4e_global",
    source: raw.source || "HoYoPlay Launcher API",
    apiUrl: raw.apiUrl || "",
    uigfArchiveUrl: raw.uigfArchiveUrl || UIGF_LAUNCHER_ARCHIVE_URL,
    updatedAt: raw.updatedAt || "",
    backgrounds,
  };
}

export class LauncherBackgroundRepository {
  private cache: LauncherBackgroundManifest | null = null;
  private inflight: Promise<LauncherBackgroundManifest | null> | null = null;

  async getManifest(forceRefresh = false): Promise<LauncherBackgroundManifest | null> {
    if (!forceRefresh && this.cache) return this.cache;
    if (!forceRefresh && this.inflight) return this.inflight;

    this.inflight = this.fetchManifest(forceRefresh).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchManifest(forceRefresh: boolean): Promise<LauncherBackgroundManifest | null> {
    try {
      const url = forceRefresh ? `${MANIFEST_URL}?t=${Date.now()}` : MANIFEST_URL;
      const res = await fetch(url, { cache: forceRefresh ? "no-store" : "default" });
      if (!res.ok) return this.cache;
      const json = (await res.json()) as Partial<LauncherBackgroundManifest>;
      const normalized = normalizeLauncherManifest(json);
      this.cache = normalized;
      return normalized;
    } catch {
      return this.cache;
    }
  }
}

export const launcherBackgroundRepo = new LauncherBackgroundRepository();
