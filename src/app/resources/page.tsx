"use client";

import * as React from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AmountStepper } from "@/components/ui/amount-stepper";
import { Calendar, RefreshCw, Star, Search } from "lucide-react";
import { RESOURCE_CATALOGUE, ResourceCategory, ResourceDefinition } from "@/lib/data/resources";
import { resourceCatalogRepo } from "@/lib/repositories/ResourceCatalogRepository";
import { localPlayerRepo } from "@/lib/repositories/LocalPlayerRepository";
import { usePlayerProfile, usePlayerResources } from "@/lib/hooks/use-local-player";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Pagination } from "@/components/ui/pagination";
import { ResourceIcon } from "@/components/ui/resource-icon";

type ResourceEntry = ResourceDefinition & { quantity: number; target: number };

const CATEGORY_ORDER: Array<"all" | ResourceCategory> = [
  "all",
  "talent_book",
  "boss_material",
  "talent_boss",
  "crown",
  "ascension_gem",
  "local_specialty",
  "common_material",
  "weapon_material",
  "exp",
  "weapon_exp",
  "currency",
];

const CATEGORY_LABELS: Record<string, string> = {
  all: "All",
  currency: "Currency",
  exp: "Character EXP",
  weapon_exp: "Weapon EXP",
  ascension_gem: "Ascension Gems",
  talent_book: "Talent Books",
  boss_material: "Normal Boss",
  talent_boss: "Weekly Boss",
  crown: "Crowns",
  local_specialty: "Local Specialties",
  common_material: "Common & Elite Drops",
  weapon_material: "Weapon Materials",
};

const RESOURCE_BG_CLASSES: Record<string, string> = {
  amber: "bg-amber-500/15 text-amber-400",
  orange: "bg-orange-500/15 text-orange-400",
  yellow: "bg-yellow-500/15 text-yellow-400",
  purple: "bg-purple-500/15 text-purple-400",
  blue: "bg-blue-500/15 text-blue-400",
  sky: "bg-sky-500/15 text-sky-400",
  cyan: "bg-cyan-500/15 text-cyan-400",
  red: "bg-red-500/15 text-red-400",
  green: "bg-green-500/15 text-green-400",
  emerald: "bg-emerald-500/15 text-emerald-400",
  teal: "bg-teal-500/15 text-teal-400",
  gold: "bg-gold-500/15 text-gold-400",
};

const RARITY_STAR_CLASSES: Record<number, string> = {
  5: "text-amber-400",
  4: "text-purple-400",
  3: "text-sky-400",
  2: "text-emerald-400",
  1: "text-muted-foreground",
};

