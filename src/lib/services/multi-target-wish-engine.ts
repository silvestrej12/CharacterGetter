import {
  CharacterTargetPriority,
  CharacterTargetStatus,
  LocalCharacterTargetRecord,
  WishAllocationMode,
} from "@/lib/db/indexed-db";
import { PRIORITY_WEIGHT, sortCharacterTargets } from "@/lib/repositories/CharacterTargetRepository";
import { PRIMOGEMS_PER_WISH } from "@/lib/calculations";

const HARD_PITY = 90;
const AVG_PULLS_PER_FIVE_STAR = 62.5; // Empirical Genshin soft-pity (74+) average
const EXPECTED_FIVE_STARS_PER_FEATURED_V5 = 1.45; // 55% effective featured rate with v5.0 Capturing Radiance
const BEST_CASE_PULLS_PER_FIVE_STAR = 25;

export interface WishBudgetSummary {
  primogems: number;
  intertwinedFates: number;
  wishesFromPrimogems: number;
  remainingPrimogems: number;
  availableWishes: number; // Strictly Intertwined Fates + floor(Primogems / 160); excludes Acquaint Fates
  projectedWishes: number;
  permittedBudget: number;
}

export interface TargetOwnershipInfo {
  owned: boolean;
  currentConstellation: number; // 0..6 when owned, -1 when unowned
}

export interface TargetWishPlanRow {
  target: LocalCharacterTargetRecord;
  isActive: boolean;
  owned: boolean;
  currentConstellation: number | null; // null if unowned
  copiesNeeded: number;
  startPity: number;
  startGuaranteed: boolean;
  bestCaseWishes: number;
  expectedWishes: number;
  worstCaseWishes: number;
  allocatedWishes: number;
  remainingNeededWorstCase: number;
  remainingNeededExpected: number;
  goalProbabilityPct: number; // 0..100 (100 only when allocatedWishes >= worstCaseWishes)
}

export interface MultiTargetAllocationResult {
  mode: WishAllocationMode;
  budget: WishBudgetSummary;
  rows: TargetWishPlanRow[];
  totalAllocatedWishes: number;
  unallocatedWishes: number;
  totalWorstCaseWishes: number;
  totalExpectedWishes: number;
  shortfallWishes: number;
  estimatedAdditionalPrimogemsNeeded: number;
  overBudgetWishes: number;
  allocationExplanation: string;
}

export type WishSimulationScenario =
  | "best_case"
  | "expected"
  | "worst_case"
  | "stop_after_first"
  | "continue_queue"
  | "reach_constellation"
  | "skip_target";

export interface SimulatedTargetOutcome {
  targetId: string;
  characterId: string;
  priority: CharacterTargetPriority;
  copiesNeeded: number;
  copiesObtained: number;
  wishesSpent: number;
  pityAfter: number;
  guaranteedAfter: boolean;
  outcome: "Reached" | "Partial" | "Skipped" | "Stopped" | "Out of Wishes";
  notes: string;
}

export interface WishSimulationResult {
  scenario: WishSimulationScenario;
  startingWishes: number;
  startingPity: number;
  startingGuaranteed: boolean;
  endingWishes: number;
  endingPity: number;
  endingGuaranteed: boolean;
  totalWishesSpent: number;
  targetsReached: number;
  outcomes: SimulatedTargetOutcome[];
  summary: string;
}

export function calculateLimitedWishBudget(input: {
  primogems: number;
  intertwinedFates: number;
  projectedSavingsEnabled?: boolean;
  projectedWishes?: number;
}): WishBudgetSummary {
  const primogems = Math.max(0, Math.floor(Number(input.primogems) || 0));
  const intertwinedFates = Math.max(0, Math.floor(Number(input.intertwinedFates) || 0));
  const wishesFromPrimogems = Math.floor(primogems / PRIMOGEMS_PER_WISH);
  const remainingPrimogems = primogems % PRIMOGEMS_PER_WISH;
  const availableWishes = intertwinedFates + wishesFromPrimogems;
  const projectedWishes = input.projectedSavingsEnabled
    ? Math.max(0, Math.floor(Number(input.projectedWishes) || 0))
    : 0;

  return {
    primogems,
    intertwinedFates,
    wishesFromPrimogems,
    remainingPrimogems,
    availableWishes,
    projectedWishes,
    permittedBudget: availableWishes + projectedWishes,
  };
}

