"use client";

import * as React from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AmountStepper } from "@/components/ui/amount-stepper";
import { ElementIcon } from "@/components/ui/element-icon";
import { PrimogemIcon, IntertwinedFateIcon } from "@/components/ui/primogem-icon";
import {
  CharacterTargetPriority,
  CharacterTargetStatus,
  LocalCharacterTargetRecord,
  WishAllocationMode,
} from "@/lib/db/indexed-db";
import { characterTargetRepo } from "@/lib/repositories/CharacterTargetRepository";
import {
  computeMultiTargetWishPlan,
  runWishScenarioSimulation,
  TargetOwnershipInfo,
  WishSimulationScenario,
} from "@/lib/services/multi-target-wish-engine";
import { GENSHIN_DB_CHARACTERS } from "@/lib/data/genshin-db-catalog";
import { CANONICAL_CHARACTERS } from "@/lib/data/canonical-characters";
import { getCharacterPortrait } from "@/lib/data/character-portraits";
import { AddCharacterTargetModal } from "@/components/pull-planner/add-target-modal";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Info,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";

const PRIORITY_META: Record<
  CharacterTargetPriority,
  { label: string; badgeClass: string }
> = {
  MUST_PULL: {
    label: "Must Pull",
    badgeClass: "bg-amber-500/20 text-amber-300 border-amber-400/50",
  },
  HIGH: {
    label: "High",
    badgeClass: "bg-rose-500/20 text-rose-300 border-rose-400/50",
  },
  MEDIUM: {
    label: "Medium",
    badgeClass: "bg-sky-500/20 text-sky-300 border-sky-400/50",
  },
  LOW: {
    label: "Low",
    badgeClass: "bg-slate-500/20 text-slate-300 border-slate-400/40",
  },
};

const STATUS_OPTIONS: Array<{ value: CharacterTargetStatus; label: string }> = [
  { value: "PLANNED", label: "Planned" },
  { value: "UPCOMING", label: "Upcoming" },
  { value: "AVAILABLE", label: "Available" },
  { value: "PULLING", label: "Pulling" },
  { value: "OBTAINED", label: "Obtained" },
  { value: "SKIPPED", label: "Skipped" },
  { value: "PAUSED", label: "Paused" },
];

const SCENARIO_OPTIONS: Array<{ value: WishSimulationScenario; label: string }> = [
  { value: "expected", label: "Expected Outcome (v5.0 Capturing Radiance)" },
  { value: "best_case", label: "Best-Case Outcome" },
  { value: "worst_case", label: "Worst-Case Outcome (100% Guarantee)" },
  { value: "stop_after_first", label: "Obtain #1 Priority Target & Stop" },
  { value: "continue_queue", label: "Continue Pulling Through Queue" },
  { value: "reach_constellation", label: "Focus Selected Target Constellation" },
  { value: "skip_target", label: "Skip Selected Target & Redirect Wishes" },
];