export default function ResourcesPage() {
  const { resources: storedResources, upsertResource } = usePlayerResources();
  const { profile } = usePlayerProfile();

  const [catalog, setCatalog] = React.useState<ResourceDefinition[]>(RESOURCE_CATALOGUE);
  const [catalogSource, setCatalogSource] = React.useState<"firestore" | "cache" | "builtin">("builtin");
  const [loadingCatalog, setLoadingCatalog] = React.useState(true);

  const loadCatalog = React.useCallback(async (forceRefresh = false) => {
    setLoadingCatalog(true);
    try {
      const res = await resourceCatalogRepo.listAll({ forceRefresh });
      setCatalog(res.resources);
      setCatalogSource(res.source);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  React.useEffect(() => {
    loadCatalog(false);
  }, [loadCatalog]);

  const resources: ResourceEntry[] = React.useMemo(() => {
    const byId = new Map(storedResources.map((r) => [r.itemId, r]));
    return catalog.map((r) => {
      const saved = byId.get(r.id);
      let quantity = saved?.quantity ?? 0;
      // Keep Primogems & Fates unified with Dexie player profile balance
      if (r.id === "primogems" && profile) quantity = profile.primogems;
      else if (r.id === "intertwined-fate" && profile) quantity = profile.intertwinedFates;
      else if (r.id === "acquaint-fate" && profile) quantity = profile.acquaintFates;
      return {
        ...r,
        quantity,
        target: saved?.targetQuantity ?? 0,
      };
    });
  }, [catalog, storedResources, profile]);

  const [filter, setFilter] = React.useState("");
  const debouncedFilter = useDebouncedValue(filter, 150);
  const [activeCategory, setActiveCategory] = React.useState<string>("all");
  const [rarityFilter, setRarityFilter] = React.useState<number | "all">("all");
  const [ownedOnly, setOwnedOnly] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(24);

  React.useEffect(() => {
    setPage(1);
  }, [debouncedFilter, activeCategory, rarityFilter, ownedOnly, pageSize]);

  const categoryCounts = React.useMemo(() => {
    const counts: Record<string, number> = { all: resources.length };
    for (const r of resources) {
      counts[r.category] = (counts[r.category] ?? 0) + 1;
    }
    return counts;
  }, [resources]);

  const filtered = React.useMemo(() => {
    const q = debouncedFilter.trim().toLowerCase();
    return resources.filter((r) => {
      if (activeCategory !== "all" && r.category !== activeCategory) return false;
      if (rarityFilter !== "all" && r.rarity !== rarityFilter) return false;
      if (ownedOnly && r.quantity <= 0) return false;
      if (q) {
        const hay = [
          r.name,
          r.subcategory,
          r.domainName,
          r.bossName,
          ...(r.farmingDays ?? []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resources, activeCategory, rarityFilter, ownedOnly, debouncedFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = React.useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  function setQuantity(id: string, val: number) {
    const item = resources.find((r) => r.id === id);
    if (!item || !Number.isFinite(val)) return;
    const nextQty = Math.max(0, Math.floor(val));

    // Synchronize currency balances with local player profile as well
    if (id === "primogems") {
      localPlayerRepo.saveProfile({ primogems: nextQty }).catch(console.error);
    } else if (id === "intertwined-fate") {
      localPlayerRepo.saveProfile({ intertwinedFates: nextQty }).catch(console.error);
    } else if (id === "acquaint-fate") {
      localPlayerRepo.saveProfile({ acquaintFates: nextQty }).catch(console.error);
    }

    upsertResource({
      itemId: item.id,
      name: item.name,
      category: item.category,
      quantity: nextQty,
      targetQuantity: item.target,
    }).catch(console.error);
  }

  const totalMora = resources.find((r) => r.id === "mora")?.quantity ?? 0;
  const totalWits = resources.find((r) => r.id === "heros-wit")?.quantity ?? 0;
  const totalCrowns = resources.find((r) => r.id === "crown-of-insight")?.quantity ?? 0;
  const totalFates = resources.find((r) => r.id === "intertwined-fate")?.quantity ?? 0;

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5 flex-wrap">
            Resource Inventory
            <Badge variant="outline" className="text-xs sm:text-sm font-mono">
              {catalog.length} Materials
            </Badge>
            <Badge variant="secondary" className="text-xs font-mono">
              {catalogSource === "firestore"
                ? "Firestore Live"
                : catalogSource === "cache"
                  ? "Offline Cache"
                  : "Local Catalog"}
            </Badge>
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Centralized Genshin Impact material catalog (Talent Books, World &amp; Weekly Boss drops, Crowns, Gems, Specialties, Weapon Materials). Quantities are saved locally in IndexedDB.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => loadCatalog(true)}
          disabled={loadingCatalog}
          className="gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loadingCatalog ? "animate-spin" : ""}`} />
          Sync Catalog
        </Button>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          { id: "mora", label: "Mora", value: totalMora.toLocaleString(), fallbackIcon: "Coins", colorCls: "bg-amber-500/15 text-amber-400" },
          { id: "heros-wit", label: "Hero's Wit", value: `${totalWits.toLocaleString()} Books`, fallbackIcon: "BookOpen", colorCls: "bg-orange-500/15 text-orange-400" },
          { id: "crown-of-insight", label: "Crowns", value: `${totalCrowns.toLocaleString()} Crowns`, fallbackIcon: "Crown", colorCls: "bg-yellow-500/15 text-yellow-400" },
          { id: "intertwined-fate", label: "Intertwined Fates", value: `${totalFates.toLocaleString()} Fates`, fallbackIcon: "Sparkles", colorCls: "bg-purple-500/15 text-purple-400" },
        ].map((s) => (
          <Card key={s.label} className="p-4 border-border/70 flex items-center gap-3.5">
            <div className={`p-2 rounded-lg shrink-0 ${s.colorCls}`}>
              <ResourceIcon resourceId={s.id} name={s.label} fallbackIcon={s.fallbackIcon} className="w-8 h-8" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase font-semibold">{s.label}</p>
              <p className="text-base sm:text-lg font-bold font-mono">{s.value}</p>
            </div>
          </Card>
        ))}
      </div>

      {/* Search, Rarity & Owned Filter Row */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            placeholder="Search by material, boss, domain, or day…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Rarity Filter */}
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-muted/40 border border-border/60">
            {(["all", 5, 4, 3, 2, 1] as const).map((r) => (
              <button
                key={String(r)}
                type="button"
                onClick={() => setRarityFilter(r)}
                className={`text-xs px-2 py-1 rounded transition-colors ${
                  rarityFilter === r
                    ? "bg-gold-500/20 text-gold-400 font-semibold border border-gold-500/40"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {r === "all" ? "All ★" : `${r}★`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOwnedOnly((v) => !v)}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
              ownedOnly
                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-semibold"
                : "bg-muted/40 text-muted-foreground border-border/60 hover:text-foreground"
            }`}
          >
            Owned Only
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORY_ORDER.filter((cat) => (categoryCounts[cat] ?? 0) > 0).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            className={`text-xs px-2.5 py-1 rounded border transition-colors ${
              activeCategory === cat
                ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 border-gold-500/40 font-semibold"
                : "bg-muted/40 text-muted-foreground border-border/60 hover:border-border hover:text-foreground"
            }`}
          >
            {CATEGORY_LABELS[cat] ?? cat}
            <span className="ml-1.5 opacity-70 font-mono text-[11px]">
              {categoryCounts[cat] ?? 0}
            </span>
          </button>
        ))}
      </div>

      {/* Loading Skeleton */}
      {loadingCatalog && catalog.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 9 }).map((_, idx) => (
            <Card key={idx} className="p-4 border-border/70 space-y-3 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-muted/60" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/3 bg-muted/60 rounded" />
                  <div className="h-3 w-1/3 bg-muted/40 rounded" />
                </div>
              </div>
              <div className="h-8 w-full bg-muted/40 rounded" />
            </Card>
          ))}
        </div>
      ) : (
        <>
          {/* Resource Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visible.map((r) => {
              const hasTarget = r.target > 0;
              const pct = hasTarget ? Math.min(100, Math.round((r.quantity / r.target) * 100)) : null;
              const isMet = hasTarget && r.quantity >= r.target;

              return (
                <Card key={r.id} className="p-4 border-border/70 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`p-1.5 rounded-lg shrink-0 ${
                            RESOURCE_BG_CLASSES[r.color] ?? "bg-muted/30 text-muted-foreground"
                          }`}
                        >
                          <ResourceIcon
                            resourceId={r.id}
                            name={r.name}
                            iconUrl={r.iconUrl}
                            fallbackIcon={r.icon}
                            className="w-10 h-10"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-base font-semibold text-foreground leading-snug truncate" title={r.name}>
                            {r.name}
                          </p>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="text-xs sm:text-sm text-muted-foreground">
                              {r.subcategory || CATEGORY_LABELS[r.category] || r.category}
                            </span>
                            <span
                              className={`inline-flex items-center text-xs font-mono ${
                                RARITY_STAR_CLASSES[r.rarity] ?? "text-muted-foreground"
                              }`}
                              title={`${r.rarity}-Star`}
                            >
                              <Star className="w-3 h-3 fill-current mr-0.5" />
                              {r.rarity}
                            </span>
                          </div>
                        </div>
                      </div>
                      {hasTarget && (
                        <Badge variant={isMet ? "default" : "secondary"} className="text-xs shrink-0">
                          {isMet ? "✓ Met" : `${pct}%`}
                        </Badge>
                      )}
                    </div>

                    {/* Domain / Boss / Farming Days */}
                    {(r.bossName || r.domainName || (r.farmingDays && r.farmingDays.length > 0)) && (
                      <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 bg-muted/25 rounded px-2 py-1 border border-border/40">
                        {r.bossName && <span className="truncate">Boss: {r.bossName}</span>}
                        {r.domainName && <span className="truncate">{r.domainName}</span>}
                        {r.farmingDays && r.farmingDays.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-gold-400/90 font-medium">
                            <Calendar className="w-3 h-3" />
                            {r.farmingDays.map((d) => d.slice(0, 3)).join("/")}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Progress bar */}
                  {hasTarget && (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-muted/60 overflow-hidden">
                        <div
                          className={`h-1.5 rounded-full transition-all ${isMet ? "bg-green-500" : "bg-gold-500"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground text-right">
                        Target: {r.target.toLocaleString()}
                      </p>
                    </div>
                  )}

                  {/* Quantity adjuster */}
                  <AmountStepper
                    id={`resource-qty-${r.id}`}
                    ariaLabel={`${r.name} quantity`}
                    value={r.quantity}
                    min={0}
                    step={r.id === "mora" ? 10000 : r.id === "primogems" ? 160 : 1}
                    fullWidth
                    heightClass="h-8"
                    onChange={(n) => setQuantity(r.id, n)}
                  />
                </Card>
              );
            })}
          </div>

          <Pagination
            page={safePage}
            totalPages={totalPages}
            pageSize={pageSize}
            pageSizes={[12, 24, 36, 48]}
            totalItems={filtered.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />

          {filtered.length === 0 && (
            <div className="text-center py-16 space-y-2">
              <p className="text-muted-foreground text-sm">
                No resources match your current filters.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setFilter("");
                  setActiveCategory("all");
                  setRarityFilter("all");
                  setOwnedOnly(false);
                }}
              >
                Reset Filters
              </Button>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
