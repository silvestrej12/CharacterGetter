"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/stat-card";
import { Pagination } from "@/components/ui/pagination";
import { WeaponCard } from "@/components/ui/weapon-card";
import { AddWeaponModal } from "@/components/weapons/add-weapon-modal";
import {
  WeaponDetailsModal,
  CharacterSummaryForWeapon,
} from "@/components/weapons/weapon-details-modal";
import { weaponCatalogRepo, SharedWeaponSummary } from "@/lib/repositories/WeaponCatalogRepository";
import { playerWeaponRepo } from "@/lib/repositories/PlayerWeaponRepository";
import { usePlayerCharacters, usePlayerWeapons } from "@/lib/hooks/use-local-player";
import { LocalWeaponRecord } from "@/lib/db/indexed-db";
import { CANONICAL_CHARACTERS } from "@/lib/data/canonical-characters";
import { GENSHIN_DB_CHARACTERS } from "@/lib/data/genshin-db-catalog";
import { getDemoData } from "@/lib/data/demo-provider";
import { computeWeaponStatsAtLevel } from "@/lib/utils/progression";
import { useWeaponModelManifest } from "@/lib/weapons/weapon-3d-manifest";
import { Box, Plus, Search, Shield, Sparkles, Star, Sword, Trophy } from "lucide-react";

const WEAPON_TYPES = ["All", "Sword", "Claymore", "Polearm", "Bow", "Catalyst"] as const;
const CONCRETE_WEAPON_TYPES = ["Sword", "Claymore", "Polearm", "Bow", "Catalyst"] as const;
const RARITIES = [
  { label: "All", value: "All" },
  { label: "5-Star", value: "5" },
  { label: "4-Star", value: "4" },
  { label: "3-Star", value: "3" },
] as const;

const EMPTY_CATALOG: SharedWeaponSummary[] = [];

interface OwnedWeaponViewItem {
  key: string;
  catalog: SharedWeaponSummary;
  instance: LocalWeaponRecord;
}