/**
 * Computes additional featured copies required to reach targetConstellation (C0-C6).
 * - Unowned -> targetConstellation + 1 (C0 = 1 copy, C2 = 3 copies)
 * - Owned at C_cur -> max(0, targetConstellation - C_cur) (owned C0, target C2 = 2 copies)
 */
export function computeAdditionalCopiesNeeded(
  owned: boolean,
  currentConstellation: number,
  targetConstellation: number
): number {
  const safeTarget = Math.max(0, Math.min(6, Math.floor(targetConstellation)));
  if (!owned) return safeTarget + 1;
  const safeCurrent = Math.max(0, Math.min(6, Math.floor(currentConstellation)));
  return Math.max(0, safeTarget - safeCurrent);
}

export function isTargetActiveForAllocation(status: CharacterTargetStatus): boolean {
  return status !== "OBTAINED" && status !== "SKIPPED" && status !== "PAUSED";
}

/**
 * Computes best-case, expected (v5.0 Capturing Radiance), and worst-case (100% guarantee)
 * wishes for `copiesNeeded` starting from a given shared pity & guarantee state.
 */
export function computeTargetWishRequirements(
  copiesNeeded: number,
  startPity: number,
  startGuaranteed: boolean
): { bestCaseWishes: number; expectedWishes: number; worstCaseWishes: number } {
  if (copiesNeeded <= 0) {
    return { bestCaseWishes: 0, expectedWishes: 0, worstCaseWishes: 0 };
  }

  const pity = Math.max(0, Math.min(HARD_PITY - 1, Math.floor(startPity)));

  // Worst-case: 1st copy = (90 - pity) + (guaranteed ? 0 : 90); each extra copy = 180
  const firstCopyWorst = (HARD_PITY - pity) + (startGuaranteed ? 0 : HARD_PITY);
  const worstCaseWishes = firstCopyWorst + (copiesNeeded - 1) * (HARD_PITY * 2);

  // Expected (v5.0+ Capturing Radiance ~55% effective 50/50 win rate)
  const firstFiveStarExpected = Math.max(1, AVG_PULLS_PER_FIVE_STAR - pity);
  const firstCopyExpected = startGuaranteed
    ? firstFiveStarExpected
    : firstFiveStarExpected + (EXPECTED_FIVE_STARS_PER_FEATURED_V5 - 1) * AVG_PULLS_PER_FIVE_STAR;
  const extraCopiesExpected =
    (copiesNeeded - 1) * (AVG_PULLS_PER_FIVE_STAR * EXPECTED_FIVE_STARS_PER_FEATURED_V5);
  const expectedWishes = Math.min(
    worstCaseWishes,
    Math.max(1, Math.round(firstCopyExpected + extraCopiesExpected))
  );

  // Best-case: early 5★ winning every 50/50
  const firstBest = Math.max(1, BEST_CASE_PULLS_PER_FIVE_STAR - pity);
  const bestCaseWishes = Math.min(
    expectedWishes,
    firstBest + (copiesNeeded - 1) * BEST_CASE_PULLS_PER_FIVE_STAR
  );

  return { bestCaseWishes, expectedWishes, worstCaseWishes };
}

/**
 * Estimates probability (0–100%) of reaching a target given `allocatedWishes`.
 * Returns 100% ONLY when `allocatedWishes >= worstCaseWishes` so estimates are never
 * misrepresented as guarantees.
 */