function QueuePortrait({
  characterId,
  name,
  element,
  rarity,
  portraitUrl,
}: {
  characterId: string;
  name: string;
  element: string;
  rarity: number;
  portraitUrl?: string;
}) {
  const fallbackKey = name.replace(/[^A-Za-z0-9]/g, "");
  const iconFile =
    portraitUrl?.match(/(UI_AvatarIcon_[^/?#]+\.png)/i)?.[1] ??
    portraitUrl?.split("/").pop() ??
    (fallbackKey ? `UI_AvatarIcon_${fallbackKey}.png` : undefined);

  const candidates = React.useMemo(() => {
    const urls: string[] = [];
    if (iconFile) {
      urls.push(`https://raw.githubusercontent.com/muakasan/genshin-portraits/master/assets/${iconFile}`);
      urls.push(`https://gi.yatta.moe/assets/UI/${iconFile}`);
      urls.push(`https://enka.network/ui/${iconFile}`);
    }
    if (portraitUrl) urls.push(portraitUrl);
    const local = getCharacterPortrait(characterId, name)?.src;
    if (local) urls.push(local);
    return Array.from(new Set(urls));
  }, [iconFile, portraitUrl, characterId, name]);

  const [idx, setIdx] = React.useState(0);
  React.useEffect(() => {
    setIdx(0);
  }, [characterId]);

  const rarityBg =
    rarity >= 5
      ? "bg-gradient-to-b from-amber-500/30 via-[#1c2d52] to-[#0f1c38] border-amber-400/45"
      : "bg-gradient-to-b from-purple-500/30 via-[#1c2d52] to-[#0f1c38] border-purple-400/45";

  return (
    <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border shrink-0 ${rarityBg}`}>
      {idx < candidates.length ? (
        <img
          src={candidates[idx]}
          alt={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setIdx((i) => i + 1)}
          className="w-full h-full object-cover object-top"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <ElementIcon element={element} size="md" />
        </div>
      )}
    </div>
  );
}

export interface MultiTargetPlannerSectionProps {
  targets: LocalCharacterTargetRecord[];
  allocationsByTargetId: ReadonlyMap<string, number>;
  allocationMode: WishAllocationMode;
  projectedSavingsEnabled: boolean;
  projectedWishes: number;
  primogems: number;
  intertwinedFates: number;
  sharedPity: number;
  sharedGuaranteed: boolean;
  lastFiveStar?: string;
  lastFiveStarFeatured?: boolean;
  ownedCharacters: Array<{ characterId: string; constellation: number }>;
  bannerVersionByCharId: ReadonlyMap<string, string>;
}

export function MultiTargetPlannerSection({
  targets,
  allocationsByTargetId,
  allocationMode,
  projectedSavingsEnabled,
  projectedWishes,
  primogems,
  intertwinedFates,
  sharedPity,
  sharedGuaranteed,
  lastFiveStar,
  lastFiveStarFeatured,
  ownedCharacters,
  bannerVersionByCharId,
}: MultiTargetPlannerSectionProps) {
  const [addModalOpen, setAddModalOpen] = React.useState(false);
  const [draggedId, setDraggedId] = React.useState<string | null>(null);

  // Local simulation state (never writes to Dexie)
  const [simScenario, setSimScenario] = React.useState<WishSimulationScenario>("expected");
  const [simFocusTargetId, setSimFocusTargetId] = React.useState<string>("");
  const [simSkipTargetId, setSimSkipTargetId] = React.useState<string>("");

  const charMetaById = React.useMemo(() => {
    const map = new Map<
      string,
      { name: string; element: string; weaponType: string; rarity: number; portraitUrl?: string }
    >();
    for (const c of GENSHIN_DB_CHARACTERS) {
      map.set(c.id, {
        name: c.name,
        element: c.element,
        weaponType: c.weaponType,
        rarity: c.rarity,
        portraitUrl: (c as { portraitUrl?: string }).portraitUrl,
      });
    }
    for (const c of CANONICAL_CHARACTERS) {
      if (!map.has(c.id)) {
        map.set(c.id, {
          name: c.name,
          element: c.element,
          weaponType: c.weaponType,
          rarity: c.rarity,
        });
      }
    }
    return map;
  }, []);

  const ownershipByCharId = React.useMemo(() => {
    const map = new Map<string, TargetOwnershipInfo>();
    for (const c of ownedCharacters) {
      map.set(c.characterId, { owned: true, currentConstellation: c.constellation });
    }
    return map;
  }, [ownedCharacters]);

  const ownedModalMap = React.useMemo(() => {
    const map = new Map<string, { constellation: number }>();
    for (const c of ownedCharacters) map.set(c.characterId, { constellation: c.constellation });
    return map;
  }, [ownedCharacters]);

  const existingTargetCharIds = React.useMemo(
    () => new Set(targets.map((t) => t.characterId)),
    [targets]
  );

  const plan = React.useMemo(
    () =>
      computeMultiTargetWishPlan({
        targets,
        ownershipByCharId,
        sharedPity,
        sharedGuaranteed,
        primogems,
        intertwinedFates,
        allocationMode,
        manualAllocationsByTargetId: allocationsByTargetId,
        projectedSavingsEnabled,
        projectedWishes,
      }),
    [
      targets,
      ownershipByCharId,
      sharedPity,
      sharedGuaranteed,
      primogems,
      intertwinedFates,
      allocationMode,
      allocationsByTargetId,
      projectedSavingsEnabled,
      projectedWishes,
    ]
  );

  const simulation = React.useMemo(
    () =>
      runWishScenarioSimulation({
        plan,
        scenario: simScenario,
        sharedPity,
        sharedGuaranteed,
        focusTargetId: simFocusTargetId || targets[0]?.id,
        skipTargetId: simSkipTargetId || targets[0]?.id,
      }),
    [plan, simScenario, sharedPity, sharedGuaranteed, simFocusTargetId, simSkipTargetId, targets]
  );

  async function handleMove(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= targets.length) return;
    const ids = targets.map((t) => t.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIndex, 0, moved);
    await characterTargetRepo.reorderTargets(ids);
  }

  async function handleDropOn(targetId: string) {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      return;
    }
    const ids = targets.map((t) => t.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedId(null);
      return;
    }
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    setDraggedId(null);
    await characterTargetRepo.reorderTargets(ids);
  }

  function handleManualAllocate(targetId: string, nextVal: number) {
    // Enforce budget cap when projected savings are off
    const otherAllocated = plan.rows
      .filter((r) => r.target.id !== targetId)
      .reduce((sum, r) => sum + r.allocatedWishes, 0);
    const maxForThis = Math.max(0, plan.budget.permittedBudget - otherAllocated);
    const clamped = Math.min(Math.max(0, Math.floor(nextVal)), maxForThis);
    characterTargetRepo.setManualAllocation(targetId, clamped).catch(console.error);
  }

  return (
    <div className="space-y-6">
      {/* 1. Wish Budget Overview & Shared Character Banner Pity */}
      <Card fantasy className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/60 pb-4">
          <div>
            <h3 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2.5 flex-wrap">
              <Target className="w-6 h-6 text-gold-400" />
              Multi-Character Banner Wish Planner
              <Badge variant="gold" className="text-xs sm:text-sm">
                {targets.length} Target{targets.length === 1 ? "" : "s"}
              </Badge>
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              Plan multiple limited 5★ targets, constellation goals (C0–C6), and wish allocation across shared Character Event Wish &amp; Character Event Wish-2 pity.
            </p>
          </div>

          <Button
            type="button"
            variant="fantasy"
            onClick={() => setAddModalOpen(true)}
            className="gap-2 shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Character Target
          </Button>
        </div>

        {/* Budget KPI Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-xl bg-muted/25 border border-border/70 space-y-1">
            <p className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
              Available Limited Wishes
            </p>
            <p className="text-2xl sm:text-3xl font-black font-mono text-gold-300">
              {plan.budget.availableWishes.toLocaleString()}
            </p>
            <p className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
              <IntertwinedFateIcon className="w-4 h-4" />
              <span>{plan.budget.intertwinedFates} Fates</span>
              <span>+</span>
              <PrimogemIcon className="w-4 h-4" />
              <span>{plan.budget.wishesFromPrimogems} ({plan.budget.remainingPrimogems} rem.)</span>
            </p>
          </div>

          <div className="p-4 rounded-xl bg-muted/25 border border-border/70 space-y-1">
            <p className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
              Shared Character Pity
            </p>
            <div className="flex items-baseline gap-2 flex-wrap">
              <p className="text-2xl sm:text-3xl font-black font-mono text-foreground">
                {sharedPity}/90
              </p>
              <Badge variant={sharedGuaranteed ? "gold" : "outline"} className="text-xs">
                {sharedGuaranteed ? "Guaranteed" : "50/50 Active"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              {lastFiveStar
                ? `Last 5★: ${lastFiveStar} (${lastFiveStarFeatured ? "Featured" : "Non-Featured"})`
                : "Shared across Event Wish & Wish-2"}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-muted/25 border border-border/70 space-y-1">
            <p className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
              Allocated / Unallocated
            </p>
            <p className="text-2xl sm:text-3xl font-black font-mono text-foreground">
              {plan.totalAllocatedWishes}
              <span className="text-base font-normal text-muted-foreground">
                {" "}
                / {plan.budget.permittedBudget}
              </span>
            </p>
            <p className="text-xs text-emerald-400 font-medium">
              {plan.unallocatedWishes} unallocated wishes remaining
            </p>
          </div>

          <div className="p-4 rounded-xl bg-muted/25 border border-border/70 space-y-1">
            <p className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
              Queue Worst-Case Shortfall
            </p>
            <p
              className={`text-2xl sm:text-3xl font-black font-mono ${
                plan.shortfallWishes === 0 ? "text-emerald-400" : "text-amber-300"
              }`}
            >
              {plan.shortfallWishes === 0 ? "0" : `-${plan.shortfallWishes}`}
            </p>
            <p className="text-xs text-muted-foreground">
              {plan.shortfallWishes === 0
                ? "100% covered for all active targets"
                : `~${plan.estimatedAdditionalPrimogemsNeeded.toLocaleString()} Primogems needed`}
            </p>
          </div>
        </div>

        {/* Shared Pity Rule Callout */}
        <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-400/30 text-xs sm:text-sm text-sky-100/95 flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 text-sky-300 shrink-0 mt-0.5" />
          <span>
            <strong>Shared Character Banner Pity (v5.0+ Ruleset):</strong> Character Event Wish and
            Character Event Wish-2 share one pity counter ({sharedPity}/90) and one guarantee status (
            {sharedGuaranteed ? "Guaranteed" : "50/50 + Capturing Radiance"}). Switching targets
            never resets pity, and Acquaint Fates are strictly excluded from limited wish budgets.
          </span>
        </div>

        {/* Allocation Mode Selector */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "priority", label: "Priority Allocation" },
                { id: "manual", label: "Manual Allocation" },
                { id: "balanced", label: "Balanced Allocation" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  characterTargetRepo
                    .savePlannerSettings({ allocationMode: m.id })
                    .catch(console.error)
                }
                className={`px-3.5 py-2 rounded-lg text-sm font-semibold border transition-colors ${
                  allocationMode === m.id
                    ? "bg-[#D7B66D] text-[#101B35] border-[#F2D38A]"
                    : "bg-muted/30 text-muted-foreground border-border/70 hover:text-foreground"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={projectedSavingsEnabled}
              onChange={(e) =>
                characterTargetRepo
                  .savePlannerSettings({
                    projectedSavingsEnabled: e.target.checked,
                    projectedWishes,
                  })
                  .catch(console.error)
              }
              className="h-4 w-4 accent-[#D7B66D] cursor-pointer"
            />
            <span>
              Include projected savings (+{projectedWishes} wishes)
            </span>
          </label>
        </div>

        <p className="text-xs sm:text-sm text-muted-foreground flex items-center gap-2">
          <Info className="w-4 h-4 text-gold-400 shrink-0" />
          <span>{plan.allocationExplanation}</span>
        </p>
      </Card>

      {/* 2. My Character Targets Queue */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-gold-400" />
            My Character Targets ({plan.rows.length})
          </h4>
          {plan.rows.length > 1 && (
            <span className="text-xs sm:text-sm text-muted-foreground">
              Drag cards or use arrows to reorder within priority tiers
            </span>
          )}
        </div>

        {plan.rows.length === 0 ? (
          <Card className="p-8 text-center space-y-3 border-dashed border-border/80">
            <Target className="w-9 h-9 text-gold-400 mx-auto" />
            <div className="space-y-1">
              <p className="text-lg font-bold text-foreground">No Character Targets Queued Yet</p>
              <p className="text-sm text-muted-foreground max-w-lg mx-auto">
                Add one or more limited 5★ characters to assign priorities, set constellation goals (C0–C6), and allocate your {plan.budget.availableWishes} available wishes.
              </p>
            </div>
            <Button
              type="button"
              variant="fantasy"
              onClick={() => setAddModalOpen(true)}
              className="gap-2"
            >
              <Plus className="w-4 h-4" />
              Add Character Target
            </Button>
          </Card>
        ) : (
          <div className="space-y-3.5">
            {plan.rows.map((row, idx) => {
              const meta = charMetaById.get(row.target.characterId);
              const name = meta?.name ?? row.target.characterId;
              const element = meta?.element ?? "None";
              const rarity = meta?.rarity ?? 5;
              const pMeta = PRIORITY_META[row.target.priority];
              const bannerLabel =
                row.target.bannerId || bannerVersionByCharId.get(row.target.characterId);
              const progressPct =
                row.worstCaseWishes > 0
                  ? Math.min(100, Math.round((row.allocatedWishes / row.worstCaseWishes) * 100))
                  : 100;
              const isPaused = row.target.status === "PAUSED";

              return (
                <Card
                  key={row.target.id}
                  draggable
                  onDragStart={() => setDraggedId(row.target.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOn(row.target.id)}
                  className={`p-4 sm:p-5 border transition-all ${
                    draggedId === row.target.id
                      ? "opacity-60 border-gold-400"
                      : !row.isActive
                        ? "opacity-75 border-border/50 bg-muted/15"
                        : "border-border/80 bg-card/85 hover:border-gold-500/45"
                  }`}
                >
                  <div className="flex flex-col xl:flex-row gap-4 justify-between">
                    {/* Left: Drag Handle + Portrait + Identity & Controls */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="flex flex-col items-center gap-1 pt-1 shrink-0">
                        <GripVertical
                          className="w-4 h-4 text-muted-foreground cursor-grab"
                          aria-label="Drag to reorder"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMove(idx, -1)}
                          aria-label={`Move ${name} up`}
                          className="p-1 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === plan.rows.length - 1}
                          onClick={() => handleMove(idx, 1)}
                          aria-label={`Move ${name} down`}
                          className="p-1 rounded hover:bg-muted/60 text-muted-foreground hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <QueuePortrait
                        characterId={row.target.characterId}
                        name={name}
                        element={element}
                        rarity={rarity}
                        portraitUrl={meta?.portraitUrl}
                      />

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono text-muted-foreground">#{idx + 1}</span>
                          <h5 className="text-lg font-bold text-foreground truncate">{name}</h5>
                          {element !== "None" && <ElementIcon element={element} size="sm" />}
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${pMeta.badgeClass}`}
                          >
                            {pMeta.label}
                          </span>
                          {bannerLabel && (
                            <Badge variant="outline" className="text-xs font-mono">
                              {bannerLabel}
                            </Badge>
                          )}
                        </div>

                        {/* Priority, Status & Constellation Goal Controls */}
                        <div className="flex flex-wrap items-center gap-2.5 text-sm">
                          <label className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <span>Priority:</span>
                            <select
                              aria-label={`${name} priority`}
                              value={row.target.priority}
                              onChange={(e) =>
                                characterTargetRepo
                                  .updateTarget(row.target.id, {
                                    priority: e.target.value as CharacterTargetPriority,
                                  })
                                  .catch(console.error)
                              }
                              className="h-8 rounded-md border border-border/80 px-2 text-xs sm:text-sm text-foreground"
                            >
                              <option value="MUST_PULL">Must Pull</option>
                              <option value="HIGH">High</option>
                              <option value="MEDIUM">Medium</option>
                              <option value="LOW">Low</option>
                            </select>
                          </label>

                          <label className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <span>Goal:</span>
                            <select
                              aria-label={`${name} target constellation`}
                              value={row.target.targetConstellation}
                              onChange={(e) =>
                                characterTargetRepo
                                  .updateTarget(row.target.id, {
                                    targetConstellation: Number(e.target.value),
                                  })
                                  .catch(console.error)
                              }
                              className="h-8 rounded-md border border-border/80 px-2 text-xs sm:text-sm text-foreground font-mono"
                            >
                              {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                                <option key={c} value={c}>
                                  C{c}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <span>Status:</span>
                            <select
                              aria-label={`${name} status`}
                              value={row.target.status}
                              onChange={(e) =>
                                characterTargetRepo
                                  .updateTarget(row.target.id, {
                                    status: e.target.value as CharacterTargetStatus,
                                  })
                                  .catch(console.error)
                              }
                              className="h-8 rounded-md border border-border/80 px-2 text-xs sm:text-sm text-foreground"
                            >
                              {STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        {/* Constellation Ownership & Copies Needed */}
                        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-muted-foreground">
                          <span>
                            Current:{" "}
                            <strong className="text-foreground font-mono">
                              {row.owned ? `C${row.currentConstellation}` : "Unowned"}
                            </strong>
                          </span>
                          <span>→</span>
                          <span>
                            Target:{" "}
                            <strong className="text-gold-300 font-mono">
                              C{row.target.targetConstellation}
                            </strong>
                          </span>
                          <span>·</span>
                          <span>
                            Copies Needed:{" "}
                            <strong className="text-foreground font-mono">
                              {row.copiesNeeded}
                            </strong>
                          </span>
                          {row.isActive && row.startPity > 0 && (
                            <span className="text-sky-300 font-mono">
                              (Starts at {row.startPity}/90 {row.startGuaranteed ? "Guaranteed" : "50/50"})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Wish Allocation, Estimates, Probability & Actions */}
                    <div className="flex flex-col justify-between gap-3 xl:w-[370px] shrink-0 border-t xl:border-t-0 xl:border-l border-border/60 pt-3 xl:pt-0 xl:pl-4">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="p-2 rounded-lg bg-muted/30 border border-border/50">
                          <p className="text-[11px] text-muted-foreground uppercase">Expected</p>
                          <p className="text-base font-bold font-mono text-foreground">
                            {row.expectedWishes}
                          </p>
                        </div>
                        <div className="p-2 rounded-lg bg-muted/30 border border-border/50">
                          <p className="text-[11px] text-muted-foreground uppercase">Worst-Case</p>
                          <p className="text-base font-bold font-mono text-amber-300">
                            {row.worstCaseWishes}
                          </p>
                        </div>
                        <div className="p-2 rounded-lg bg-muted/30 border border-border/50">
                          <p className="text-[11px] text-muted-foreground uppercase">Est. Chance</p>
                          <p
                            className={`text-base font-bold font-mono ${
                              row.goalProbabilityPct === 100
                                ? "text-emerald-400"
                                : row.goalProbabilityPct >= 55
                                  ? "text-gold-300"
                                  : "text-amber-300"
                            }`}
                          >
                            {row.goalProbabilityPct}%
                          </p>
                        </div>
                      </div>

                      {/* Allocation Display or Manual Stepper */}
                      {allocationMode === "manual" && row.isActive ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">Manual Allocation (Wishes)</span>
                            <span className="font-mono text-gold-300">
                              {row.remainingNeededWorstCase === 0
                                ? "100% Guaranteed"
                                : `-${row.remainingNeededWorstCase} to 100%`}
                            </span>
                          </div>
                          <AmountStepper
                            id={`manual-alloc-${row.target.id}`}
                            ariaLabel={`Allocated wishes for ${name}`}
                            value={row.allocatedWishes}
                            min={0}
                            max={plan.budget.permittedBudget}
                            step={10}
                            fullWidth
                            heightClass="h-9"
                            onChange={(val) => handleManualAllocate(row.target.id, val)}
                          />
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs sm:text-sm">
                            <span className="text-muted-foreground">
                              Allocated:{" "}
                              <strong className="font-mono text-gold-300">
                                {row.allocatedWishes} wishes
                              </strong>
                            </span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {row.remainingNeededWorstCase === 0
                                ? "Guaranteed ✓"
                                : `${row.remainingNeededWorstCase} short of worst-case`}
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-muted/60 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                progressPct >= 100 ? "bg-emerald-500" : "bg-gold-500"
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Quick Actions: Pause/Resume & Remove */}
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            characterTargetRepo
                              .updateTarget(row.target.id, {
                                status: isPaused ? "PLANNED" : "PAUSED",
                              })
                              .catch(console.error)
                          }
                          className="h-8 px-3 text-xs gap-1.5"
                        >
                          {isPaused ? (
                            <>
                              <Play className="w-3.5 h-3.5" /> Resume
                            </>
                          ) : (
                            <>
                              <Pause className="w-3.5 h-3.5" /> Pause
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            characterTargetRepo.removeTarget(row.target.id).catch(console.error)
                          }
                          className="h-8 px-3 text-xs text-rose-400 hover:text-rose-300 gap-1"
                          title="Remove target from planner (keeps character in your collection)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Wish Scenario Simulator (Pure / Non-Destructive) */}
      {plan.rows.length > 0 && (
        <Card className="p-5 sm:p-6 border-border/80 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border/60 pb-3.5">
            <div>
              <h4 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-400" />
                Wish Scenario Simulator
                <Badge variant="outline" className="text-xs">
                  Read-Only · Never Modifies Saved Data
                </Badge>
              </h4>
              <p className="text-sm text-muted-foreground mt-0.5">
                Simulate best-case, expected, worst-case, and target-skipping outcomes starting from your real shared pity ({sharedPity}/90, {sharedGuaranteed ? "Guaranteed" : "50/50"}).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSimScenario("expected");
                setSimFocusTargetId("");
                setSimSkipTargetId("");
              }}
              className="gap-1.5 shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Simulation
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <span>Scenario:</span>
              <select
                value={simScenario}
                onChange={(e) => setSimScenario(e.target.value as WishSimulationScenario)}
                className="h-10 rounded-md border border-border/80 px-3 text-sm text-foreground"
              >
                {SCENARIO_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {simScenario === "reach_constellation" && (
              <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <span>Focus Target:</span>
                <select
                  value={simFocusTargetId || targets[0]?.id || ""}
                  onChange={(e) => setSimFocusTargetId(e.target.value)}
                  className="h-10 rounded-md border border-border/80 px-3 text-sm text-foreground"
                >
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {charMetaById.get(t.characterId)?.name ?? t.characterId} (C{t.targetConstellation})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {simScenario === "skip_target" && (
              <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <span>Skip Target:</span>
                <select
                  value={simSkipTargetId || targets[0]?.id || ""}
                  onChange={(e) => setSimSkipTargetId(e.target.value)}
                  className="h-10 rounded-md border border-border/80 px-3 text-sm text-foreground"
                >
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {charMetaById.get(t.characterId)?.name ?? t.characterId}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-purple-500/10 border border-purple-400/30 text-sm text-foreground">
            {simulation.summary}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {simulation.outcomes.map((o) => {
              const name = charMetaById.get(o.characterId)?.name ?? o.characterId;
              return (
                <div
                  key={o.targetId}
                  className={`p-3.5 rounded-xl border space-y-1.5 ${
                    o.outcome === "Reached"
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : o.outcome === "Partial"
                        ? "border-amber-500/40 bg-amber-500/10"
                        : "border-border/60 bg-muted/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-base text-foreground truncate">{name}</span>
                    <Badge
                      variant={o.outcome === "Reached" ? "gold" : "outline"}
                      className="text-xs shrink-0"
                    >
                      {o.outcome === "Reached" && <CheckCircle2 className="w-3.5 h-3.5 mr-1" />}
                      {o.outcome === "Out of Wishes" && <AlertTriangle className="w-3.5 h-3.5 mr-1" />}
                      {o.outcome}
                    </Badge>
                  </div>
                  <p className="text-xs font-mono text-muted-foreground">
                    Copies: {o.copiesObtained}/{o.copiesNeeded} · Spent: {o.wishesSpent} wishes · Ending Pity: {o.pityAfter}/90 ({o.guaranteedAfter ? "Guaranteed" : "50/50"})
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">{o.notes}</p>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Add Character Target Modal */}
      <AddCharacterTargetModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        existingTargetCharIds={existingTargetCharIds}
        ownedByCharId={ownedModalMap}
        bannerVersionByCharId={bannerVersionByCharId}
        onConfirmAdd={async (entries) => {
          await characterTargetRepo.addTargets(entries);
        }}
      />
    </div>
  );
}
