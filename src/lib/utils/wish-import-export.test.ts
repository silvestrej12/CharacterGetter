import { describe, it, expect } from "vitest";
import {
  isStandardFiveStarCharacter,
  isStandardFiveStarWeapon,
  parseImportedWishFile,
  buildWishLogExportJson,
  buildWishCsvTemplate,
} from "./wish-import-export";

describe("Wish Import / Export & Standard 5★ Inference", () => {
  it("identifies standard 5★ characters and weapons accurately", () => {
    expect(isStandardFiveStarCharacter("Diluc")).toBe(true);
    expect(isStandardFiveStarCharacter("Tighnari")).toBe(true);
    expect(isStandardFiveStarCharacter("Yumemizuki Mizuki")).toBe(true);
    expect(isStandardFiveStarCharacter("Furina")).toBe(false);

    expect(isStandardFiveStarWeapon("Wolf's Gravestone")).toBe(true);
    expect(isStandardFiveStarWeapon("Skyward Harp")).toBe(true);
    expect(isStandardFiveStarWeapon("Staff of Homa")).toBe(false);
  });

  it("parses UIGF v4 JSON, computes pity, infers Lost 50/50 -> Guaranteed, and skips 3★ spam", () => {
    const uigfV4 = JSON.stringify({
      info: { export_app: "Snap Hutao", uigf_version: "v4.0" },
      hk4e: [
        {
          uid: "800000001",
          list: [
            { id: "1", uigf_gacha_type: "301", name: "Debate Club", rank_type: "3", item_type: "Weapon", time: "2026-10-01 10:00:00" },
            { id: "2", uigf_gacha_type: "301", name: "Bennett", rank_type: "4", item_type: "Character", time: "2026-10-01 10:00:01" },
            { id: "3", uigf_gacha_type: "301", name: "Mona", rank_type: "5", item_type: "Character", time: "2026-10-01 10:00:02" },
            { id: "4", uigf_gacha_type: "301", name: "Furina", rank_type: "5", item_type: "Character", time: "2026-10-02 10:00:00" },
          ],
        },
      ],
    });

    const parsed = parseImportedWishFile(uigfV4, "uigf.json");
    expect(parsed.format).toBe("uigf");
    expect(parsed.skippedThreeStars).toBe(1);
    expect(parsed.records).toHaveLength(3);

    const mona = parsed.records.find((r) => r.itemName === "Mona");
    expect(mona?.pityAtPull).toBe(3);
    expect(mona?.resultType).toBe("lost");
    expect(mona?.isFeatured).toBe(false);

    const furina = parsed.records.find((r) => r.itemName === "Furina");
    expect(furina?.pityAtPull).toBe(1);
    expect(furina?.resultType).toBe("guaranteed");
  });

  it("parses CSV exports and round-trips CharacterGetter JSON backups", () => {
    const csv = [
      "Banner,Name,Rarity,Pity,Date,Result",
      "Character Event,Mavuika,5,76,2026-11-10,capturing_radiance",
      "Weapon Event,Staff of Homa,5,65,2026-11-12,won_75_25",
    ].join("\n");

    const fromCsv = parseImportedWishFile(csv, "wishes.csv");
    expect(fromCsv.format).toBe("csv");
    expect(fromCsv.records).toHaveLength(2);
    expect(fromCsv.records[0].resultType).toBe("capturing_radiance");
    expect(fromCsv.records[1].bannerType).toBe("WEAPON_EVENT");
    expect(fromCsv.records[1].resultType).toBe("won_75_25");

    const exported = buildWishLogExportJson(fromCsv.records);
    const reimported = parseImportedWishFile(exported, "backup.json");
    expect(reimported.format).toBe("backup-json");
    expect(reimported.records).toHaveLength(2);
    expect(reimported.records[0].itemName).toBe("Mavuika");
  });

  it("generates a CSV template that parses cleanly back into records", () => {
    const csv = buildWishCsvTemplate();
    const parsed = parseImportedWishFile(csv, "character-getter-wish-template.csv");
    expect(parsed.format).toBe("csv");
    expect(parsed.records.length).toBeGreaterThanOrEqual(4);
    expect(parsed.records[0].itemName).toBe("Furina");
    expect(parsed.records[0].resultType).toBe("won");
    expect(parsed.records[1].resultType).toBe("lost");
    expect(parsed.records[2].resultType).toBe("guaranteed");
    expect(parsed.records[3].bannerType).toBe("WEAPON_EVENT");
  });
});
