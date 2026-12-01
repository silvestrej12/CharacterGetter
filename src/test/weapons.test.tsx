import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { WeaponCard } from "@/components/ui/weapon-card";
import { AddWeaponModal } from "@/components/weapons/add-weapon-modal";
import { WeaponDetailsModal } from "@/components/weapons/weapon-details-modal";
import {
  computeWeaponStatsAtLevel,
  getValidAscensionsForLevel,
  normalizeLevelAndAscension,
} from "@/lib/utils/progression";
import { WEAPON_CATALOG } from "@/lib/data/weapon-catalog";
import { GENSHIN_DB_CHARACTERS, GENSHIN_DB_WEAPONS } from "@/lib/data/genshin-db-catalog";
import { resolveTargetCharacter } from "@/lib/utils/target-character";
import type { SharedWeaponSummary } from "@/lib/repositories/WeaponCatalogRepository";
import type { LocalWeaponRecord } from "@/lib/db/indexed-db";

describe("Pull Planner & Dashboard Target Synchronization", () => {
  it("resolves Mavuika from banner prediction ID or canonical character ID and never defaults to Hu Tao", () => {
    const fromPrediction = resolveTargetCharacter("pred-mavuika-5-3");
    expect(fromPrediction).not.toBeNull();
    expect(fromPrediction?.name).toBe("Mavuika");
    expect(fromPrediction?.characterId).toBe("mavuika");
    expect(fromPrediction?.element).toBe("Pyro");

    const fromCanonical = resolveTargetCharacter("mavuika");
    expect(fromCanonical?.name).toBe("Mavuika");

    expect(resolveTargetCharacter("")).toBeNull();
    expect(resolveTargetCharacter(undefined)).toBeNull();
    expect(resolveTargetCharacter(null)).toBeNull();
  });
});

