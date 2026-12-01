import { describe, it, expect } from "vitest";
import {
  extractPublishedDate,
  normalizeLauncherManifest,
  UIGF_LAUNCHER_ARCHIVE_URL,
} from "./LauncherBackgroundRepository";

describe("LauncherBackgroundRepository helpers", () => {
  it("extracts YYYY-MM-DD published date from HoYoPlay CDN URLs", () => {
    expect(
      extractPublishedDate(
        "https://launcher-webstatic.hoyoverse.com/launcher-public/2026/11/23/abc_123.webp"
      )
    ).toBe("2026-11-23");
    expect(extractPublishedDate("https://example.com/no-date.webp")).toBeNull();
    expect(extractPublishedDate(null)).toBeNull();
  });

  it("normalizes manifest and sorts current backgrounds before archived ones", () => {
    const manifest = normalizeLauncherManifest({
      game: "hk4e_global",
      updatedAt: "2026-11-29T10:13:02Z",
      backgrounds: [
        {
          id: "old",
          biz: "hk4e_global",
          type: "BACKGROUND_TYPE_UNSPECIFIED",
          filename: "old.webp",
          localPath: "/assets/backgrounds/old.webp",
          remoteUrl: "https://launcher-webstatic.hoyoverse.com/launcher-public/2026/09/10/old.webp",
          isCurrent: false,
        },
        {
          id: "curr-older",
          biz: "hk4e_global",
          type: "BACKGROUND_TYPE_UNSPECIFIED",
          filename: "curr1.webp",
          localPath: "/assets/backgrounds/curr1.webp",
          remoteUrl: "https://launcher-webstatic.hoyoverse.com/launcher-public/2026/10/29/curr1.webp",
          isCurrent: true,
        },
        {
          id: "curr-newest",
          biz: "hk4e_global",
          type: "BACKGROUND_TYPE_UNSPECIFIED",
          filename: "curr2.webp",
          localPath: "/assets/backgrounds/curr2.webp",
          remoteUrl: "https://launcher-webstatic.hoyoverse.com/launcher-public/2026/11/23/curr2.webp",
          isCurrent: true,
        },
      ],
    });

    expect(manifest.uigfArchiveUrl).toBe(UIGF_LAUNCHER_ARCHIVE_URL);
    expect(manifest.backgrounds.map((b) => b.id)).toEqual(["curr-newest", "curr-older", "old"]);
    expect(manifest.backgrounds[0].publishedDate).toBe("2026-11-23");
  });
});
