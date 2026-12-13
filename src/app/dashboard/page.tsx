import * as React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ElementIcon } from "@/components/ui/element-icon";
import { PrimogemIcon, IntertwinedFateIcon } from "@/components/ui/primogem-icon";
import { ChatEmojiImg } from "@/components/theme/chat-emoji-context";
import { getDemoData } from "@/lib/data/demo-provider";
import { CANONICAL_CHARACTERS } from "@/lib/data/canonical-characters";
import { GENSHIN_DB_CHARACTERS } from "@/lib/data/genshin-db-catalog";
import { characterCatalogRepo } from "@/lib/repositories/CharacterCatalogRepository";
import {
  usePlayerProfile,
  useBannerTracking,
  usePlayerCharacters,
  usePlayerWeapons,
  usePlayerResources,
  useWishPlannerMeta,
  useCharacterTargets,
  useWishAllocations,
  useMultiTargetPlannerSettings,
} from "@/lib/hooks/use-local-player";
import { computeMultiTargetWishPlan, TargetOwnershipInfo } from "@/lib/services/multi-target-wish-engine";
import { ResourceIcon } from "@/components/ui/resource-icon";
import { resolveTargetCharacter } from "@/lib/utils/target-character";
import { CalculationService } from "@/lib/services/calculation-service";
import { CalculationDetailsTrigger } from "@/components/ui/calculation-details";
import {
  totalAvailableWishes,
  primogemsToWishes,
  wishesToTarget,
  pityPercentage,
  calculateRosterStats,
} from "@/lib/calculations";
import {
  Sparkles,
  Star,
  Users,
  Target,
  ArrowRight,
  TrendingUp,
  Flame,
} from "lucide-react";