export default function WeaponsPage() {
  const { weapons: ownedWeapons, isLoading: loadingOwned } = usePlayerWeapons();
  const { characters: dexieCharacters } = usePlayerCharacters();

  const { data, isLoading: loadingCatalog } = useQuery({
    queryKey: ["weapon-catalog"],
    queryFn: () => weaponCatalogRepo.getWeapons(),
    staleTime: 5 * 60_000,
  });
  const catalog = data?.weapons ?? EMPTY_CATALOG;
  const catalogSource = data?.source ?? "builtin";

  // Build unified character roster (demo + Dexie owned characters) for equipment compatibility
  const characters = React.useMemo<CharacterSummaryForWeapon[]>(() => {
    const byId = new Map<string, CharacterSummaryForWeapon>();
    for (const c of getDemoData().characters) {
      byId.set(c.characterId, {
        characterId: c.characterId,
        name: c.name,
        element: c.element,
        weaponType: c.weaponType,
        rarity: c.rarity,
      });
    }
    for (const dc of dexieCharacters) {
      if (!byId.has(dc.characterId)) {
        const def =
          CANONICAL_CHARACTERS.find((c) => c.id === dc.characterId) ??
          GENSHIN_DB_CHARACTERS.find((c) => c.id === dc.characterId);
        if (def) {
          byId.set(dc.characterId, {
            characterId: def.id,
            name: def.name,
            element: def.element,
            weaponType: def.weaponType,
            rarity: def.rarity,
          });
        }
      }
    }
    return Array.from(byId.values());
  }, [dexieCharacters]);

  const charNameById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const c of GENSHIN_DB_CHARACTERS) map.set(c.id, c.name);
    for (const c of CANONICAL_CHARACTERS) map.set(c.id, c.name);
    for (const c of characters) map.set(c.characterId, c.name);
    return map;
  }, [characters]);

  // Filters & Pagination (strictly applied to owned weapon instances)
  const [searchQuery, setSearchQuery] = React.useState("");
  const deferredSearch = React.useDeferredValue(searchQuery);
  const [selectedType, setSelectedType] = React.useState<string>("All");
  const [selectedRarity, setSelectedRarity] = React.useState<string>("All");
  const [equippedFilter, setEquippedFilter] = React.useState<"All" | "Equipped" | "Unequipped">("All");
  const [only3D, setOnly3D] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<"rarity" | "level" | "atk" | "name">("rarity");
  const { has3DModel } = useWeaponModelManifest();
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(12);

  // Modal states
  const [showAddModal, setShowAddModal] = React.useState(false);
  const [activeModalTarget, setActiveModalTarget] = React.useState<{
    catalogId: string;
    instanceId: string;
    initialEditing?: boolean;
  } | null>(null);

  const catalogById = React.useMemo(
    () => new Map(catalog.map((w) => [w.id, w])),
    [catalog]
  );

  const ownedCountsByWeaponId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const w of ownedWeapons) {
      map.set(w.weaponId, (map.get(w.weaponId) ?? 0) + 1);
    }
    return map;
  }, [ownedWeapons]);

  // Resolve each owned Dexie weapon instance against its shared catalog definition
  const ownedItems = React.useMemo<OwnedWeaponViewItem[]>(() => {
    return ownedWeapons.map((inst) => ({
      key: inst.id,
      catalog: catalogById.get(inst.weaponId) ?? {
        id: inst.weaponId,
        name: inst.name,
        weaponType: "Sword",
        rarity: 4,
      },
      instance: inst,
    }));
  }, [ownedWeapons, catalogById]);

  // Ownership statistics (reflects actual player ownership)
  const uniqueOwnedCount = ownedCountsByWeaponId.size;
  const equippedCount = React.useMemo(
    () => ownedWeapons.filter((w) => Boolean(w.equippedTo)).length,
    [ownedWeapons]
  );
  const completionPct =
    catalog.length > 0 ? Math.round((uniqueOwnedCount / catalog.length) * 100) : 0;

  const ownedByRarity = React.useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0 };
    for (const item of ownedItems) {
      if (item.catalog.rarity >= 5) counts[5]++;
      else if (item.catalog.rarity === 4) counts[4]++;
      else counts[3]++;
    }
    return counts;
  }, [ownedItems]);

  const ownedByType = React.useMemo(() => {
    const counts: Record<string, number> = {
      Sword: 0,
      Claymore: 0,
      Polearm: 0,
      Bow: 0,
      Catalyst: 0,
    };
    for (const item of ownedItems) {
      const t = String(item.catalog.weaponType);
      if (t in counts) counts[t]++;
    }
    return counts;
  }, [ownedItems]);

  // Filter & sort ONLY owned weapon instances
  const filteredOwnedItems = React.useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return ownedItems
      .filter((item) => {
        if (selectedType !== "All" && String(item.catalog.weaponType) !== selectedType) {
          return false;
        }
        if (selectedRarity !== "All" && String(item.catalog.rarity) !== selectedRarity) {
          return false;
        }
        if (equippedFilter === "Equipped" && !item.instance.equippedTo) return false;
        if (equippedFilter === "Unequipped" && item.instance.equippedTo) return false;
        if (only3D && !has3DModel(item.catalog.id, item.catalog.name)) return false;
        if (q) {
          const matchesName = item.catalog.name.toLowerCase().includes(q);
          const matchesSub = (item.catalog.secondaryStatType ?? "").toLowerCase().includes(q);
          const matchesHolder =
            item.instance.equippedTo &&
            (charNameById.get(item.instance.equippedTo) ?? item.instance.equippedTo)
              .toLowerCase()
              .includes(q);
          if (!matchesName && !matchesSub && !matchesHolder) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "level") {
          if (b.instance.level !== a.instance.level) return b.instance.level - a.instance.level;
        }
        if (sortBy === "atk") {
          const atkA = computeWeaponStatsAtLevel(a.catalog, a.instance.level, a.instance.ascension).baseAtk ?? 0;
          const atkB = computeWeaponStatsAtLevel(b.catalog, b.instance.level, b.instance.ascension).baseAtk ?? 0;
          if (atkB !== atkA) return atkB - atkA;
        }
        if (sortBy === "rarity") {
          if (b.catalog.rarity !== a.catalog.rarity) {
            return b.catalog.rarity - a.catalog.rarity;
          }
        }
        const nameCmp = a.catalog.name.localeCompare(b.catalog.name);
        if (nameCmp !== 0) return nameCmp;
        return b.instance.level - a.instance.level || b.instance.refinement - a.instance.refinement;
      });
  }, [
    ownedItems,
    selectedType,
    selectedRarity,
    equippedFilter,
    only3D,
    has3DModel,
    deferredSearch,
    sortBy,
    charNameById,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredOwnedItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = filteredOwnedItems.slice((safePage - 1) * pageSize, safePage * pageSize);

  const resetToFirstPage = () => setPage(1);

  const activeModalInstance = activeModalTarget
    ? ownedWeapons.find((w) => w.id === activeModalTarget.instanceId) ?? null
    : null;
  const activeModalCatalog = activeModalTarget
    ? catalogById.get(activeModalTarget.catalogId) ??
      (activeModalInstance
        ? {
            id: activeModalInstance.weaponId,
            name: activeModalInstance.name,
            weaponType: "Sword",
            rarity: 4,
          }
        : null)
    : null;

  async function handleAddFromModal(weapon: SharedWeaponSummary) {
    await playerWeaponRepo.addWeapon({
      weaponId: weapon.id,
      name: weapon.name,
      level: 1,
      ascension: 0,
      refinement: 1,
    });
    setShowAddModal(false);
  }

  return (
    <AppShell>
      {/* Header (mirrors CharactersPage — owned collection count + Add Weapon CTA) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border/60">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5 flex-wrap">
            Weapons Arsenal
            <span className="text-base font-normal text-muted-foreground font-serif italic">
              ({ownedWeapons.length} Owned)
            </span>
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Manage your owned weapon instances, upgrade progression, and equip weapons to compatible characters.
          </p>
        </div>
        <Button onClick={() => setShowAddModal(true)} className="gap-1.5 shrink-0">
          <Plus className="w-4 h-4" />
          Add Weapon
        </Button>
      </div>

      {/* Ownership Statistics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Owned Instances"
          value={ownedWeapons.length}
          subValue={`${uniqueOwnedCount} unique`}
          icon={Sword}
          highlight="gold"
        />
        <StatCard
          label="By Rarity"
          value={`${ownedByRarity[5]} · ${ownedByRarity[4]} · ${ownedByRarity[3]}`}
          subValue="5★ / 4★ / 3★"
          icon={Star}
        />
        <StatCard
          label="Catalog Progress"
          value={`${completionPct}%`}
          subValue={`${uniqueOwnedCount}/${catalog.length}`}
          icon={Trophy}
        />
        <StatCard
          label="Equipped"
          value={equippedCount}
          subValue={`${Math.max(0, ownedWeapons.length - equippedCount)} idle`}
          icon={Shield}
        />
      </div>

      {/* Owned Counts by Weapon Type */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground font-medium flex items-center gap-1 mr-1">
          <Sparkles className="w-3.5 h-3.5 text-gold-500" />
          Owned by Type:
        </span>
        {CONCRETE_WEAPON_TYPES.map((type) => (
          <Badge
            key={type}
            variant={selectedType === type ? "gold" : "outline"}
            className="cursor-pointer font-mono text-[11px]"
            onClick={() => {
              setSelectedType(selectedType === type ? "All" : type);
              resetToFirstPage();
            }}
          >
            {type}: {ownedByType[type]}
          </Badge>
        ))}
      </div>

      {/* Filter and Search Bar (applied to owned weapons only) */}
      <div className="flex flex-col gap-3 p-3 sm:p-4 rounded-xl bg-card border border-border/70 shadow-sm min-w-0">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Search */}
          <div className="relative flex-1 w-full md:max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search owned weapons or holder..."
              className="pl-9 text-xs w-full"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                resetToFirstPage();
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Equipment Filter */}
            <div className="flex items-center rounded-lg border border-border/80 p-0.5 bg-muted/30">
              {(["All", "Equipped", "Unequipped"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    setEquippedFilter(status);
                    resetToFirstPage();
                  }}
                  className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors ${
                    equippedFilter === status
                      ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            {/* 3D Model Available Toggle */}
            <button
              type="button"
              aria-pressed={only3D}
              onClick={() => {
                setOnly3D((v) => !v);
                resetToFirstPage();
              }}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] sm:text-xs font-medium rounded-lg border transition-colors ${
                only3D
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40 font-semibold"
                  : "border-border/80 bg-muted/30 text-muted-foreground hover:text-foreground"
              }`}
              title="Show only weapons with a 3D model available"
            >
              <Box className="w-3.5 h-3.5" />
              3D Only
            </button>

            {/* Sort Selector */}
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as "rarity" | "level" | "atk" | "name");
                resetToFirstPage();
              }}
              aria-label="Sort owned weapons"
              className="h-8 rounded-lg border border-border/80 bg-muted/30 dark:bg-[#101B35]/80 dark:text-[#EAEAF0] px-2.5 text-xs font-medium"
            >
              <option value="rarity">Sort: Rarity</option>
              <option value="level">Sort: Level</option>
              <option value="atk">Sort: Base ATK</option>
              <option value="name">Sort: Name</option>
            </select>
          </div>
        </div>

        {/* Weapon Type & Rarity Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center rounded-lg border border-border/80 p-0.5 bg-muted/30">
            {WEAPON_TYPES.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setSelectedType(w);
                  resetToFirstPage();
                }}
                className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors ${
                  selectedType === w
                    ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-lg border border-border/80 p-0.5 bg-muted/30">
            {RARITIES.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => {
                  setSelectedRarity(r.value);
                  resetToFirstPage();
                }}
                className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors ${
                  selectedRarity === r.value
                    ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Owned Weapons Grid */}
      {loadingOwned || (loadingCatalog && ownedWeapons.length > 0) ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 rounded-xl border border-border/60 bg-card/50 animate-pulse"
            />
          ))}
        </div>
      ) : ownedWeapons.length === 0 ? (
        <div className="text-center py-14 px-4 border border-dashed border-border rounded-xl space-y-3">
          <div className="mx-auto w-12 h-12 rounded-full bg-gold-500/10 border border-gold-500/30 flex items-center justify-center text-gold-500">
            <Sword className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              No weapons in your collection yet
            </p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Browse the complete shared weapon catalog ({catalog.length} weapons) to add your owned weapons and track their levels, refinements, and character equipment.
            </p>
          </div>
          <Button onClick={() => setShowAddModal(true)} size="sm" className="gap-1.5">
            <Plus className="w-4 h-4" />
            Add Weapon from Catalog
          </Button>
        </div>
      ) : filteredOwnedItems.length === 0 ? (
        <div className="text-center py-12 border border-dashed border-border rounded-xl">
          <p className="text-sm text-muted-foreground">
            No owned weapons match your search filter.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 text-xs text-gold-500"
            onClick={() => {
              setSelectedType("All");
              setSelectedRarity("All");
              setEquippedFilter("All");
              setSearchQuery("");
              resetToFirstPage();
            }}
          >
            Clear Filters
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
            {pagedItems.map((item) => {
              const stats = computeWeaponStatsAtLevel(
                item.catalog,
                item.instance.level,
                item.instance.ascension
              );
              const holderName = item.instance.equippedTo
                ? charNameById.get(item.instance.equippedTo) ?? item.instance.equippedTo
                : null;

              return (
                <WeaponCard
                  key={item.key}
                  name={item.catalog.name}
                  weaponType={String(item.catalog.weaponType)}
                  rarity={item.catalog.rarity}
                  iconUrl={item.catalog.iconUrl}
                  secondaryStatType={item.catalog.secondaryStatType}
                  secondaryStatValue={stats.secondaryStatValue}
                  baseAtk={stats.baseAtk}
                  isOwned
                  level={item.instance.level}
                  ascension={item.instance.ascension}
                  refinement={item.instance.refinement}
                  equippedCharacterName={holderName}
                  onClick={() =>
                    setActiveModalTarget({
                      catalogId: item.catalog.id,
                      instanceId: item.instance.id,
                      initialEditing: false,
                    })
                  }
                />
              );
            })}
          </div>

          <Pagination
            page={safePage}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={filteredOwnedItems.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </>
      )}

      {/* Add Weapon Modal (Complete Global Shared Catalog) */}
      <AddWeaponModal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        catalog={catalog}
        catalogSource={catalogSource}
        ownedCountsByWeaponId={ownedCountsByWeaponId}
        onAddWeapon={handleAddFromModal}
      />

      {/* Owned Weapon Instance Details Modal */}
      {activeModalCatalog && activeModalInstance && (
        <WeaponDetailsModal
          open={Boolean(activeModalTarget)}
          onClose={() => setActiveModalTarget(null)}
          catalogWeapon={activeModalCatalog}
          ownedInstance={activeModalInstance}
          allOwnedWeapons={ownedWeapons}
          characters={characters}
          initialEditing={activeModalTarget?.initialEditing}
        />
      )}
    </AppShell>
  );
}