export function estimateGoalProbabilityPct(
  allocatedWishes: number,
  copiesNeeded: number,
  expectedWishes: number,
  worstCaseWishes: number
): number {
  if (copiesNeeded <= 0) return 100;
  if (allocatedWishes <= 0) return 0;
  if (allocatedWishes >= worstCaseWishes) return 100;

  if (allocatedWishes <= expectedWishes) {
    const ratio = allocatedWishes / Math.max(1, expectedWishes);
    // Smooth curve reaching ~55% at expected wish cost
    return Math.min(55, Math.max(1, Math.round(Math.pow(ratio, 1.35) * 55)));
  }

  // Between expectedWishes and worstCaseWishes: ramp smoothly from 55% -> 99%
  const span = Math.max(1, worstCaseWishes - expectedWishes);
  const extraRatio = (allocatedWishes - expectedWishes) / span;
  return Math.min(99, Math.max(55, Math.round(55 + Math.pow(extraRatio, 0.85) * 44)));
}

/**
 * Centralized Multi-Target Wish Allocation engine.
 * Applies shared character banner pity sequentially across the ordered target queue.
 */
export function computeMultiTargetWishPlan(input: {
  targets: LocalCharacterTargetRecord[];
  ownershipByCharId: ReadonlyMap<string, TargetOwnershipInfo>;
  sharedPity: number;
  sharedGuaranteed: boolean;
  primogems: number;
  intertwinedFates: number;
  allocationMode: WishAllocationMode;
  manualAllocationsByTargetId: ReadonlyMap<string, number>;
  projectedSavingsEnabled?: boolean;
  projectedWishes?: number;
}): MultiTargetAllocationResult {
  const budget = calculateLimitedWishBudget({
    primogems: input.primogems,
    intertwinedFates: input.intertwinedFates,
    projectedSavingsEnabled: input.projectedSavingsEnabled,
    projectedWishes: input.projectedWishes,
  });

  const sorted = sortCharacterTargets(input.targets);

  // First pass: compute sequential shared-pity requirements across active targets
  let runningPity = Math.max(0, Math.min(HARD_PITY - 1, Math.floor(input.sharedPity)));
  let runningGuaranteed = Boolean(input.sharedGuaranteed);

  const prelimRows: Array<Omit<TargetWishPlanRow, "allocatedWishes" | "remainingNeededWorstCase" | "remainingNeededExpected" | "goalProbabilityPct">> =
    sorted.map((target) => {
      const ownInfo = input.ownershipByCharId.get(target.characterId);
      const owned = Boolean(ownInfo?.owned);
      const currentConstellation = owned ? (ownInfo?.currentConstellation ?? 0) : null;
      const copiesNeeded = computeAdditionalCopiesNeeded(
        owned,
        currentConstellation ?? 0,
        target.targetConstellation
      );
      const isActive = isTargetActiveForAllocation(target.status) && copiesNeeded > 0;

      const startPity = isActive ? runningPity : 0;
      const startGuaranteed = isActive ? runningGuaranteed : false;

      const reqs = isActive
        ? computeTargetWishRequirements(copiesNeeded, startPity, startGuaranteed)
        : { bestCaseWishes: 0, expectedWishes: 0, worstCaseWishes: 0 };

      // After an active target completes its featured copies, shared pity resets to 0 / 50-50
      if (isActive && copiesNeeded > 0) {
        runningPity = 0;
        runningGuaranteed = false;
      }

      return {
        target,
        isActive,
        owned,
        currentConstellation,
        copiesNeeded,
        startPity,
        startGuaranteed,
        ...reqs,
      };
    });

  // Second pass: allocate wishes based on selected mode
  const allocatedMap = new Map<string, number>();
  let allocationExplanation = "";

  if (input.allocationMode === "priority") {
    let pool = budget.permittedBudget;
    for (const row of prelimRows) {
      if (!row.isActive) {
        allocatedMap.set(row.target.id, 0);
        continue;
      }
      const alloc = Math.min(pool, row.worstCaseWishes);
      allocatedMap.set(row.target.id, alloc);
      pool = Math.max(0, pool - alloc);
    }
    allocationExplanation =
      "Priority Allocation funds your highest-priority active target up to its 100% worst-case requirement first, carrying leftover wishes sequentially down the queue.";
  } else if (input.allocationMode === "manual") {
    for (const row of prelimRows) {
      const manual = row.isActive
        ? Math.max(0, Math.floor(input.manualAllocationsByTargetId.get(row.target.id) ?? 0))
        : 0;
      allocatedMap.set(row.target.id, manual);
    }
    allocationExplanation =
      "Manual Allocation uses the exact wish budgets you assigned to each target without automatic overrides.";
  } else {
    // Balanced Allocation: weight = PRIORITY_WEIGHT * copiesNeeded, capped at worstCaseWishes
    const activeRows = prelimRows.filter((r) => r.isActive);
    const weights = new Map<string, number>();
    for (const r of activeRows) {
      weights.set(r.target.id, (PRIORITY_WEIGHT[r.target.priority] ?? 1) * r.copiesNeeded);
      allocatedMap.set(r.target.id, 0);
    }

    let remainingPool = budget.permittedBudget;
    let uncapped = [...activeRows];

    // Iteratively distribute remaining pool proportionally while respecting each target's worst-case cap
    for (let iter = 0; iter < 6 && remainingPool > 0 && uncapped.length > 0; iter++) {
      const totalWeight = uncapped.reduce((s, r) => s + (weights.get(r.target.id) ?? 1), 0);
      if (totalWeight <= 0) break;

      let spentThisRound = 0;
      const nextUncapped: typeof uncapped = [];

      for (const r of uncapped) {
        const cur = allocatedMap.get(r.target.id) ?? 0;
        const capLeft = Math.max(0, r.worstCaseWishes - cur);
        if (capLeft === 0) continue;

        const w = weights.get(r.target.id) ?? 1;
        const share = Math.floor((remainingPool * w) / totalWeight);
        const add = Math.min(capLeft, share);
        if (add > 0) {
          allocatedMap.set(r.target.id, cur + add);
          spentThisRound += add;
        }
        if (cur + add < r.worstCaseWishes) {
          nextUncapped.push(r);
        }
      }

      remainingPool -= spentThisRound;

      // Distribute rounding remainder 1 wish at a time in priority order
      if (spentThisRound === 0 && remainingPool > 0) {
        for (const r of nextUncapped) {
          if (remainingPool <= 0) break;
          const cur = allocatedMap.get(r.target.id) ?? 0;
          if (cur < r.worstCaseWishes) {
            allocatedMap.set(r.target.id, cur + 1);
            remainingPool -= 1;
          }
        }
        break;
      }

      uncapped = nextUncapped;
    }

    allocationExplanation =
      "Balanced Allocation distributes wishes proportionally across active targets using (Priority Weight × Remaining Copies Needed), capped at each target's 100% worst-case requirement.";
  }

  // Finalize rows & summary totals
  const rows: TargetWishPlanRow[] = prelimRows.map((row) => {
    const allocatedWishes = allocatedMap.get(row.target.id) ?? 0;
    const remainingNeededWorstCase = Math.max(0, row.worstCaseWishes - allocatedWishes);
    const remainingNeededExpected = Math.max(0, row.expectedWishes - allocatedWishes);
    const goalProbabilityPct = row.isActive
      ? estimateGoalProbabilityPct(
          allocatedWishes,
          row.copiesNeeded,
          row.expectedWishes,
          row.worstCaseWishes
        )
      : row.copiesNeeded === 0
        ? 100
        : 0;

    return {
      ...row,
      allocatedWishes,
      remainingNeededWorstCase,
      remainingNeededExpected,
      goalProbabilityPct,
    };
  });

  const totalAllocatedWishes = rows.reduce((sum, r) => sum + r.allocatedWishes, 0);
  const totalWorstCaseWishes = rows
    .filter((r) => r.isActive)
    .reduce((sum, r) => sum + r.worstCaseWishes, 0);
  const totalExpectedWishes = rows
    .filter((r) => r.isActive)
    .reduce((sum, r) => sum + r.expectedWishes, 0);

  const unallocatedWishes = Math.max(0, budget.permittedBudget - totalAllocatedWishes);
  const overBudgetWishes = Math.max(0, totalAllocatedWishes - budget.permittedBudget);
  const shortfallWishes = Math.max(0, totalWorstCaseWishes - budget.permittedBudget);
  const estimatedAdditionalPrimogemsNeeded = Math.max(
    0,
    shortfallWishes * PRIMOGEMS_PER_WISH - budget.remainingPrimogems
  );

  return {
    mode: input.allocationMode,
    budget,
    rows,
    totalAllocatedWishes,
    unallocatedWishes,
    totalWorstCaseWishes,
    totalExpectedWishes,
    shortfallWishes,
    estimatedAdditionalPrimogemsNeeded,
    overBudgetWishes,
    allocationExplanation,
  };
}