export default function DashboardPage() {
  const demo = React.useMemo(() => getDemoData(), []);
  const { profile: localProfile } = usePlayerProfile();
  const { banners } = useBannerTracking();
  const { characters: localCharacters } = usePlayerCharacters();
  const { weapons: localWeapons } = usePlayerWeapons();
  const { resources: localResources } = usePlayerResources();
  const { meta: wishPlannerMeta } = useWishPlannerMeta();
  const { targets: multiTargets } = useCharacterTargets();
  const { allocationsByTargetId } = useWishAllocations();
  const { settings: multiSettings } = useMultiTargetPlannerSettings();

  const localMora = React.useMemo(
    () => localResources.find((r) => r.itemId === "mora")?.quantity ?? 0,
    [localResources]
  );
  const localHerosWit = React.useMemo(
    () => localResources.find((r) => r.itemId === "heros-wit")?.quantity ?? 0,
    [localResources]
  );
  const localCrowns = React.useMemo(
    () => localResources.find((r) => r.itemId === "crown-of-insight")?.quantity ?? 0,
    [localResources]
  );
  const [targetPortraitError, setTargetPortraitError] = React.useState(false);

  const { data: charCatalogData } = useQuery({
    queryKey: ["character-catalog"],
    queryFn: () => characterCatalogRepo.getCharacters(),
    staleTime: 5 * 60_000,
  });

  const catalogById = React.useMemo(() => {
    const map = new Map<string, (typeof CANONICAL_CHARACTERS)[number]>();
    for (const c of GENSHIN_DB_CHARACTERS) map.set(c.id.toLowerCase(), c);
    for (const c of CANONICAL_CHARACTERS) map.set(c.id.toLowerCase(), c);
    for (const c of charCatalogData?.characters ?? []) map.set(c.id.toLowerCase(), c);
    return map;
  }, [charCatalogData]);

  const profile = localProfile ?? demo.profile;

  const characters = React.useMemo(() => {
    if (localCharacters.length > 0) {
      return localCharacters.map((c) => {
        const def = catalogById.get(c.characterId.toLowerCase());
        return {
          characterId: c.characterId,
          name: def?.name ?? c.characterId,
          title: def?.title ?? "",
          element: def?.element ?? "None",
          weaponType: def?.weaponType ?? "Sword",
          rarity: def?.rarity ?? 5,
          level: c.level,
          ascension: c.ascension,
          constellation: c.constellation,
          friendshipLevel: c.friendshipLevel,
          updatedAt: c.updatedAt,
        };
      });
    }
    return demo.characters;
  }, [localCharacters, catalogById, demo.characters]);

  const characterEventPity = banners.find((b) => b.bannerType === "CHARACTER_EVENT");
  const ownershipMapForTargets = React.useMemo(() => {
    const map = new Map<string, TargetOwnershipInfo>();
    for (const c of localCharacters) {
      map.set(c.characterId, { owned: true, currentConstellation: c.constellation });
    }
    return map;
  }, [localCharacters]);

  const multiTargetPlan = React.useMemo(
    () =>
      computeMultiTargetWishPlan({
        targets: multiTargets,
        ownershipByCharId: ownershipMapForTargets,
        sharedPity: characterEventPity?.currentPity ?? 0,
        sharedGuaranteed: characterEventPity?.isGuaranteed ?? false,
        primogems: profile.primogems,
        intertwinedFates: profile.intertwinedFates,
        allocationMode: multiSettings.allocationMode,
        manualAllocationsByTargetId: allocationsByTargetId,
        projectedSavingsEnabled: multiSettings.projectedSavingsEnabled,
        projectedWishes: multiSettings.projectedWishes,
      }),
    [
      multiTargets,
      ownershipMapForTargets,
      characterEventPity?.currentPity,
      characterEventPity?.isGuaranteed,
      profile.primogems,
      profile.intertwinedFates,
      multiSettings.allocationMode,
      multiSettings.projectedSavingsEnabled,
      multiSettings.projectedWishes,
      allocationsByTargetId,
    ]
  );

  const activeQueueRows = React.useMemo(
    () => multiTargetPlan.rows.filter((r) => r.isActive),
    [multiTargetPlan.rows]
  );
  const topTargetRow = activeQueueRows[0] ?? multiTargetPlan.rows[0];
  const savedTargetId =
    topTargetRow?.target.characterId ||
    wishPlannerMeta?.targetCharacterId ||
    characterEventPity?.targetCharacterId ||
    "";
  const targetCharacter = React.useMemo(
    () => resolveTargetCharacter(savedTargetId),
    [savedTargetId]
  );
  const targetConstellation =
    topTargetRow?.target.targetConstellation ?? wishPlannerMeta?.desiredConstellation ?? 0;

  React.useEffect(() => {
    setTargetPortraitError(false);
  }, [targetCharacter?.characterId]);

  // Centralized calculations with authoritative sources and evidence
  const wishCalc = React.useMemo(
    () => CalculationService.calculateWishPower(profile.primogems, profile.intertwinedFates),
    [profile.primogems, profile.intertwinedFates]
  );
  const rosterCalc = React.useMemo(
    () => CalculationService.calculateRosterSummary(characters),
    [characters]
  );
  const currentPity = characterEventPity?.currentPity ?? 0;
  const isGuaranteed = characterEventPity?.isGuaranteed ?? false;
  const pityCalc = React.useMemo(
    () => CalculationService.calculatePityGuarantees(currentPity, isGuaranteed, "CHARACTER_EVENT"),
    [currentPity, isGuaranteed]
  );

  const totalWishes = wishCalc.value.totalWishes;
  const wishesFromPrimos = wishCalc.value.wishesFromPrimos;
  const rosterStats = rosterCalc.value;
  const pityPct = pityPercentage(currentPity, 90);
  const targetWishes = wishesToTarget(currentPity, isGuaranteed, 90);
  const ownedTargetChar = targetCharacter
    ? localCharacters.find((c) => c.characterId === targetCharacter.characterId)
    : undefined;
  const targetCopiesNeeded = targetCharacter
    ? ownedTargetChar
      ? Math.max(0, targetConstellation - ownedTargetChar.constellation)
      : targetConstellation + 1
    : 1;
  const guaranteedBudgetForConstellation =
    targetCopiesNeeded === 0
      ? 0
      : targetWishes.wishesToGuaranteedTarget + (targetCopiesNeeded - 1) * 180;

  const level90Count = React.useMemo(
    () => characters.filter((c) => c.level === 90).length,
    [characters]
  );
  const level80Count = React.useMemo(
    () => characters.filter((c) => c.level === 80).length,
    [characters]
  );
  const maxFriendshipCount = React.useMemo(
    () => characters.filter((c) => c.friendshipLevel === 10).length,
    [characters]
  );

  const recentCharacters = React.useMemo(() => {
    if (localCharacters.length > 0 && characters.length > 0) {
      return [...characters]
        .sort((a, b) => b.level - a.level || b.rarity - a.rarity)
        .slice(0, 6)
        .map((c) => ({
          id: c.characterId,
          name: c.name,
          title: c.title,
          element: c.element,
          weaponType: c.weaponType,
          rarity: c.rarity,
          level: c.level,
        }));
    }
    return [
      { id: "raiden-shogun", name: "Raiden Shogun", title: "Plane of Euthymia", element: "Electro", weaponType: "Polearm", rarity: 5, level: 90 },
      { id: "furina", name: "Furina", title: "Endless Solo of Solitude", element: "Hydro", weaponType: "Sword", rarity: 5, level: 90 },
      { id: "nahida", name: "Nahida", title: "Physic of Purity", element: "Dendro", weaponType: "Catalyst", rarity: 5, level: 90 },
      { id: "kaedehara-kazuha", name: "Kaedehara Kazuha", title: "Scarlet Leaves Pursue Wild Waves", element: "Anemo", weaponType: "Sword", rarity: 5, level: 80 },
      { id: "zhongli", name: "Zhongli", title: "Vago Mundo", element: "Geo", weaponType: "Polearm", rarity: 5, level: 80 },
      { id: "neuvillette", name: "Neuvillette", title: "Ordainer of Inexorable Judgment", element: "Hydro", weaponType: "Catalyst", rarity: 5, level: 90 },
    ];
  }, [localCharacters.length, characters]);

  return (
    <AppShell>
      {/* Prominent Overview Banner synced with Settings Profile */}
      <section
        aria-label="Traveler Profile Overview Banner"
        className="genshin-card filigree-corners p-5 sm:p-6 text-foreground"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4 sm:gap-5 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-[#D7B66D]/45 bg-[#101B35]/90 flex items-center justify-center shrink-0 shadow-inner">
              <span className="text-2xl sm:text-3xl font-bold font-serif text-[#F2D38A] select-none">
                {(profile.travelerName || "T").slice(0, 1).toUpperCase()}
              </span>
            </div>

            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight truncate">
                  {profile.travelerName || "Traveler"}
                </h1>
                <Badge variant="gold" className="text-xs font-mono px-2.5 py-0.5">
                  AR {profile.adventureRank}
                </Badge>
                <Badge variant="outline" className="text-xs font-mono px-2.5 py-0.5 border-[#D7B66D]/40 text-[#EAEAF0]">
                  WL {profile.worldLevel}
                </Badge>
              </div>

              {profile.signature && (
                <p className="text-sm sm:text-base text-muted-foreground font-serif italic line-clamp-2">
                  &ldquo;{profile.signature}&rdquo;
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <PrimogemIcon className="w-4 h-4 shrink-0" />
                  <strong className="text-[#F2D38A] font-mono">
                    {profile.primogems.toLocaleString()}
                  </strong>{" "}
                  Primogems
                </span>
                <span className="inline-flex items-center gap-1">
                  <IntertwinedFateIcon className="w-4 h-4 shrink-0" />
                  <strong className="text-foreground font-mono">
                    {profile.intertwinedFates}
                  </strong>{" "}
                  Intertwined Fates
                </span>
                {localWeapons.length > 0 && (
                  <span>
                    <strong className="text-foreground font-mono">
                      {localWeapons.length}
                    </strong>{" "}
                    Weapons
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link to="/settings">
              <Button
                variant="outline"
                className="border-[#D7B66D]/40 bg-[#1C3154]/80 hover:bg-[#243F6B] text-[#EAEAF0] font-medium text-xs h-9 px-3.5"
              >
                Edit Profile
              </Button>
            </Link>
            <Link to="/pull-planner">
              <Button className="bg-gradient-to-r from-amber-400 via-gold-500 to-yellow-500 text-stone-950 font-bold hover:brightness-110 shadow-[0_0_15px_rgba(245,158,11,0.35)] text-xs h-9 px-3.5 gap-1.5">
                <Sparkles className="w-3.5 h-3.5 fill-current" />
                Pull Planner
              </Button>
            </Link>
            <Link to="/characters">
              <Button variant="outline" className="border-white/20 bg-white/5 hover:bg-white/10 text-foreground font-medium text-xs h-9 px-3.5 gap-1.5 backdrop-blur-md">
                <Users className="w-3.5 h-3.5" />
                View Roster
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Row 1: 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Card 1: Available Wishes */}
        <div className="genshin-card filigree-corners p-4 sm:p-5 flex items-start justify-between min-w-0">
          <div className="space-y-1.5 min-w-0 flex-1 mr-2">
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-bold tracking-wider uppercase text-muted-foreground truncate">Available Wishes</p>
              <CalculationDetailsTrigger meta={wishCalc.meta} explanation={wishCalc.explanation} triggerLabel="Method" />
            </div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl sm:text-3xl font-black font-mono text-foreground leading-none">{totalWishes}</span>
              <span className="text-xs sm:text-sm text-muted-foreground font-medium">({wishesFromPrimos} Primos + {profile.intertwinedFates} Fates)</span>
            </div>
            <p className="text-xs sm:text-sm text-emerald-400 font-medium pt-0.5">Ready to pull</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-400/35 flex items-center justify-center shadow-sm shrink-0">
            <IntertwinedFateIcon className="w-6 h-6" />
          </div>
        </div>

        {/* Card 2: Primogem Balance */}
        <div className="genshin-card filigree-corners p-4 sm:p-5 flex items-start justify-between min-w-0">
          <div className="space-y-1.5 min-w-0 flex-1 mr-2">
            <p className="text-xs font-bold tracking-wider uppercase text-muted-foreground truncate">Primogem Balance</p>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl sm:text-3xl font-black font-mono text-foreground leading-none">{profile.primogems.toLocaleString()}</span>
              <span className="text-xs sm:text-sm text-muted-foreground font-medium">(+{wishesFromPrimos} Wishes)</span>
            </div>
            <p className="text-xs sm:text-sm text-amber-400 font-medium pt-0.5">+60 Daily Commissions</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shadow-sm shrink-0">
            <PrimogemIcon className="w-6 h-6" />
          </div>
        </div>

        {/* Card 3: Character Pity */}
        <div className="genshin-card filigree-corners p-4 sm:p-5 flex items-start justify-between min-w-0">
          <div className="space-y-1.5 min-w-0 flex-1 mr-2">
            <p className="text-xs font-bold tracking-wider uppercase text-muted-foreground truncate">Character Pity</p>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl sm:text-3xl font-black font-mono text-amber-300 leading-none">{currentPity}/90</span>
              <span className="text-xs sm:text-sm text-muted-foreground font-medium">({isGuaranteed ? "Guaranteed" : "50/50 Active"})</span>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground pt-0.5">{Math.max(0, 74 - currentPity)} pulls to soft</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-sm shrink-0">
            <Target className="w-5 h-5" />
          </div>
        </div>

        {/* Card 4: Owned Characters */}
        <div className="genshin-card filigree-corners p-4 sm:p-5 flex items-start justify-between min-w-0">
          <div className="space-y-1.5 min-w-0 flex-1 mr-2">
            <p className="text-xs font-bold tracking-wider uppercase text-muted-foreground truncate">Owned Characters</p>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl sm:text-3xl font-black font-mono text-foreground leading-none">{rosterStats.totalOwned}</span>
              <span className="text-xs sm:text-sm text-muted-foreground font-medium">({rosterStats.fiveStars} 5★ • {rosterStats.fourStars} 4★)</span>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground pt-0.5">{rosterStats.maxLevelCount} at Max Lv. 90</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-sm shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Resource Balances Strip (synced with Dexie Inventory) */}
      <div className="genshin-card px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2 font-mono text-foreground">
            <ResourceIcon resourceId="mora" name="Mora" className="w-6 h-6" />
            <span className="text-muted-foreground">Mora:</span>
            <strong className="font-semibold text-base">{localMora.toLocaleString()}</strong>
          </span>
          <span className="inline-flex items-center gap-2 font-mono text-foreground">
            <ResourceIcon resourceId="heros-wit" name="Hero's Wit" className="w-6 h-6" />
            <span className="text-muted-foreground">Hero&apos;s Wit:</span>
            <strong className="font-semibold text-base">{localHerosWit.toLocaleString()}</strong>
          </span>
          <span className="inline-flex items-center gap-2 font-mono text-foreground">
            <ResourceIcon resourceId="crown-of-insight" name="Crown of Insight" className="w-6 h-6" />
            <span className="text-muted-foreground">Crowns:</span>
            <strong className="font-semibold text-base text-gold-400">{localCrowns.toLocaleString()}</strong>
          </span>
        </div>
        <Link
          to="/resources"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-gold-300 hover:text-gold-200 transition-colors"
        >
          Manage Resources <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Row 2: Target Character + Roster Progression */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5">
        {/* Left: Active Target Character */}
        <div className="lg:col-span-7 xl:col-span-8 genshin-card filigree-corners p-4 sm:p-5 space-y-4 relative overflow-hidden min-w-0">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              {targetCharacter ? (
                <ElementIcon element={targetCharacter.element} size="sm" showBg className="shrink-0" />
              ) : (
                <div className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <Target className="w-3.5 h-3.5" />
                </div>
              )}
              <div>
                <h3 className="font-bold text-sm text-foreground">Active Target Character</h3>
                <p className="text-[11px] text-muted-foreground hidden sm:block">Target priority for wishing and pull allocation analysis</p>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/35">
              Next Focus
            </span>
          </div>

          {/* Character Banner (Live from Pull Planner) */}
          {targetCharacter ? (
            <div className="p-3.5 sm:p-4 rounded-xl bg-[#111a2f]/90 border border-amber-500/25 relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 min-w-0">
              <div className="flex items-center gap-3 sm:gap-4 relative z-10 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-gradient-to-br from-amber-500/25 via-red-500/20 to-purple-500/20 border border-amber-400/40 overflow-hidden flex items-center justify-center text-amber-300 font-black text-xs sm:text-sm shadow-inner shrink-0">
                  {targetCharacter.portraitUrl && !targetPortraitError ? (
                    <img
                      src={targetCharacter.portraitUrl}
                      alt={targetCharacter.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => setTargetPortraitError(true)}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <span>{targetCharacter.rarity}★</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <h4 className="text-sm sm:text-base font-bold text-foreground truncate">
                      {targetCharacter.name}
                    </h4>
                    <Badge
                      variant={targetCharacter.element.toLowerCase() as any}
                      className="text-[10px] px-2 py-0 flex items-center gap-1"
                    >
                      <ElementIcon element={targetCharacter.element} size="xs" />
                      <span>{targetCharacter.element}</span>
                    </Badge>
                    <Badge variant={targetCharacter.rarity >= 5 ? "rarity-5" : "rarity-4"} className="text-[10px] px-1.5 py-0">
                      {targetCharacter.rarity}★
                    </Badge>
                    <Badge variant="gold" className="text-[10px] px-1.5 py-0 font-mono">
                      Target C{targetConstellation}
                    </Badge>
                    <span className="text-xs text-muted-foreground font-mono">
                      {targetCharacter.weaponType}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground italic mt-0.5 truncate">
                    {targetCharacter.title ? `${targetCharacter.title} — ` : ""}
                    {targetCharacter.region}
                    {targetCharacter.estimatedVersion
                      ? ` · v${targetCharacter.estimatedVersion} Phase ${targetCharacter.estimatedPhase}`
                      : ""}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1 font-mono">
                    {profile.primogems.toLocaleString()} Primos · {profile.intertwinedFates} Intertwined Fates · {totalWishes} Wishes Ready
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right relative z-10 shrink-0 space-y-0.5">
                <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">
                  {topTargetRow ? topTargetRow.target.priority.replace("_", " ") : "Status"}
                </p>
                <p className="text-sm font-bold text-amber-400">
                  {isGuaranteed ? "Guaranteed Rate-Up" : "On 50/50"}
                </p>
                <p className="text-xs text-muted-foreground font-mono">
                  {topTargetRow
                    ? `Allocated: ${topTargetRow.allocatedWishes} / ${topTargetRow.worstCaseWishes} wishes (${topTargetRow.goalProbabilityPct}% est.)`
                    : totalWishes >= guaranteedBudgetForConstellation
                      ? "Guarantee Covered"
                      : `${Math.max(0, guaranteedBudgetForConstellation - totalWishes)} wishes short`}
                </p>
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-xl bg-[#111a2f]/80 border border-dashed border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-foreground">No Target Character Selected</h4>
                <p className="text-xs text-muted-foreground">
                  Choose a target character and constellation in the Pull Planner to track your wishing progress here.
                </p>
              </div>
              <Link to="/pull-planner" className="shrink-0">
                <Button size="sm" variant="outline-gold" className="text-xs gap-1.5">
                  <Target className="w-3.5 h-3.5" />
                  Open Pull Planner
                </Button>
              </Link>
            </div>
          )}

          {/* Additional Queued Targets from Multi-Target Pull Planner */}
          {activeQueueRows.length > 1 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-semibold uppercase tracking-wider">
                  Upcoming Target Queue ({activeQueueRows.length - 1} more)
                </span>
                <Link to="/pull-planner" className="text-gold-300 hover:text-gold-200 font-medium">
                  Manage Queue →
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeQueueRows.slice(1, 5).map((row) => {
                  const def = catalogById.get(row.target.characterId.toLowerCase());
                  const name = def?.name ?? row.target.characterId;
                  return (
                    <div
                      key={row.target.id}
                      className="px-3 py-2 rounded-lg bg-[#111a2f]/80 border border-border/60 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {def?.element && (def.element as string) !== "None" && (
                          <ElementIcon element={def.element} size="xs" />
                        )}
                        <span className="font-semibold text-foreground truncate">{name}</span>
                        <Badge variant="outline" className="text-[11px] font-mono px-1.5 py-0">
                          C{row.target.targetConstellation}
                        </Badge>
                      </div>
                      <span className="font-mono text-gold-300 shrink-0">
                        {row.allocatedWishes}/{row.worstCaseWishes}w
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pity Progress Gauge */}
          <div className="space-y-2 pt-1 min-w-0">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="text-muted-foreground font-medium truncate">Pity Progress to Next 5-Star:</span>
              <span className="font-mono text-amber-300 font-bold shrink-0">{currentPity} / 90 Pulls ({pityPct}%)</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#0a1222] overflow-hidden border border-amber-500/20 p-0.5">
              <div className="h-full rounded-full pity-glow-bar transition-all duration-500" style={{ width: `${pityPct}%` }} />
            </div>
            <div className="flex items-center justify-between text-[10px] text-muted-foreground/75 font-mono">
              <span>0 Pulls</span>
              <span className="text-amber-400 font-bold">Soft Pity (74+)</span>
              <span>Hard Pity (90)</span>
            </div>
          </div>

          {/* Budget Boxes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-1 text-xs">
            <div className="p-3 rounded-lg bg-[#0c1424]/80 border border-border/70 space-y-0.5 min-w-0">
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase font-semibold text-muted-foreground">Wishes to 5-Star:</p>
                <CalculationDetailsTrigger meta={pityCalc.meta} triggerLabel="Pity Rules" />
              </div>
              <p className="font-bold text-sm text-foreground font-mono">
                {targetWishes.wishesToNext5Star} Pulls{" "}
                <span className="text-xs text-muted-foreground font-normal">({targetWishes.wishesToNext5Star * 160} Primos)</span>
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#0c1424]/80 border border-border/70 space-y-0.5 min-w-0">
              <div className="flex items-center justify-between">
                <p className="text-[10px] uppercase font-semibold text-muted-foreground">
                  Guaranteed Target Budget{targetCharacter ? ` (C${targetConstellation})` : ""}:
                </p>
                <CalculationDetailsTrigger meta={pityCalc.meta} explanation={pityCalc.explanation} triggerLabel="Method" />
              </div>
              <p className="font-bold text-sm text-foreground font-mono">
                {guaranteedBudgetForConstellation} Pulls{" "}
                <span className="text-xs text-muted-foreground font-normal">
                  ({targetCopiesNeeded} {targetCopiesNeeded === 1 ? "copy" : "copies"} · Worst Case)
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Right: Roster Progression */}
        <div className="lg:col-span-5 xl:col-span-4 genshin-card filigree-corners p-4 sm:p-5 space-y-4 flex flex-col justify-between min-w-0">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center">
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-foreground">Roster Progression</h3>
                <p className="text-[11px] text-muted-foreground">Investment breakdown across owned characters</p>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              {/* Level 90 */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground">Level 90 (Max Ascension)</span>
                  <span className="font-mono text-amber-300 font-bold">{level90Count} Characters</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#0a1222] overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-amber-500 to-yellow-400 rounded-full" style={{ width: `${characters.length ? (level90Count / characters.length) * 100 : 0}%` }} />
                </div>
              </div>

              {/* Level 80 */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground">Level 80 (Ascension 5+)</span>
                  <span className="font-mono text-foreground font-bold">{level80Count} Characters</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#0a1222] overflow-hidden">
                  <div className="h-full bg-amber-400/70 rounded-full" style={{ width: `${characters.length ? (level80Count / characters.length) * 100 : 0}%` }} />
                </div>
              </div>

              {/* Average Level */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground">Average Roster Level</span>
                  <span className="font-mono text-foreground font-bold">Lv. {rosterStats.avgLevel}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#0a1222] overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-purple-500 via-indigo-400 to-teal-400 rounded-full" style={{ width: `${(rosterStats.avgLevel / 90) * 100}%` }} />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-border/60 space-y-1.5 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Rarity Composition:</span>
                <span className="font-semibold text-foreground">{rosterStats.fiveStars} × 5★ · {rosterStats.fourStars} × 4★</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Max Friendship (Lv. 10):</span>
                <span className="font-semibold text-foreground">{maxFriendshipCount} / {characters.length}</span>
              </div>
            </div>
          </div>

          <Link to="/progression" className="block pt-2">
            <Button variant="outline" size="sm" className="w-full text-xs border-amber-500/30 hover:bg-amber-500/10 text-amber-300 font-semibold h-8">
              Open Progression Planner
            </Button>
          </Link>
        </div>
      </div>

      {/* Row 3: Recently Updated Characters */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-foreground tracking-tight">Recently Updated Characters</h3>
            <p className="text-xs text-muted-foreground">Characters actively maintained and tracked in this traveler profile.</p>
          </div>
          <div className="flex items-center gap-2">
            <ChatEmojiImg slot="dashboard_recent" size={28} animate={false} className="opacity-80" />
            <Link to="/characters">
              <Button variant="ghost" size="sm" className="text-xs text-amber-400 hover:text-amber-300 gap-1 h-7 px-2">
                View All ({characters.length})
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </div>
        </div>

        {/* 6 Character Cards with elemental icons */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {recentCharacters.map((char) => (
            <div
              key={char.id}
              className="genshin-card filigree-corners p-3 space-y-2 hover:border-amber-400/50 transition-all flex flex-col justify-between"
            >
              {/* Top: Name + Elemental Icon */}
              <div className="space-y-0.5">
                <div className="flex items-start justify-between gap-1">
                  <h4 className="font-bold text-xs text-foreground truncate leading-tight">{char.name}</h4>
                  <ElementIcon element={char.element} size="xs" showBg className="shrink-0" />
                </div>
                <p className="text-[10px] text-muted-foreground truncate">{char.title}</p>
              </div>

              {/* Middle: Stars + Weapon */}
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className={char.rarity >= 5 ? "text-amber-400" : "text-purple-400"}>
                  {"★".repeat(Math.min(5, Math.max(1, char.rarity)))}
                </span>
                <span className="text-[10px] text-muted-foreground">{char.weaponType}</span>
              </div>

              {/* Bottom: Level + Element label */}
              <div className="pt-2 border-t border-border/50 flex items-center justify-between">
                <span className="text-[10px] font-mono text-muted-foreground">Lv. {char.level}/90</span>
                <ElementIcon element={char.element} size="xs" showLabel className="text-[9px]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
