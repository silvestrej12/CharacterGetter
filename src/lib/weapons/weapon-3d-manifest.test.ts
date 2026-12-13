import { describe, it, expect } from "vitest";
import {
  isWeaponModelAvailable,
  resolveWeaponModelEntry,
  slugifyWeaponKey,
} from "./weapon-3d-manifest";

describe("weapon-3d-manifest", () => {
  it("slugifies weapon names with apostrophes and spaces cleanly", () => {
    expect(slugifyWeaponKey("Staff of Homa")).toBe("staff-of-homa");
    expect(slugifyWeaponKey("Wolf's Gravestone")).toBe("wolfs-gravestone");
    expect(slugifyWeaponKey("Mistsplitter Reforged")).toBe("mistsplitter-reforged");
  });

  it("resolves registered model entries by weapon id or slugified name", () => {
    const manifest = {
      models: {
        "staff-of-homa": {
          url: "/models/weapons/staff-of-homa.glb",
          scale: 1.1,
        },
        wolfs_gravestone: {
          url: "/models/weapons/wolfs_gravestone.glb",
        },
      },
    };

    expect(resolveWeaponModelEntry(manifest, "staff-of-homa", "Staff of Homa")?.url).toBe(
      "/models/weapons/staff-of-homa.glb"
    );
    expect(resolveWeaponModelEntry(manifest, "13501", "Staff of Homa")?.scale).toBe(1.1);
    expect(resolveWeaponModelEntry(manifest, "12502", "Wolfs Gravestone")?.url).toBe(
      "/models/weapons/wolfs_gravestone.glb"
    );
    expect(resolveWeaponModelEntry(manifest, "unknown-id", "Dull Blade")).toBeNull();
  });

  it("distinguishes available models from missing local binaries", () => {
    expect(
      isWeaponModelAvailable({
        url: "/models/weapons/staff-of-homa.glb",
        availability: "available",
      })
    ).toBe(true);
    expect(
      isWeaponModelAvailable({
        url: "/models/weapons/staff-of-homa.glb",
        availability: "local_file_missing",
      })
    ).toBe(false);
    expect(isWeaponModelAvailable(null)).toBe(false);
  });
});