describe("genshin-db Catalog Integration", () => {
  it("exposes full weapon and character catalogs from genshin-db", () => {
    expect(GENSHIN_DB_WEAPONS.length).toBeGreaterThanOrEqual(200);
    expect(GENSHIN_DB_CHARACTERS.length).toBeGreaterThanOrEqual(100);

    const favLance = GENSHIN_DB_WEAPONS.find((w) => w.id === "favonius-lance");
    expect(favLance).toBeDefined();
    expect(favLance?.weaponType).toBe("Polearm");
    expect(favLance?.passiveName).toBeTruthy();
    expect(favLance?.refinementValues?.[1]).toBeTruthy();
    expect(favLance?.refinementValues?.[5]).toBeTruthy();
    expect(favLance?.breakpoints?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Weapon Progression Utilities", () => {
  it("validates level and ascension combinations", () => {
    expect(getValidAscensionsForLevel(1)).toEqual([0]);
    expect(getValidAscensionsForLevel(20)).toEqual([0, 1]);
    expect(getValidAscensionsForLevel(90)).toEqual([6]);

    expect(normalizeLevelAndAscension(45, 0)).toEqual({ level: 45, ascension: 2 });
    expect(normalizeLevelAndAscension(40, 1)).toEqual({ level: 40, ascension: 1 });
    expect(normalizeLevelAndAscension(120, 6)).toEqual({ level: 90, ascension: 6 });
  });

  it("computes weapon stats at exact breakpoints and interpolates between them", () => {
    const crimson = WEAPON_CATALOG.find((w) => w.id === "crimson-moons-semblance")!;
    expect(computeWeaponStatsAtLevel(crimson, 1, 0)).toEqual({
      baseAtk: 48,
      secondaryStatValue: "4.8%",
    });
    expect(computeWeaponStatsAtLevel(crimson, 90, 6)).toEqual({
      baseAtk: 674,
      secondaryStatValue: "22.1%",
    });

    const mid = computeWeaponStatsAtLevel(crimson, 30, 1);
    expect(mid.baseAtk).toBeGreaterThan(133);
    expect(mid.baseAtk).toBeLessThan(261);
  });
});

describe("WeaponCard", () => {
  it("renders owned weapon with level, refinement, and equipped character", () => {
    render(
      <WeaponCard
        name="Favonius Lance"
        weaponType="Polearm"
        rarity={4}
        secondaryStatType="Energy Recharge"
        secondaryStatValue="30.6%"
        baseAtk={565}
        isOwned
        level={80}
        ascension={5}
        refinement={3}
        equippedCharacterName="Zhongli"
      />
    );

    expect(screen.getByText("Favonius Lance")).toBeInTheDocument();
    expect(screen.getByText("Polearm")).toBeInTheDocument();
    expect(screen.getByText("Owned")).toBeInTheDocument();
    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getByText(/A5/)).toBeInTheDocument();
    expect(screen.getByText("R3")).toBeInTheDocument();
    expect(screen.getByText("Equipped · Zhongli")).toBeInTheDocument();
  });

  it("renders unowned catalog weapon", () => {
    render(
      <WeaponCard
        name="Splendor of Tranquil Waters"
        weaponType="Sword"
        rarity={5}
        secondaryStatType="CRIT DMG"
        secondaryStatValue="88.2%"
        baseAtk={542}
        isOwned={false}
      />
    );

    expect(screen.getByText("Splendor of Tranquil Waters")).toBeInTheDocument();
    expect(screen.getByText("Unowned")).toBeInTheDocument();
    expect(screen.getByText("Base ATK 542")).toBeInTheDocument();
  });
});

describe("AddWeaponModal", () => {
  const sampleCatalog: SharedWeaponSummary[] = [
    {
      id: "favonius-lance",
      name: "Favonius Lance",
      weaponType: "Polearm",
      rarity: 4,
      secondaryStatType: "Energy Recharge",
    },
    {
      id: "splendor-of-tranquil-waters",
      name: "Splendor of Tranquil Waters",
      weaponType: "Sword",
      rarity: 5,
      secondaryStatType: "CRIT DMG",
    },
  ];

  it("separates selection from persistence, discards on Cancel/Escape, locks body scroll, and prevents double submit", async () => {
    let resolveAdd!: () => void;
    const onAddWeapon = vi.fn().mockImplementation(
      () => new Promise<void>((res) => { resolveAdd = res; })
    );
    const onClose = vi.fn();
    const ownedCounts = new Map<string, number>([["favonius-lance", 1]]);

    const { rerender } = render(
      <AddWeaponModal
        open
        onClose={onClose}
        catalog={sampleCatalog}
        catalogSource="builtin"
        ownedCountsByWeaponId={ownedCounts}
        onAddWeapon={onAddWeapon}
      />
    );

    // Background scroll is locked while open
    expect(document.body.style.overflow).toBe("hidden");

    // Selecting a weapon does NOT write to Dexie
    fireEvent.click(screen.getByText("Splendor of Tranquil Waters"));
    expect(onAddWeapon).not.toHaveBeenCalled();

    // Clicking Cancel closes modal and discards selection without saving
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(onAddWeapon).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    // Reopen and test Escape discard
    rerender(
      <AddWeaponModal
        open={false}
        onClose={onClose}
        catalog={sampleCatalog}
        catalogSource="builtin"
        ownedCountsByWeaponId={ownedCounts}
        onAddWeapon={onAddWeapon}
      />
    );
    expect(document.body.style.overflow).toBe("");

    rerender(
      <AddWeaponModal
        open
        onClose={onClose}
        catalog={sampleCatalog}
        catalogSource="builtin"
        ownedCountsByWeaponId={ownedCounts}
        onAddWeapon={onAddWeapon}
      />
    );

    // Previously selected weapon should not remain selected
    expect(screen.getByRole("button", { name: /^Add Weapon$/i })).toBeDisabled();

    // Select an owned weapon -> Press Escape -> discarded without saving
    fireEvent.click(screen.getByText("Favonius Lance"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onAddWeapon).not.toHaveBeenCalled();

    // Select an owned weapon and double-click Confirm Add Copy -> called only ONCE
    fireEvent.click(screen.getByText("Favonius Lance"));
    const confirmBtn = screen.getByRole("button", { name: /Confirm Add Copy/i });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(onAddWeapon).toHaveBeenCalledTimes(1);
    expect(onAddWeapon).toHaveBeenCalledWith(
      expect.objectContaining({ id: "favonius-lance" })
    );

    resolveAdd();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe("WeaponDetailsModal", () => {
  const catalogWeapon: SharedWeaponSummary = {
    id: "favonius-lance",
    name: "Favonius Lance",
    weaponType: "Polearm",
    rarity: 4,
    secondaryStatType: "Energy Recharge",
    passiveName: "Windfall",
    passiveDescription: "CRIT Hits generate Elemental Particles.",
    refinementValues: {
      1: "60% chance, 12s CD",
      2: "70% chance, 10.5s CD",
    },
    breakpoints: [
      { level: 1, ascensionPhase: 0, baseAtk: 44, secondaryStatValue: 6.7 },
      { level: 90, ascensionPhase: 6, baseAtk: 565, secondaryStatValue: 30.6 },
    ],
  };

  const ownedInstance: LocalWeaponRecord = {
    id: "wpn_favonius-lance_1",
    weaponId: "favonius-lance",
    name: "Favonius Lance",
    level: 90,
    ascension: 6,
    refinement: 2,
    equippedTo: "zhongli",
    updatedAt: "2026-11-28T00:00:00Z",
  };

  const characters = [
    { characterId: "zhongli", name: "Zhongli", element: "Geo", weaponType: "Polearm", rarity: 5 },
    { characterId: "furina", name: "Furina", element: "Hydro", weaponType: "Sword", rarity: 5 },
  ];

  it("displays weapon info, equipped character link, and edit mode unsaved indicator", () => {
    render(
      <MemoryRouter>
        <WeaponDetailsModal
          open
          onClose={() => {}}
          catalogWeapon={catalogWeapon}
          ownedInstance={ownedInstance}
          allOwnedWeapons={[ownedInstance]}
          characters={characters}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Favonius Lance")).toBeInTheDocument();
    expect(screen.getByText("Windfall")).toBeInTheDocument();
    expect(screen.getByText("Zhongli")).toBeInTheDocument();
    expect(screen.getByText("View Zhongli Details")).toBeInTheDocument();

    // Enter edit mode and change refinement to R1 -> shows Unsaved badge
    fireEvent.click(screen.getByRole("button", { name: /^Edit$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^R1$/i }));
    expect(screen.getByText("Unsaved")).toBeInTheDocument();
  });
});

describe("WeaponsPage Owned Collection vs Complete Catalog", () => {
  it("displays owned and unowned search results in AddWeaponModal without restricting to owned", () => {
    const fullCatalog: SharedWeaponSummary[] = [
      { id: "favonius-lance", name: "Favonius Lance", weaponType: "Polearm", rarity: 4 },
      { id: "favonius-sword", name: "Favonius Sword", weaponType: "Sword", rarity: 4 },
    ];
    const ownedCounts = new Map<string, number>([["favonius-lance", 2]]);

    render(
      <AddWeaponModal
        open
        onClose={() => {}}
        catalog={fullCatalog}
        catalogSource="builtin"
        ownedCountsByWeaponId={ownedCounts}
        onAddWeapon={vi.fn().mockResolvedValue(undefined)}
      />
    );

    fireEvent.change(screen.getByPlaceholderText(/Search by weapon name/i), {
      target: { value: "Favonius" },
    });

    expect(screen.getByText("Favonius Lance")).toBeInTheDocument();
    expect(screen.getByText("Owned (2)")).toBeInTheDocument();
    expect(screen.getByText("Favonius Sword")).toBeInTheDocument();
    expect(screen.getAllByText("Unowned").length).toBeGreaterThanOrEqual(2);
  });
});
