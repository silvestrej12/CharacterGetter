"use client";

import * as React from "react";
import { Link } from "react-router-dom";
import { AppShell } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  TrendingUp,
  Calendar,
  BookOpen,
  Crown,
  ChevronDown,
  ChevronUp,
  Zap,
  Swords,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { CANONICAL_CHARACTERS } from "@/lib/data/canonical-characters";
import { GENSHIN_DB_CHARACTERS, GENSHIN_DB_WEAPONS } from "@/lib/data/genshin-db-catalog";
import {
  calculateCharacterMaterialRequirements,
  calculateWeaponMaterialRequirements,
  MaterialRequirementSummary,
} from "@/lib/data/resources";
import { getTodayDomains } from "@/lib/data/progression-data";
import { CalculationService } from "@/lib/services/calculation-service";
import { CalculationDetailsTrigger } from "@/components/ui/calculation-details";
import { ElementIcon, getElementBarColor, getElementColor } from "@/components/ui/element-icon";
import { ResourceIcon } from "@/components/ui/resource-icon";
import {
  usePlayerCharacters,
  usePlayerResources,
  usePlayerWeapons,
} from "@/lib/hooks/use-local-player";

export default function ProgressionPage() {
  const { characters: localCharacters } = usePlayerCharacters();
  const { weapons: localWeapons } = usePlayerWeapons();
  const { resources: storedResources } = usePlayerResources();

  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [expandedWeaponId, setExpandedWeaponId] = React.useState<string | null>(null);

  const todayDomains = React.useMemo(() => getTodayDomains(), []);
  const dayName = React.useMemo(
    () =>
      ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][
        new Date().getDay()
      ],
    []
  );

  // Lookup maps for shared game catalog definitions
  const charMetaById = React.useMemo(() => {
    const m = new Map<string, { name: string; element: string; rarity: number; weaponType: string }>();
    for (const c of GENSHIN_DB_CHARACTERS) {
      m.set(c.id.toLowerCase(), {
        name: c.name,
        element: c.element,
        rarity: c.rarity,
        weaponType: c.weaponType,
      });
    }
    for (const c of CANONICAL_CHARACTERS) {
      m.set(c.id.toLowerCase(), {
        name: c.name,
        element: c.element,
        rarity: c.rarity,
        weaponType: c.weaponType,
      });
    }
    return m;
  }, []);

  const weaponMetaById = React.useMemo(() => {
    const m = new Map<string, { name: string; rarity: number; weaponType: string }>();
    for (const w of GENSHIN_DB_WEAPONS) {
      m.set(w.id.toLowerCase(), {
        name: w.name,
        rarity: w.rarity,
        weaponType: w.weaponType,
      });
    }
    return m;
  }, []);

  // Single centralized local inventory map from Dexie
  const ownedByResourceId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const r of storedResources) {
      map.set(r.itemId, r.quantity);
    }
    return map;
  }, [storedResources]);

  const characters = React.useMemo(
    () =>
      localCharacters.map((c) => {
        const meta = charMetaById.get(c.characterId.toLowerCase());
        return {
          ...c,
          name: meta?.name ?? c.characterId,
          element: meta?.element ?? "Anemo",
          rarity: (meta?.rarity ?? 5) as 4 | 5,
          weaponType: meta?.weaponType ?? "Sword",
          targetLevel: 90,
          targetAscension: 6,
          targetTalentNormal: 9,
          targetTalentSkill: 9,
          targetTalentBurst: 9,
        };
      }),
    [localCharacters, charMetaById]
  );

  const inProgress = React.useMemo(
    () =>
      characters.filter(
        (c) =>
          c.level < (c.targetLevel || 90) ||
          c.ascension < (c.targetAscension || 6) ||
          c.talentNormal < (c.targetTalentNormal || 9) ||
          c.talentSkill < (c.targetTalentSkill || 9) ||
          c.talentBurst < (c.targetTalentBurst || 9)
      ),
    [characters]
  );

  const complete = React.useMemo(
    () =>
      characters.filter(
        (c) =>
          c.level >= (c.targetLevel || 90) &&
          c.ascension >= (c.targetAscension || 6) &&
          c.talentNormal >= (c.targetTalentNormal || 9) &&
          c.talentSkill >= (c.targetTalentSkill || 9) &&
          c.talentBurst >= (c.targetTalentBurst || 9)
      ),
    [characters]
  );

  const inProgressWeapons = React.useMemo(
    () =>
      localWeapons
        .filter((w) => w.level < 90 || w.ascension < 6)
        .map((w) => {
          const meta = weaponMetaById.get(w.weaponId.toLowerCase());
          const targetAsc = (meta?.rarity ?? 4) <= 2 ? 4 : 6;
          const mats = calculateWeaponMaterialRequirements({
            weaponId: w.weaponId,
            currentAscension: w.ascension,
            targetAscension: targetAsc,
            ownedByResourceId,
          });
          return {
            ...w,
            displayName: meta?.name ?? w.name,
            rarity: meta?.rarity ?? 4,
            weaponType: meta?.weaponType ?? "Sword",
            targetAsc,
            materials: mats,
          };
        }),
    [localWeapons, weaponMetaById, ownedByResourceId]
  );

  // Aggregate all missing materials across in-progress characters and weapons for the Farming Planner
  const farmingGroups = React.useMemo(() => {
    const totals = new Map<string, MaterialRequirementSummary>();

    const mergeItem = (item: MaterialRequirementSummary) => {
      if (item.required <= 0) return;
      const existing = totals.get(item.resourceId);
      if (existing) {
        const nextReq = existing.required + item.required;
        totals.set(item.resourceId, {
          ...existing,
          required: nextReq,
          missing: Math.max(0, nextReq - existing.owned),
        });
      } else {
        totals.set(item.resourceId, { ...item });
      }
    };

    for (const c of inProgress) {
      const reqs = calculateCharacterMaterialRequirements({
        characterId: c.characterId,
        currentAscension: c.ascension,
        targetAscension: Math.max(c.ascension, c.targetAscension || 6),
        currentTalents: [c.talentNormal, c.talentSkill, c.talentBurst],
        targetTalents: [
          Math.max(c.talentNormal, c.targetTalentNormal || 9),
          Math.max(c.talentSkill, c.targetTalentSkill || 9),
          Math.max(c.talentBurst, c.targetTalentBurst || 9),
        ],
        ownedByResourceId,
      });
      reqs.forEach(mergeItem);
    }

    for (const w of inProgressWeapons) {
      w.materials.forEach(mergeItem);
    }

    const missingOnly = Array.from(totals.values()).filter((m) => m.missing > 0);
    const groups = new Map<
      string,
      { label: string; days?: string[]; openToday: boolean; items: MaterialRequirementSummary[] }
    >();

    for (const item of missingOnly) {
      const groupKey = item.domainName
        ? `domain:${item.domainName}`
        : item.bossName
          ? `boss:${item.bossName}`
          : `cat:${item.category}`;
      const label = item.domainName
        ? item.domainName
        : item.bossName
          ? `Boss: ${item.bossName}`
          : item.category === "crown"
            ? "Crowns of Insight"
            : item.category === "currency"
              ? "Mora & Currency"
              : item.category === "ascension_gem"
                ? "Ascension Gems"
                : item.category === "local_specialty"
                  ? "Local Specialties"
                  : "Enemy Drops & Materials";
      const openToday = Boolean(item.farmingDays?.includes(dayName));
      const existing = groups.get(groupKey);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(groupKey, { label, days: item.farmingDays, openToday, items: [item] });
      }
    }

    return Array.from(groups.values()).sort((a, b) => {
      if (a.openToday !== b.openToday) return a.openToday ? -1 : 1;
      return b.items.length - a.items.length || a.label.localeCompare(b.label);
    });
  }, [inProgress, inProgressWeapons, ownedByResourceId, dayName]);

  const totalMissingCount = React.useMemo(
    () => farmingGroups.reduce((sum, g) => sum + g.items.length, 0),
    [farmingGroups]
  );

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5 flex-wrap">
            Character &amp; Weapon Progression
            <Badge variant="outline" className="text-xs sm:text-sm font-mono">
              Live Dexie Inventory
            </Badge>
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Ascension targets, per-talent material breakdowns, weapon materials, and farming day planner backed by your local inventory.
          </p>
        </div>
        <Link to="/resources">
          <Button size="sm" variant="outline" className="gap-1.5">
            <BookOpen className="w-4 h-4" />
            Edit Inventory
          </Button>
        </Link>
      </div>

      {/* Today's Domains */}
      <Card className="p-4 border-border/70 space-y-2">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-gold-500" />
          <h3 className="font-semibold text-sm text-foreground">
            Today&apos;s Talent Domains — {dayName}
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          {todayDomains.map((d) => (
            <div
              key={d.name}
              className="text-xs bg-muted/50 border border-border/60 rounded px-3 py-1.5"
            >
              <span className="font-medium text-foreground">{d.name}</span>
              <span className="text-muted-foreground ml-2">{d.books.join(" · ")}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            label: "In Progress",
            value: inProgress.length,
            icon: TrendingUp,
            iconCls: "bg-gold-500/15 text-gold-500",
          },
          {
            label: "Fully Built",
            value: complete.length,
            icon: Zap,
            iconCls: "bg-emerald-500/15 text-emerald-500",
          },
          {
            label: "Weapons Building",
            value: inProgressWeapons.length,
            icon: Swords,
            iconCls: "bg-sky-500/15 text-sky-500",
          },
          {
            label: "Missing Materials",
            value: totalMissingCount,
            icon: Crown,
            iconCls: "bg-purple-500/15 text-purple-400",
          },
        ].map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label} className="p-4 border-border/70 flex items-center gap-3">
              <div className={`p-2.5 rounded-lg ${s.iconCls}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase font-medium">{s.label}</p>
                <p className="text-xl font-bold font-mono">{s.value}</p>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Empty state if user has no owned characters yet */}
      {characters.length === 0 && inProgressWeapons.length === 0 && (
        <Card className="p-8 border-border/70 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-gold-400 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-foreground">No Characters or Weapons Tracked Yet</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Add characters on the Characters page or weapons on the Weapons page to automatically compute required and missing ascension &amp; talent materials against your local inventory.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <Link to="/characters">
              <Button size="sm">Go to Characters</Button>
            </Link>
            <Link to="/weapons">
              <Button size="sm" variant="outline">Go to Weapons</Button>
            </Link>
          </div>
        </Card>
      )}

      {/* Farming Planner: Missing Materials Grouped by Domain & Availability Day */}
      {farmingGroups.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Calendar className="w-4 h-4 text-gold-500" />
              Farming Planner — Missing Materials by Domain &amp; Source ({totalMissingCount})
            </h3>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {farmingGroups.map((group) => (
              <Card
                key={group.label}
                className={`p-4 space-y-3 ${
                  group.openToday ? "border-gold-500/50 bg-gold-500/5" : "border-border/70"
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-foreground">{group.label}</span>
                  <div className="flex items-center gap-1.5">
                    {group.openToday && (
                      <Badge variant="gold" className="text-[11px]">
                        Open Today
                      </Badge>
                    )}
                    {group.days && group.days.length > 0 && (
                      <span className="text-[11px] font-mono text-muted-foreground">
                        {group.days.map((d) => d.slice(0, 3)).join("/")}
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {group.items.map((item) => (
                    <div
                      key={item.resourceId}
                      className="flex items-center gap-2.5 p-2 rounded-lg bg-muted/30 border border-border/50"
                    >
                      <ResourceIcon
                        resourceId={item.resourceId}
                        name={item.name}
                        iconUrl={item.iconUrl}
                        className="w-8 h-8"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-foreground truncate" title={item.name}>
                          {item.name}
                        </p>
                        <p className="text-[11px] font-mono text-muted-foreground">
                          Have {item.owned.toLocaleString()} / {item.required.toLocaleString()}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[11px] font-mono text-amber-300 border-amber-500/40 shrink-0">
                        -{item.missing.toLocaleString()}
                      </Badge>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* In-Progress Characters */}
      {inProgress.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-gold-500" />
            Characters In Progress ({inProgress.length})
          </h3>
          <div className="space-y-2">
            {inProgress.map((c) => {
              const isExpanded = expandedId === c.characterId;
              const targetAsc = Math.max(c.ascension, c.targetAscension || 6);
              const targetTalents: [number, number, number] = [
                Math.max(c.talentNormal, c.targetTalentNormal || 9),
                Math.max(c.talentSkill, c.targetTalentSkill || 9),
                Math.max(c.talentBurst, c.targetTalentBurst || 9),
              ];
              const materials = calculateCharacterMaterialRequirements({
                characterId: c.characterId,
                currentAscension: c.ascension,
                targetAscension: targetAsc,
                currentTalents: [c.talentNormal, c.talentSkill, c.talentBurst],
                targetTalents,
                ownedByResourceId,
              });
              const missingMaterials = materials.filter((m) => m.missing > 0);

              return (
                <Card key={c.characterId} className="border-border/70 overflow-hidden">
                  <button
                    className="w-full p-4 flex items-center gap-4 text-left hover:bg-muted/30 transition-colors"
                    onClick={() => setExpandedId(isExpanded ? null : c.characterId)}
                  >
                    <ElementIcon element={c.element} size="md" showBg className="shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-foreground">{c.name}</span>
                        <Badge
                          variant={c.rarity === 5 ? "five-star" : "four-star"}
                          className="text-xs"
                        >
                          {"★".repeat(c.rarity)}
                        </Badge>
                        <span className={`text-xs font-medium ${getElementColor(c.element)}`}>
                          {c.element}
                        </span>
                        {missingMaterials.length > 0 ? (
                          <Badge variant="outline" className="text-[11px] text-amber-300 border-amber-500/35">
                            {missingMaterials.length} materials missing
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[11px] text-emerald-300 border-emerald-500/35">
                            Materials Ready
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground flex-wrap">
                        <span>
                          Lv {c.level}/{c.targetLevel || 90}
                        </span>
                        <span>
                          Asc {c.ascension} → {targetAsc}
                        </span>
                        <span>
                          Talents {c.talentNormal}/{c.talentSkill}/{c.talentBurst} →{" "}
                          {targetTalents.join("/")}
                        </span>
                      </div>
                    </div>
                    <div className="hidden sm:flex items-center gap-2.5 shrink-0">
                      <div className="w-28 h-2.5 rounded-full bg-muted/60 overflow-hidden">
                        <div
                          className={`h-2.5 rounded-full ${getElementBarColor(c.element)}`}
                          style={{ width: `${Math.min(100, Math.round((c.level / 90) * 100))}%` }}
                        />
                      </div>
                      <span className="text-sm font-mono font-semibold text-muted-foreground w-10 text-right">
                        {Math.min(100, Math.round((c.level / 90) * 100))}%
                      </span>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="border-t border-border/50 px-4 pb-4 pt-3 bg-muted/20 space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <p className="text-xs font-semibold text-foreground uppercase tracking-wide">
                          Required Materials (Asc {c.ascension}→{targetAsc} · Talents{" "}
                          {c.talentNormal}/{c.talentSkill}/{c.talentBurst} →{" "}
                          {targetTalents.join("/")})
                        </p>
                        {(() => {
                          const calc = CalculationService.calculateAscensionMaterialRequirement(
                            c.ascension,
                            targetAsc,
                            c.rarity
                          );
                          return (
                            <CalculationDetailsTrigger
                              meta={calc.meta}
                              explanation={calc.explanation}
                              triggerLabel="Rules & Sources"
                            />
                          );
                        })()}
                      </div>

                      {materials.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Material mapping unavailable for this character in genshin-db.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {materials.map((m) => (
                            <div
                              key={m.resourceId}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border ${
                                m.missing === 0
                                  ? "border-emerald-500/30 bg-emerald-500/5"
                                  : "border-border/60 bg-background/50"
                              }`}
                            >
                              <ResourceIcon
                                resourceId={m.resourceId}
                                name={m.name}
                                iconUrl={m.iconUrl}
                                className="w-8 h-8"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-foreground truncate" title={m.name}>
                                  {m.name}
                                </p>
                                <p className="text-[11px] font-mono text-muted-foreground">
                                  {m.owned.toLocaleString()} / {m.required.toLocaleString()}
                                </p>
                              </div>
                              {m.missing === 0 ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                              ) : (
                                <span className="text-[11px] font-mono text-amber-300 shrink-0">
                                  -{m.missing.toLocaleString()}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Weapons In Progress */}
      {inProgressWeapons.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Swords className="w-4 h-4 text-sky-400" />
            Weapons In Progress ({inProgressWeapons.length})
          </h3>
          <div className="space-y-2">
            {inProgressWeapons.map((w) => {
              const isExpanded = expandedWeaponId === w.id;
              const missing = w.materials.filter((m) => m.missing > 0);
              return (
                <Card key={w.id} className="border-border/70 overflow-hidden">
                  <button
                    className="w-full p-4 flex items-center gap-4 text-left hover:bg-muted/30 transition-colors"
                    onClick={() => setExpandedWeaponId(isExpanded ? null : w.id)}
                  >
                    <div className="p-2 rounded-lg bg-sky-500/15 text-sky-400 shrink-0">
                      <Swords className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-foreground">{w.displayName}</span>
                        <Badge
                          variant={w.rarity >= 5 ? "five-star" : "four-star"}
                          className="text-xs"
                        >
                          {"★".repeat(Math.min(5, Math.max(1, w.rarity)))}
                        </Badge>
                        <span className="text-xs text-muted-foreground">{w.weaponType}</span>
                        {missing.length > 0 ? (
                          <Badge variant="outline" className="text-[11px] text-amber-300 border-amber-500/35">
                            {missing.length} materials missing
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[11px] text-emerald-300 border-emerald-500/35">
                            Materials Ready
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Lv {w.level}/90 · Asc {w.ascension} → {w.targetAsc} · R{w.refinement}
                      </p>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="border-t border-border/50 px-4 pb-4 pt-3 bg-muted/20">
                      {w.materials.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No remaining ascension materials required.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {w.materials.map((m) => (
                            <div
                              key={m.resourceId}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border ${
                                m.missing === 0
                                  ? "border-emerald-500/30 bg-emerald-500/5"
                                  : "border-border/60 bg-background/50"
                              }`}
                            >
                              <ResourceIcon
                                resourceId={m.resourceId}
                                name={m.name}
                                iconUrl={m.iconUrl}
                                className="w-8 h-8"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-foreground truncate" title={m.name}>
                                  {m.name}
                                </p>
                                <p className="text-[11px] font-mono text-muted-foreground">
                                  {m.owned.toLocaleString()} / {m.required.toLocaleString()}
                                </p>
                              </div>
                              {m.missing === 0 ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                              ) : (
                                <span className="text-[11px] font-mono text-amber-300 shrink-0">
                                  -{m.missing.toLocaleString()}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Fully Built Characters */}
      {complete.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Zap className="w-4 h-4 text-green-500" />
            Fully Built ({complete.length})
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {complete.map((c) => (
              <Card key={c.characterId} className="p-3 border-border/70 flex items-center gap-3">
                <ElementIcon element={c.element} size="sm" showBg className="shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Lv {c.level} · Talents {c.talentNormal}/{c.talentSkill}/{c.talentBurst}
                  </p>
                </div>
                <Badge
                  variant="default"
                  className="text-xs text-green-600 dark:text-green-400 bg-green-500/10 border border-green-500/20"
                >
                  ✓
                </Badge>
              </Card>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}
