import { describe, it, expect } from "vitest";
import React from "react";
import { render, screen } from "@testing-library/react";
import { StatCard } from "@/components/ui/stat-card";
import { CharacterCard } from "@/components/ui/character-card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ModalCharacterPortrait,
  removeBakedBackgroundFromImageData,
} from "@/components/characters/modal-character-portrait";
import { Sparkles, Users } from "lucide-react";

describe("Design System Components", () => {
  it("renders StatCard with value, subValue, and trend", () => {
    render(
      <StatCard
        label="Available Wishes"
        value={105}
        subValue="93 from Primos + 12 Fates"
        icon={Sparkles}
        trend="Ready to pull"
        highlight="gold"
      />
    );

    expect(screen.getByText("Available Wishes")).toBeInTheDocument();
    expect(screen.getByText("105")).toBeInTheDocument();
    expect(screen.getByText("(93 from Primos + 12 Fates)")).toBeInTheDocument();
    expect(screen.getByText("Ready to pull")).toBeInTheDocument();
  });

  it("renders CharacterCard with rarity stars, element, and level", () => {
    render(
      <CharacterCard
        id="raiden-shogun"
        name="Raiden Shogun"
        title="Plane of Euthymia"
        element="Electro"
        weaponType="Polearm"
        rarity={5}
        level={90}
        constellation={2}
      />
    );

    expect(screen.getByText("Raiden Shogun")).toBeInTheDocument();
    expect(screen.getByText("Plane of Euthymia")).toBeInTheDocument();
    expect(screen.getByText("Electro")).toBeInTheDocument();
    expect(screen.getByText("Polearm")).toBeInTheDocument();
    expect(screen.getByText("90")).toBeInTheDocument();
    expect(screen.getByText("C2")).toBeInTheDocument();
  });

  it("renders EmptyState with action label and description", () => {
    let actionTriggered = false;
    render(
      <EmptyState
        title="No items found"
        description="Try adjusting your search criteria."
        actionLabel="Reset"
        onAction={() => {
          actionTriggered = true;
        }}
      />
    );

    expect(screen.getByText("No items found")).toBeInTheDocument();
    expect(screen.getByText("Try adjusting your search criteria.")).toBeInTheDocument();
    const btn = screen.getByText("Reset");
    btn.click();
    expect(actionTriggered).toBe(true);
  });

  it("removes baked-in white backgrounds via edge-connected flood-fill while preserving interior white details", () => {
    // 6x6 synthetic portrait: white background around a dark-outlined square containing an interior white pixel
    const width = 6;
    const height = 6;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const isOutline = x >= 1 && x <= 4 && y >= 1 && y <= 4 && (x === 1 || x === 4 || y === 1 || y === 4);
        const isInterior = x >= 2 && x <= 3 && y >= 2 && y <= 3;
        if (isOutline) {
          data[idx] = 30;
          data[idx + 1] = 30;
          data[idx + 2] = 40;
          data[idx + 3] = 255;
        } else if (isInterior) {
          // Interior white clothing/detail should NOT be removed
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = 255;
        } else {
          // Outer white background SHOULD be removed
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = 255;
        }
      }
    }

    const res = removeBakedBackgroundFromImageData({ width, height, data } as ImageData);
    expect(res.modified).toBe(true);
    // Corner pixel is transparent
    expect(res.imageData.data[3]).toBe(0);
    // Interior white pixel (2,2) stays fully opaque
    expect(res.imageData.data[(2 * width + 2) * 4 + 3]).toBe(255);
  });

  it("preserves already-transparent portraits untouched and renders ModalCharacterPortrait at reduced max-height", () => {
    const width = 4;
    const height = 4;
    const data = new Uint8ClampedArray(width * height * 4); // all alpha=0
    const res = removeBakedBackgroundFromImageData({ width, height, data } as ImageData);
    expect(res.modified).toBe(false);

    render(
      <ModalCharacterPortrait
        src="/images/portraits/furina.webp"
        sourceUrl="https://example.com"
        name="Furina"
        element="Hydro"
      />
    );
    const img = screen.getByAltText("Furina Portrait");
    expect(img).toHaveClass("object-contain");
    expect(img).toHaveClass("max-h-[210px]");
  });
});