/**
 * Pure Wish Scenario Simulator — starts from actual shared pity & guarantee,
 * simulates sequential pulls across simultaneous/upcoming character banners,
 * and NEVER modifies Dexie records.
 */
export function runWishScenarioSimulation(input: {
  plan: MultiTargetAllocationResult;
  scenario: WishSimulationScenario;
  sharedPity: number;
  sharedGuaranteed: boolean;
  focusTargetId?: string;
  skipTargetId?: string;
}): WishSimulationResult {
  const startingWishes = input.plan.budget.permittedBudget;
  let remainingWishes = startingWishes;
  let pity = Math.max(0, Math.min(HARD_PITY - 1, Math.floor(input.sharedPity)));
  let guaranteed = Boolean(input.sharedGuaranteed);
  let stoppedEarly = false;

  const outcomes: SimulatedTargetOutcome[] = [];

  for (const row of input.plan.rows) {
    if (!row.isActive || row.copiesNeeded <= 0) {
      outcomes.push({
        targetId: row.target.id,
        characterId: row.target.characterId,
        priority: row.target.priority,
        copiesNeeded: row.copiesNeeded,
        copiesObtained: 0,
        wishesSpent: 0,
        pityAfter: pity,
        guaranteedAfter: guaranteed,
        outcome: "Skipped",
        notes:
          row.copiesNeeded === 0
            ? "Already met constellation goal."
            : `Target status is ${row.target.status}.`,
      });
      continue;
    }

    if (input.scenario === "skip_target" && input.skipTargetId === row.target.id) {
      outcomes.push({
        targetId: row.target.id,
        characterId: row.target.characterId,
        priority: row.target.priority,
        copiesNeeded: row.copiesNeeded,
        copiesObtained: 0,
        wishesSpent: 0,
        pityAfter: pity,
        guaranteedAfter: guaranteed,
        outcome: "Skipped",
        notes: "Skipped in simulation — wishes redirected to next target in queue.",
      });
      continue;
    }

    if (stoppedEarly) {
      outcomes.push({
        targetId: row.target.id,
        characterId: row.target.characterId,
        priority: row.target.priority,
        copiesNeeded: row.copiesNeeded,
        copiesObtained: 0,
        wishesSpent: 0,
        pityAfter: pity,
        guaranteedAfter: guaranteed,
        outcome: "Stopped",
        notes: "Stopped pulling after previous target goal.",
      });
      continue;
    }

    if (
      input.scenario === "reach_constellation" &&
      input.focusTargetId &&
      row.target.id !== input.focusTargetId
    ) {
      outcomes.push({
        targetId: row.target.id,
        characterId: row.target.characterId,
        priority: row.target.priority,
        copiesNeeded: row.copiesNeeded,
        copiesObtained: 0,
        wishesSpent: 0,
        pityAfter: pity,
        guaranteedAfter: guaranteed,
        outcome: "Skipped",
        notes: "Bypassed to focus simulation budget on selected constellation target.",
      });
      continue;
    }

    let copiesObtained = 0;
    let wishesSpentOnTarget = 0;

    for (let copy = 0; copy < row.copiesNeeded; copy++) {
      const pullsPerFiveStar =
        input.scenario === "best_case"
          ? BEST_CASE_PULLS_PER_FIVE_STAR
          : input.scenario === "worst_case"
            ? HARD_PITY
            : Math.round(AVG_PULLS_PER_FIVE_STAR);

      const needFirstFiveStar = Math.max(1, pullsPerFiveStar - pity);

      if (remainingWishes < needFirstFiveStar) {
        // Spend remaining wishes building shared pity (does not reach 5★)
        pity = Math.min(HARD_PITY - 1, pity + remainingWishes);
        wishesSpentOnTarget += remainingWishes;
        remainingWishes = 0;
        break;
      }

      // First 5★ reached on shared Character Event banner
      remainingWishes -= needFirstFiveStar;
      wishesSpentOnTarget += needFirstFiveStar;
      pity = 0;

      const wonFeatured =
        guaranteed ||
        input.scenario === "best_case" ||
        (input.scenario !== "worst_case" && copy % 2 === 0); // Expected alternates win/loss ~50-55%

      if (wonFeatured) {
        copiesObtained++;
        guaranteed = false;
      } else {
        // Lost 50/50 -> guarantee activates for next 5★ on ANY limited character banner
        guaranteed = true;
        const needGuaranteed = pullsPerFiveStar;
        if (remainingWishes < needGuaranteed) {
          pity = Math.min(HARD_PITY - 1, pity + remainingWishes);
          wishesSpentOnTarget += remainingWishes;
          remainingWishes = 0;
          break;
        }
        remainingWishes -= needGuaranteed;
        wishesSpentOnTarget += needGuaranteed;
        pity = 0;
        copiesObtained++;
        guaranteed = false;
      }
    }

    const outcome: SimulatedTargetOutcome["outcome"] =
      copiesObtained >= row.copiesNeeded
        ? "Reached"
        : copiesObtained > 0
          ? "Partial"
          : "Out of Wishes";

    outcomes.push({
      targetId: row.target.id,
      characterId: row.target.characterId,
      priority: row.target.priority,
      copiesNeeded: row.copiesNeeded,
      copiesObtained,
      wishesSpent: wishesSpentOnTarget,
      pityAfter: pity,
      guaranteedAfter: guaranteed,
      outcome,
      notes:
        outcome === "Reached"
          ? `Obtained all ${copiesObtained} copy/copies using ${wishesSpentOnTarget} wishes.`
          : outcome === "Partial"
            ? `Obtained ${copiesObtained}/${row.copiesNeeded} copies (${wishesSpentOnTarget} wishes spent); shared pity carried at ${pity}/90 (${guaranteed ? "Guaranteed" : "50/50"}).`
            : `Insufficient wishes; shared pity built to ${pity}/90 (${guaranteed ? "Guaranteed" : "50/50"}).`,
    });

    if (input.scenario === "stop_after_first" && outcome === "Reached") {
      stoppedEarly = true;
    }
  }

  const targetsReached = outcomes.filter((o) => o.outcome === "Reached").length;
  const totalWishesSpent = startingWishes - remainingWishes;

  const summary = `Simulated ${input.scenario.replace(/_/g, " ")} with ${startingWishes} wishes: reached ${targetsReached} target goal(s), spent ${totalWishesSpent} wishes, ending at ${remainingWishes} wishes left and shared pity ${pity}/90 (${guaranteed ? "Guaranteed" : "50/50"}).`;

  return {
    scenario: input.scenario,
    startingWishes,
    startingPity: input.sharedPity,
    startingGuaranteed: input.sharedGuaranteed,
    endingWishes: remainingWishes,
    endingPity: pity,
    endingGuaranteed: guaranteed,
    totalWishesSpent,
    targetsReached,
    outcomes,
    summary,
  };
}
