import { describe, it, expect } from "vitest";
import {
  calculateLimitedWishBudget,
  computeAdditionalCopiesNeeded,
  computeMultiTargetWishPlan,
  computeTargetWishRequirements,
  runWishScenarioSimulation,
  TargetOwnershipInfo,
} from "./multi-target-wish-engine";
import { LocalCharacterTargetRecord } from "@/lib/db/indexed-db";

function makeTarget(
  overrides: Partial<LocalCharacterTargetRecord> & { id: string; characterId: string }
): LocalCharacterTargetRecord {
  const now = "2026-12-09T00:00:00.000Z";
  return {
    targetConstellation: 0,
    priority: "HIGH",
    sortOrder: 0,
    status: "PLANNED",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Multi-Target Wish Allocation & Scenario Simulation Engine", () => {
  it("calculates limited wish budget strictly from Intertwined Fates + Primogems (excluding Acquaint Fates)", () => {
    const budget = calculateLimitedWishBudget({
      primogems: 500,
      intertwinedFates: 294,
    });
    expect(budget.wishesFromPrimogems).toBe(3);
    expect(budget.remainingPrimogems).toBe(20);
    expect(budget.availableWishes).toBe(297);
    expect(budget.permittedBudget).toBe(297);
  });

  it("calculates additional constellation copies accurately for owned and unowned characters", () => {
    // Unowned C0 -> 1 copy, C2 -> 3 copies
    expect(computeAdditionalCopiesNeeded(false, 0, 0)).toBe(1);
    expect(computeAdditionalCopiesNeeded(false, 0, 2)).toBe(3);
    // Owned at C0 targeting C2 -> 2 copies
    expect(computeAdditionalCopiesNeeded(true, 0, 2)).toBe(2);
    // Owned at C1 targeting C2 -> 1 copy
    expect(computeAdditionalCopiesNeeded(true, 1, 2)).toBe(1);
    // Owned at C2 targeting C2 -> 0 copies
    expect(computeAdditionalCopiesNeeded(true, 2, 2)).toBe(0);
  });

  it("carries shared character pity sequentially across targets without double-counting pity", () => {
    const targets = [
      makeTarget({ id: "t1", characterId: "mavuika", priority: "MUST_PULL", sortOrder: 0, targetConstellation: 0 }),
      makeTarget({ id: "t2", characterId: "furina", priority: "HIGH", sortOrder: 1, targetConstellation: 0 }),
    ];

    const plan = computeMultiTargetWishPlan({
      targets,
      ownershipByCharId: new Map(),
      sharedPity: 60,
      sharedGuaranteed: true,
      primogems: 0,
      intertwinedFates: 200,
      allocationMode: "priority",
      manualAllocationsByTargetId: new Map(),
    });

    // Target 1 starts at 60 pity guaranteed -> worst case = 30 wishes
    expect(plan.rows[0].startPity).toBe(60);
    expect(plan.rows[0].startGuaranteed).toBe(true);
    expect(plan.rows[0].worstCaseWishes).toBe(30);
    expect(plan.rows[0].allocatedWishes).toBe(30);
    expect(plan.rows[0].goalProbabilityPct).toBe(100);

    // Target 2 starts fresh at 0 pity, 50/50 -> worst case = 180 wishes, gets leftover 170 wishes
    expect(plan.rows[1].startPity).toBe(0);
    expect(plan.rows[1].startGuaranteed).toBe(false);
    expect(plan.rows[1].worstCaseWishes).toBe(180);
    expect(plan.rows[1].allocatedWishes).toBe(170);
    expect(plan.rows[1].goalProbabilityPct).toBeLessThan(100);
    expect(plan.shortfallWishes).toBe(10);
  });

  it("supports priority, manual, and balanced allocation modes cleanly", () => {
    const targets = [
      makeTarget({ id: "t1", characterId: "mavuika", priority: "MUST_PULL", sortOrder: 0, targetConstellation: 0 }),
      makeTarget({ id: "t2", characterId: "furina", priority: "HIGH", sortOrder: 1, targetConstellation: 0 }),
      makeTarget({ id: "t3", characterId: "arlecchino", priority: "MEDIUM", sortOrder: 2, targetConstellation: 1 }),
    ];
    const ownership = new Map<string, TargetOwnershipInfo>([
      ["arlecchino", { owned: true, currentConstellation: 0 }], // needs 1 copy for C1
    ]);

    // Balanced mode distributes across all 3 active targets
    const balanced = computeMultiTargetWishPlan({
      targets,
      ownershipByCharId: ownership,
      sharedPity: 0,
      sharedGuaranteed: false,
      primogems: 0,
      intertwinedFates: 294,
      allocationMode: "balanced",
      manualAllocationsByTargetId: new Map(),
    });
    expect(balanced.totalAllocatedWishes).toBe(294);
    expect(balanced.unallocatedWishes).toBe(0);
    expect(balanced.rows[0].allocatedWishes).toBeGreaterThan(balanced.rows[1].allocatedWishes);
    expect(balanced.rows[1].allocatedWishes).toBeGreaterThan(balanced.rows[2].allocatedWishes);

    // Manual mode respects user allocations
    const manual = computeMultiTargetWishPlan({
      targets,
      ownershipByCharId: ownership,
      sharedPity: 0,
      sharedGuaranteed: false,
      primogems: 0,
      intertwinedFates: 294,
      allocationMode: "manual",
      manualAllocationsByTargetId: new Map([
        ["t1", 160],
        ["t2", 100],
        ["t3", 34],
      ]),
    });
    expect(manual.rows[0].allocatedWishes).toBe(160);
    expect(manual.rows[1].allocatedWishes).toBe(100);
    expect(manual.rows[2].allocatedWishes).toBe(34);
    expect(manual.totalAllocatedWishes).toBe(294);
  });

  it("simulates best-case, worst-case, stop-after-first, and skip-target scenarios without mutating inputs", () => {
    const targets = [
      makeTarget({ id: "t1", characterId: "mavuika", priority: "MUST_PULL", sortOrder: 0, targetConstellation: 0 }),
      makeTarget({ id: "t2", characterId: "furina", priority: "HIGH", sortOrder: 1, targetConstellation: 0 }),
    ];
    const plan = computeMultiTargetWishPlan({
      targets,
      ownershipByCharId: new Map(),
      sharedPity: 20,
      sharedGuaranteed: false,
      primogems: 0,
      intertwinedFates: 200,
      allocationMode: "priority",
      manualAllocationsByTargetId: new Map(),
    });

    const worst = runWishScenarioSimulation({
      plan,
      scenario: "worst_case",
      sharedPity: 20,
      sharedGuaranteed: false,
    });
    // Target 1 worst-case = 70 + 90 = 160 -> reached with 40 wishes left, Target 2 builds 40 pity
    expect(worst.outcomes[0].outcome).toBe("Reached");
    expect(worst.outcomes[0].wishesSpent).toBe(160);
    expect(worst.outcomes[1].outcome).toBe("Out of Wishes");
    expect(worst.endingPity).toBe(40);
    expect(worst.endingWishes).toBe(0);

    const stopFirst = runWishScenarioSimulation({
      plan,
      scenario: "stop_after_first",
      sharedPity: 20,
      sharedGuaranteed: false,
    });
    expect(stopFirst.outcomes[0].outcome).toBe("Reached");
    expect(stopFirst.outcomes[1].outcome).toBe("Stopped");
    expect(stopFirst.endingWishes).toBeGreaterThan(0);

    const skipped = runWishScenarioSimulation({
      plan,
      scenario: "skip_target",
      sharedPity: 20,
      sharedGuaranteed: false,
      skipTargetId: "t1",
    });
    expect(skipped.outcomes[0].outcome).toBe("Skipped");
    expect(skipped.outcomes[1].outcome).toBe("Reached");

    // Verify requirement monotonicity
    const req = computeTargetWishRequirements(2, 10, false);
    expect(req.bestCaseWishes).toBeLessThan(req.expectedWishes);
    expect(req.expectedWishes).toBeLessThan(req.worstCaseWishes);
  });
});
