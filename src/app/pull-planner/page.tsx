"use client";

import * as React from "react";
import { Link } from "react-router-dom";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AmountStepper } from "@/components/ui/amount-stepper";
import { Pagination } from "@/components/ui/pagination";
import { Badge } from "@/components/ui/badge";
import { ElementIcon } from "@/components/ui/element-icon";
import { PrimogemIcon, IntertwinedFateIcon } from "@/components/ui/primogem-icon";
import {
  totalAvailableWishes,
  primogemsToWishes,
  wishesToTarget,
  pityPercentage,
  PRIMOGEMS_PER_WISH,
} from "@/lib/calculations";
import {
  calculateSavingsProjection,
  summarizeWishHistory,
  WishLogItem,
} from "@/lib/radar/pull-history-data";
import { estimateDaysUntilVersionPhase } from "@/lib/data/banner-radar-data";
import { useHybridBannerRadar } from "@/lib/repositories/BannerRadarRepository";
import { CalculationService } from "@/lib/services/calculation-service";
import { CalculationDetailsTrigger } from "@/components/ui/calculation-details";
import {
  usePlayerProfile,
  useBannerTracking,
  useWishPlannerMeta,
  usePlayerCharacters,
  useWishHistory,
  useCharacterTargets,
  useWishAllocations,
  useMultiTargetPlannerSettings,
} from "@/lib/hooks/use-local-player";
import { MultiTargetPlannerSection } from "@/components/pull-planner/multi-target-planner-section";
import { wishPlannerRepo } from "@/lib/repositories/WishPlannerRepository";
import { localDb, LocalWishHistoryRecord, WishResultType } from "@/lib/db/indexed-db";
import {
  SERVER_REGIONS,
  ServerRegion,
  getSavingsResetSchedule,
  isCollectedInCurrentCycle,
} from "@/lib/utils/reset-schedule";
import {
  WishItemCombobox,
  WishCatalogOption,
} from "@/components/pull-planner/wish-item-combobox";
import {
  parseImportedWishFile,
  downloadWishLogBackup,
  downloadWishCsvTemplate,
  isStandardFiveStarCharacter,
  isStandardFiveStarWeapon,
} from "@/lib/utils/wish-import-export";
import {
  Sparkles,
  Star,
  Calculator,
  Target,
  Info,
  Calendar,
  Clock,
  History,
  TrendingUp,
  Coins,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  Radar,
  Plus,
  Trash2,
  Swords,
  Upload,
  Download,
  RotateCcw,
  BookOpen,
  FileSpreadsheet,
  HardDrive,
  Terminal,
  Copy,
  Check,
  ClipboardPaste,
  Search,
} from "lucide-react";

const SAVINGS_ASSUMPTIONS_SETTING_KEY = "savings_assumptions";

interface PersistedSavingsAssumptions {
  serverRegion: ServerRegion;
  welkinActive: boolean;
  battlePassActive: boolean;
  battlePassCollectedAt: string | null;
  estimatedEvents: number;
  eventsCollectedAt: string | null;
  estimatedAbyss: number;
  abyssCollectedAt: string | null;
  stardustFates: number;
  stardustCollectedAt: string | null;
}

// Days until launch derived from the shared Banner Radar version timeline (v7.2+);
// users can still override the result in Savings Assumptions.
const DAYS_PER_PATCH = 42;

function estimateDaysUntilBanner(version: string, phase: number | string): number {
  return Math.max(1, estimateDaysUntilVersionPhase(version, phase));
}

function getWishResultBadge(item: LocalWishHistoryRecord): { label: string; className: string } | null {
  if (item.rarity !== 5 || item.bannerType === "STANDARD") return null;
  switch (item.resultType) {
    case "capturing_radiance":
      return {
        label: "Capturing Radiance",
        className:
          "bg-gradient-to-r from-violet-500/25 via-fuchsia-500/20 to-amber-500/25 text-violet-200 border border-violet-400/40",
      };
    case "won":
      return { label: "Won 50/50", className: "bg-emerald-500/20 text-emerald-400" };
    case "lost":
      return { label: "Lost 50/50", className: "bg-rose-500/20 text-rose-400" };
    case "guaranteed":
      return { label: "Guaranteed", className: "bg-gold-500/20 text-gold-400" };
    case "won_75_25":
      return { label: "Won 75/25", className: "bg-emerald-500/20 text-emerald-400" };
    case "other_featured":
      return { label: "Other Featured", className: "bg-amber-500/20 text-amber-300" };
    case "lost_75_25":
      return { label: "Lost 75/25", className: "bg-rose-500/20 text-rose-400" };
    case "fate_point":
      return { label: "Fate Point", className: "bg-sky-500/20 text-sky-300" };
    default:
      if (item.isFeatured === true) {
        return {
          label: item.bannerType === "WEAPON_EVENT" ? "Won 75/25" : "Won 50/50",
          className: "bg-emerald-500/20 text-emerald-400",
        };
      }
      if (item.isFeatured === false) {
        return {
          label: item.bannerType === "WEAPON_EVENT" ? "Lost 75/25" : "Lost 50/50",
          className: "bg-rose-500/20 text-rose-400",
        };
      }
      return null;
  }
}

export default function PullPlannerPage() {
  const { profile } = usePlayerProfile();
  const { banners } = useBannerTracking();
  const { meta: wishPlannerMeta } = useWishPlannerMeta();
  const { characters: ownedCharacters } = usePlayerCharacters();
  const { targets: multiTargets } = useCharacterTargets();
  const { allocationsByTargetId } = useWishAllocations();
  const { settings: multiSettings } = useMultiTargetPlannerSettings();

  // Local Wish Log filter state (drives compound-indexed Dexie query)
  const [wishFilterBanner, setWishFilterBanner] = React.useState<"ALL" | LocalWishHistoryRecord["bannerType"]>("ALL");
  const { records: dbWishRecords, totalCount: totalWishCount } = useWishHistory(wishFilterBanner);

  // Vault state (hydrated from Dexie profile & bannerTracking)
  const [primogems, setPrimogems] = React.useState(0);
  const [fates, setFates] = React.useState(0);
  const [acquaintFates, setAcquaintFates] = React.useState(0);
  const [pity, setPity] = React.useState(0);
  const [isGuaranteed, setIsGuaranteed] = React.useState(false);
  const [weaponPity, setWeaponPity] = React.useState(0);
  const [weaponGuaranteed, setWeaponGuaranteed] = React.useState(false);
  const [weaponFatePoints, setWeaponFatePoints] = React.useState(0);
  const [standardPity, setStandardPity] = React.useState(0);
  const [activePityBanner, setActivePityBanner] = React.useState<"CHARACTER_EVENT" | "WEAPON_EVENT" | "STANDARD">("CHARACTER_EVENT");
  const [desiredConstellation, setDesiredConstellation] = React.useState(0);
  const [isDirty, setIsDirty] = React.useState(false);
  const [saveFeedback, setSaveFeedback] = React.useState<{ type: "success" | "error"; message: string } | null>(null);
  const [lastSavedAt, setLastSavedAt] = React.useState<string | null>(null);

  // Local Wish Log form, quick-add guarantee tracker, optimistic state, and Undo toast
  const [newWishBanner, setNewWishBanner] = React.useState<LocalWishHistoryRecord["bannerType"]>("CHARACTER_EVENT");
  const [newWishName, setNewWishName] = React.useState("");
  const [newWishItemType, setNewWishItemType] = React.useState<"character" | "weapon">("character");
  const [newWishRarity, setNewWishRarity] = React.useState<4 | 5>(5);
  const [newWishPity, setNewWishPity] = React.useState(75);
  const [newWishDate, setNewWishDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [newWishResult, setNewWishResult] = React.useState<WishResultType>("won");
  const [nextCharPullGuaranteed, setNextCharPullGuaranteed] = React.useState(false);
  const [wishFormError, setWishFormError] = React.useState<string | null>(null);
  const [optimisticAdded, setOptimisticAdded] = React.useState<LocalWishHistoryRecord[]>([]);
  const [optimisticDeletedIds, setOptimisticDeletedIds] = React.useState<Set<number>>(new Set());
  const [wishRarityFilter, setWishRarityFilter] = React.useState<"ALL" | 5 | 4>("ALL");
  const [wishSearchQuery, setWishSearchQuery] = React.useState("");
  const [wishPage, setWishPage] = React.useState(1);
  const [wishPageSize, setWishPageSize] = React.useState(15);
  const [wishToast, setWishToast] = React.useState<{
    id: number;
    message: string;
    undo?: () => Promise<void>;
  } | null>(null);

  const wishNameInputRef = React.useRef<HTMLInputElement>(null);
  const wishImportInputRef = React.useRef<HTMLInputElement>(null);
  const toastTimerRef = React.useRef<number | null>(null);

  const showWishToast = React.useCallback((message: string, undo?: () => Promise<void>) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const id = Date.now();
    setWishToast({ id, message, undo });
    toastTimerRef.current = window.setTimeout(() => {
      setWishToast((cur) => (cur?.id === id ? null : cur));
    }, 6000);
  }, []);

  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Reconcile optimistic entries once Dexie liveQuery emits the persisted rows
  React.useEffect(() => {
    if (optimisticAdded.length > 0) {
      const dbIds = new Set(dbWishRecords.map((r) => r.id).filter((id): id is number => id !== undefined));
      setOptimisticAdded((prev) => prev.filter((item) => item.id === undefined || !dbIds.has(item.id)));
    }
    if (optimisticDeletedIds.size > 0) {
      const dbIds = new Set(dbWishRecords.map((r) => r.id).filter((id): id is number => id !== undefined));
      setOptimisticDeletedIds((prev) => {
        const next = new Set<number>();
        prev.forEach((id) => {
          if (dbIds.has(id)) next.add(id);
        });
        return next.size === prev.size ? prev : next;
      });
    }
  }, [dbWishRecords, optimisticAdded.length, optimisticDeletedIds.size]);

  // Auto-sync next-pull Guaranteed flag from the latest logged Character Event 5★
  React.useEffect(() => {
    if (wishFilterBanner === "ALL" || wishFilterBanner === "CHARACTER_EVENT") {
      const latestChar5 = dbWishRecords.find(
        (r) => r.bannerType === "CHARACTER_EVENT" && r.rarity === 5
      );
      if (latestChar5) {
        const lostLast = latestChar5.resultType === "lost" || (latestChar5.resultType === undefined && latestChar5.isFeatured === false);
        setNextCharPullGuaranteed(lostLast);
      }
    }
  }, [dbWishRecords, wishFilterBanner]);

  const charBanner = banners.find((b) => b.bannerType === "CHARACTER_EVENT");
  const wpnBanner = banners.find((b) => b.bannerType === "WEAPON_EVENT");
  const stdBanner = banners.find((b) => b.bannerType === "STANDARD");

  // Sync from Dexie when not dirty
  React.useEffect(() => {
    if (!isDirty && profile) {
      setPrimogems(profile.primogems);
      setFates(profile.intertwinedFates);
      setAcquaintFates(profile.acquaintFates);
    }
  }, [profile, isDirty]);

  React.useEffect(() => {
    if (!isDirty && banners.length > 0) {
      if (charBanner) {
        setPity(charBanner.currentPity);
        setIsGuaranteed(charBanner.isGuaranteed);
      }
      if (wpnBanner) {
        setWeaponPity(wpnBanner.currentPity);
        setWeaponGuaranteed(wpnBanner.isGuaranteed);
        setWeaponFatePoints(wpnBanner.epitomizedPathPoints ?? 0);
      }
      if (stdBanner) {
        setStandardPity(stdBanner.currentPity);
      }
    }
  }, [banners, charBanner, wpnBanner, stdBanner, isDirty]);

  React.useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  async function handleSaveData() {
    setSaveFeedback(null);
    try {
      const ts = await wishPlannerRepo.saveAll({
        primogems,
        intertwinedFates: fates,
        acquaintFates,
        characterPity: pity,
        characterGuaranteed: isGuaranteed,
        weaponPity,
        weaponGuaranteed,
        weaponFatePoints,
        standardPity,
        targetCharacterId: selectedTargetId,
        desiredConstellation,
        notes: "",
      });
      setIsDirty(false);
      setLastSavedAt(ts);
      setSaveFeedback({ type: "success", message: "Saved to local database!" });
    } catch (err) {
      setSaveFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to save data",
      });
    }
  }

  async function handleResetPlanner() {
    if (!window.confirm("Reset Character, Weapon, and Standard banner pity to 0? Your Primogems and Fates will NOT be affected.")) {
      return;
    }
    await wishPlannerRepo.resetWishPlannerOnly();
    setPity(0);
    setIsGuaranteed(false);
    setWeaponPity(0);
    setWeaponGuaranteed(false);
    setWeaponFatePoints(0);
    setStandardPity(0);
    setIsDirty(false);
    setSaveFeedback({ type: "success", message: "Wish planner pity reset (resources preserved)." });
  }

  const inferDefaultResult = React.useCallback(
    (
      banner: LocalWishHistoryRecord["bannerType"],
      itemName: string,
      rarity: 4 | 5,
      charGuaranteed: boolean
    ): WishResultType => {
      if (rarity !== 5 || banner === "STANDARD") return "won";
      if (banner === "CHARACTER_EVENT") {
        if (isStandardFiveStarCharacter(itemName)) return "lost";
        return charGuaranteed ? "guaranteed" : "won";
      }
      if (banner === "WEAPON_EVENT") {
        if (isStandardFiveStarWeapon(itemName)) return "lost_75_25";
        return weaponFatePoints >= 1 ? "fate_point" : "won_75_25";
      }
      return "won";
    },
    [weaponFatePoints]
  );

  const handleWishBannerChange = (banner: LocalWishHistoryRecord["bannerType"]) => {
    setNewWishBanner(banner);
    if (banner === "WEAPON_EVENT" && newWishPity > 80) {
      setNewWishPity(80);
    }
    setNewWishResult(inferDefaultResult(banner, newWishName, newWishRarity, nextCharPullGuaranteed));
  };

  const handleSelectWishCatalogItem = (item: WishCatalogOption) => {
    setNewWishName(item.name);
    setNewWishRarity(item.rarity);
    setNewWishItemType(item.itemType);
    if (item.rarity === 5 && newWishBanner !== "STANDARD") {
      setNewWishResult(inferDefaultResult(newWishBanner, item.name, 5, nextCharPullGuaranteed));
    }
  };

  async function handleAddWishRecord(e: React.FormEvent) {
    e.preventDefault();
    setWishFormError(null);
    const trimmed = newWishName.trim();
    if (!trimmed) {
      setWishFormError("Enter or select a character or weapon name.");
      return;
    }

    const showResult = newWishRarity === 5 && newWishBanner !== "STANDARD";
    const finalResultType: WishResultType | undefined = showResult ? newWishResult : undefined;
    const isFeatured =
      !showResult || finalResultType === "guaranteed" || finalResultType === "fate_point"
        ? undefined
        : finalResultType === "won" ||
          finalResultType === "capturing_radiance" ||
          finalResultType === "won_75_25" ||
          finalResultType === "other_featured";

    const maxPity = newWishBanner === "WEAPON_EVENT" ? 80 : 90;
    const clampedPity = Math.max(1, Math.min(maxPity, newWishPity));
    const recordPayload: Omit<LocalWishHistoryRecord, "id"> = {
      bannerType: newWishBanner,
      itemName: trimmed,
      itemType: newWishItemType,
      rarity: newWishRarity,
      pityAtPull: clampedPity,
      isFeatured,
      resultType: finalResultType,
      timestamp: newWishDate || new Date().toISOString().slice(0, 10),
    };

    // Optimistic insert for instant feedback
    const tempId = -Date.now();
    const optimisticRow: LocalWishHistoryRecord = { id: tempId, ...recordPayload };
    setOptimisticAdded((prev) => [optimisticRow, ...prev]);

    // Quick-Add / Bulk-Log reset: keep Banner & Date intact, reset Name & Pity, focus combobox
    setNewWishName("");
    setNewWishPity(1);
    if (newWishBanner === "CHARACTER_EVENT" && newWishRarity === 5) {
      const nextGuar = finalResultType === "lost";
      setNextCharPullGuaranteed(nextGuar);
      setNewWishResult(nextGuar ? "guaranteed" : "won");
    }
    window.requestAnimationFrame(() => wishNameInputRef.current?.focus());

    try {
      const insertedId = await wishPlannerRepo.addWishRecord(recordPayload);
      setOptimisticAdded((prev) =>
        prev.map((row) => (row.id === tempId ? { ...row, id: insertedId } : row))
      );
      showWishToast(`Logged ${trimmed} (${newWishRarity}★, Pity ${clampedPity})`, async () => {
        setOptimisticDeletedIds((prev) => new Set(prev).add(insertedId));
        setOptimisticAdded((prev) => prev.filter((row) => row.id !== insertedId));
        await wishPlannerRepo.deleteWishRecord(insertedId);
      });
    } catch (err) {
      setOptimisticAdded((prev) => prev.filter((row) => row.id !== tempId));
      setWishFormError(err instanceof Error ? err.message : "Failed to log wish.");
    }
  }

  async function handleDeleteWishOptimistic(item: LocalWishHistoryRecord) {
    if (item.id === undefined) return;
    const idToDelete = item.id;
    setOptimisticDeletedIds((prev) => new Set(prev).add(idToDelete));
    setOptimisticAdded((prev) => prev.filter((row) => row.id !== idToDelete));
    try {
      await wishPlannerRepo.deleteWishRecord(idToDelete);
      const { id: _omit, ...restorePayload } = item;
      showWishToast(`Removed ${item.itemName}`, async () => {
        await wishPlannerRepo.addWishRecord(restorePayload);
      });
    } catch {
      setOptimisticDeletedIds((prev) => {
        const next = new Set(prev);
        next.delete(idToDelete);
        return next;
      });
    }
  }

  const [psCopied, setPsCopied] = React.useState(false);
  const [showPasteBox, setShowPasteBox] = React.useState(false);
  const [pasteImportText, setPasteImportText] = React.useState("");

  const powershellCommand = React.useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `irm "${origin}/scripts/export-wishes.ps1" | iex`;
  }, []);

  async function importWishText(text: string, sourceName: string) {
    setWishFormError(null);
    const parsed = parseImportedWishFile(text, sourceName);
    if (parsed.records.length === 0) {
      setWishFormError("No 4★ or 5★ wish records were found in that data.");
      return false;
    }
    const { added, skipped } = await wishPlannerRepo.bulkAddWishRecords(parsed.records);
    const skipNote = [
      skipped > 0 ? `${skipped} duplicate(s)` : null,
      parsed.skippedThreeStars > 0 ? `${parsed.skippedThreeStars} 3★` : null,
    ]
      .filter(Boolean)
      .join(", ");
    showWishToast(
      `Imported ${added} wish${added === 1 ? "" : "es"} (${parsed.format.toUpperCase()}${skipNote ? ` · skipped ${skipNote}` : ""})`
    );
    return true;
  }

  async function handleImportWishFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      await importWishText(text, file.name);
    } catch (err) {
      setWishFormError(err instanceof Error ? err.message : "Failed to import wish file.");
    }
  }

  async function handleCopyPowershellCommand() {
    try {
      await navigator.clipboard.writeText(powershellCommand);
      setPsCopied(true);
      window.setTimeout(() => setPsCopied(false), 2000);
    } catch {
      setWishFormError("Could not copy automatically — please select and copy the PowerShell command manually.");
    }
  }

  async function handlePasteClipboardImport() {
    setWishFormError(null);
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setShowPasteBox(true);
        setWishFormError("Your clipboard is empty. Run the PowerShell script first, or paste JSON below.");
        return;
      }
      const ok = await importWishText(clipText, "clipboard.json");
      if (ok) {
        setShowPasteBox(false);
        setPasteImportText("");
      }
    } catch {
      setShowPasteBox(true);
      setWishFormError("Browser clipboard permission was blocked. Paste your exported JSON into the box below instead.");
    }
  }

  async function handleManualPasteImport() {
    if (!pasteImportText.trim()) {
      setWishFormError("Paste exported UIGF JSON or CSV text first.");
      return;
    }
    try {
      const ok = await importWishText(pasteImportText, "pasted.json");
      if (ok) {
        setPasteImportText("");
        setShowPasteBox(false);
      }
    } catch (err) {
      setWishFormError(err instanceof Error ? err.message : "Failed to parse pasted wish data.");
    }
  }

  async function handleExportWishBackup() {
    const allRecords = localDb
      ? await localDb.wishHistory.orderBy("timestamp").reverse().toArray()
      : dbWishRecords;
    if (allRecords.length === 0) return;
    downloadWishLogBackup(allRecords);
    showWishToast(`Exported ${allRecords.length} wish records to JSON backup.`);
  }

  async function handleClearWishHistory() {
    if (!window.confirm("Clear all local wish log records? Your Primogems, Fates, and pity counters will NOT be affected.")) {
      return;
    }
    setOptimisticAdded([]);
    setOptimisticDeletedIds(new Set());
    await wishPlannerRepo.clearWishHistory();
    showWishToast("Cleared all local wish records.");
  }

  // Active planning tab
  const [activeTab, setActiveTab] = React.useState<"calculator" | "projections" | "history">("calculator");

  // Savings projection parameters
  // null = follow the selected banner's estimated launch; a number = the user typed their own
  const [daysOverride, setDaysOverride] = React.useState<number | null>(null);
  const [serverRegion, setServerRegion] = React.useState<ServerRegion>("ASIA");
  const [welkinActive, setWelkinActive] = React.useState(true);
  const [battlePassActive, setBattlePassActive] = React.useState(false);
  const [battlePassCollectedAt, setBattlePassCollectedAt] = React.useState<string | null>(null);
  const [estimatedEvents, setEstimatedEvents] = React.useState(2260); // approx per patch
  const [eventsCollectedAt, setEventsCollectedAt] = React.useState<string | null>(null);
  const [estimatedAbyss, setEstimatedAbyss] = React.useState(1200);
  const [abyssCollectedAt, setAbyssCollectedAt] = React.useState<string | null>(null);
  const [stardustFates, setStardustFates] = React.useState(5); // 5 Intertwined Fates / monthly Paimon's Bargains reset
  const [stardustCollectedAt, setStardustCollectedAt] = React.useState<string | null>(null);
  const [savingsHydrated, setSavingsHydrated] = React.useState(false);

  // Live clock for server-time reset countdowns and automatic checkbox reset
  const [nowTick, setNowTick] = React.useState<number>(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const resetSchedule = React.useMemo(
    () => getSavingsResetSchedule(new Date(nowTick), serverRegion),
    [nowTick, serverRegion]
  );

  // Collected flags automatically reset once Server Time crosses the feature's reset boundary
  const battlePassCollected = isCollectedInCurrentCycle(
    battlePassCollectedAt,
    resetSchedule.battlePass.lastResetMs
  );
  const eventsCollected = isCollectedInCurrentCycle(eventsCollectedAt, resetSchedule.events.lastResetMs);
  const abyssCollected = isCollectedInCurrentCycle(abyssCollectedAt, resetSchedule.abyssOrTheater.lastResetMs);
  const stardustCollected = isCollectedInCurrentCycle(
    stardustCollectedAt,
    resetSchedule.paimonsBargains.lastResetMs
  );

  const setBattlePassCollected = (checked: boolean) =>
    setBattlePassCollectedAt(checked ? new Date().toISOString() : null);
  const setEventsCollected = (checked: boolean) =>
    setEventsCollectedAt(checked ? new Date().toISOString() : null);
  const setAbyssCollected = (checked: boolean) =>
    setAbyssCollectedAt(checked ? new Date().toISOString() : null);
  const setStardustCollected = (checked: boolean) =>
    setStardustCollectedAt(checked ? new Date().toISOString() : null);

  // Hydrate persisted savings assumptions & collected timestamps from Dexie
  React.useEffect(() => {
    let cancelled = false;
    localDb.settings
      .get(SAVINGS_ASSUMPTIONS_SETTING_KEY)
      .then((record) => {
        if (cancelled) return;
        const saved = record?.value as Partial<PersistedSavingsAssumptions> | undefined;
        if (saved) {
          if (saved.serverRegion && saved.serverRegion in SERVER_REGIONS) {
            setServerRegion(saved.serverRegion);
          }
          if (typeof saved.welkinActive === "boolean") setWelkinActive(saved.welkinActive);
          if (typeof saved.battlePassActive === "boolean") setBattlePassActive(saved.battlePassActive);
          if (typeof saved.battlePassCollectedAt === "string" || saved.battlePassCollectedAt === null) {
            setBattlePassCollectedAt(saved.battlePassCollectedAt);
          }
          if (typeof saved.estimatedEvents === "number") setEstimatedEvents(saved.estimatedEvents);
          if (typeof saved.eventsCollectedAt === "string" || saved.eventsCollectedAt === null) {
            setEventsCollectedAt(saved.eventsCollectedAt);
          }
          if (typeof saved.estimatedAbyss === "number") setEstimatedAbyss(saved.estimatedAbyss);
          if (typeof saved.abyssCollectedAt === "string" || saved.abyssCollectedAt === null) {
            setAbyssCollectedAt(saved.abyssCollectedAt);
          }
          if (typeof saved.stardustFates === "number") setStardustFates(saved.stardustFates);
          if (typeof saved.stardustCollectedAt === "string" || saved.stardustCollectedAt === null) {
            setStardustCollectedAt(saved.stardustCollectedAt);
          }
        }
        setSavingsHydrated(true);
      })
      .catch(() => {
        if (!cancelled) setSavingsHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist savings assumptions & auto-clear expired collected timestamps once a reset passes
  React.useEffect(() => {
    if (!savingsHydrated) return;
    const normalizedBpAt = battlePassCollected ? battlePassCollectedAt : null;
    const normalizedEventsAt = eventsCollected ? eventsCollectedAt : null;
    const normalizedAbyssAt = abyssCollected ? abyssCollectedAt : null;
    const normalizedStardustAt = stardustCollected ? stardustCollectedAt : null;

    if (battlePassCollectedAt && !normalizedBpAt) setBattlePassCollectedAt(null);
    if (eventsCollectedAt && !normalizedEventsAt) setEventsCollectedAt(null);
    if (abyssCollectedAt && !normalizedAbyssAt) setAbyssCollectedAt(null);
    if (stardustCollectedAt && !normalizedStardustAt) setStardustCollectedAt(null);

    const payload: PersistedSavingsAssumptions = {
      serverRegion,
      welkinActive,
      battlePassActive,
      battlePassCollectedAt: normalizedBpAt,
      estimatedEvents,
      eventsCollectedAt: normalizedEventsAt,
      estimatedAbyss,
      abyssCollectedAt: normalizedAbyssAt,
      stardustFates,
      stardustCollectedAt: normalizedStardustAt,
    };
    localDb.settings
      .put({
        key: SAVINGS_ASSUMPTIONS_SETTING_KEY,
        value: payload,
        updatedAt: new Date().toISOString(),
      })
      .catch(() => {});
  }, [
    savingsHydrated,
    serverRegion,
    welkinActive,
    battlePassActive,
    battlePassCollected,
    battlePassCollectedAt,
    estimatedEvents,
    eventsCollected,
    eventsCollectedAt,
    estimatedAbyss,
    abyssCollected,
    abyssCollectedAt,
    stardustFates,
    stardustCollected,
    stardustCollectedAt,
  ]);

  // Simulating banner: shared cached Hybrid Banner Radar (zero duplicate fetches)
  const { predictions } = useHybridBannerRadar();
  const bannerVersionByCharId = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const p of predictions) {
      if (!map.has(p.characterId)) {
        map.set(p.characterId, `v${p.estimatedVersion} P${p.estimatedPhase}`);
      }
    }
    return map;
  }, [predictions]);
  const sharedCharBanner = banners.find((b) => b.bannerType === "CHARACTER_EVENT");
  const sortedTargets = React.useMemo(() => {
    const fiveStars = predictions.filter((p) => p.rarity === 5);
    const pool = fiveStars.length > 0 ? fiveStars : predictions;
    return [...pool].sort(
      (a, b) =>
        estimateDaysUntilBanner(a.estimatedVersion, a.estimatedPhase) -
        estimateDaysUntilBanner(b.estimatedVersion, b.estimatedPhase) ||
        b.evaluation.probabilityPercentage - a.evaluation.probabilityPercentage
    );
  }, [predictions]);
  const [selectedTargetId, setSelectedTargetId] = React.useState<string>(sortedTargets[0]?.id || "");

  // Hydrate target character & constellation from Dexie wish planner metadata / bannerTracking
  React.useEffect(() => {
    if (isDirty) return;
    const savedId = wishPlannerMeta?.targetCharacterId || charBanner?.targetCharacterId;
    if (savedId) {
      const matched = sortedTargets.find((t) => t.id === savedId || t.characterId === savedId);
      setSelectedTargetId(matched ? matched.id : savedId);
    }
    if (wishPlannerMeta?.desiredConstellation !== undefined) {
      setDesiredConstellation(wishPlannerMeta.desiredConstellation);
    }
    if (wishPlannerMeta?.lastSavedAt) {
      setLastSavedAt(wishPlannerMeta.lastSavedAt);
    }
  }, [wishPlannerMeta, charBanner?.targetCharacterId, sortedTargets, isDirty]);

  const selectedTarget =
    sortedTargets.find((p) => p.id === selectedTargetId) || sortedTargets[0] || predictions[0];

  // The savings forecast follows the selected banner's launch unless the user typed their own value
  const estimatedDays = selectedTarget
    ? estimateDaysUntilBanner(selectedTarget.estimatedVersion, selectedTarget.estimatedPhase)
    : DAYS_PER_PATCH;
  const daysToTarget = daysOverride ?? estimatedDays;

  // Calculations via Centralized Calculation Service
  const wishPowerCalc = CalculationService.calculateWishPower(primogems, fates);
  const availableWishes = wishPowerCalc.value.totalWishes;
  const wishesFromPrimos = wishPowerCalc.value.wishesFromPrimos;
  const leftoverPrimos = wishPowerCalc.value.leftoverPrimos;

  const pityGuaranteesCalc = CalculationService.calculatePityGuarantees(pity, isGuaranteed, "CHARACTER_EVENT");
  const targetCalculations = wishesToTarget(pity, isGuaranteed, 90);
  const progressPct = pityPercentage(pity, 90);

  // Adjust guaranteed pull budget for desired constellation (C0–C6) and any already-owned copies
  const ownedTargetChar = selectedTarget
    ? ownedCharacters.find((c) => c.characterId === selectedTarget.characterId)
    : undefined;
  const copiesNeeded = ownedTargetChar
    ? Math.max(0, desiredConstellation - ownedTargetChar.constellation)
    : desiredConstellation + 1;
  const wishesToTargetConstellation =
    copiesNeeded === 0
      ? 0
      : targetCalculations.wishesToGuaranteedTarget + (copiesNeeded - 1) * 180;

  const wishesRemainingForNext5Star = Math.max(0, targetCalculations.wishesToNext5Star - availableWishes);
  const hasEnoughForNext5Star = availableWishes >= targetCalculations.wishesToNext5Star;
  const hasEnoughForGuaranteed = availableWishes >= wishesToTargetConstellation;

  // Savings forecast calculation via Centralized Calculation Service
  const savingsForecastCalc = CalculationService.calculateSavingsForecast({
    daysRemaining: daysToTarget,
    dailyCommissions: 60,
    welkinActive,
    battlePassActive: battlePassActive && !battlePassCollected,
    eventsPrimos: eventsCollected ? 0 : estimatedEvents,
    abyssPrimos: abyssCollected ? 0 : estimatedAbyss,
    starglitterFates: 0,
    stardustFates: stardustCollected ? 0 : Math.max(0, stardustFates),
  });
  const savings = savingsForecastCalc.value;

  const totalFutureWishes = availableWishes + savings.totalProjectedWishes;
  const futureCanGuarantee = totalFutureWishes >= wishesToTargetConstellation;

  // Weapon & Standard Banner pity calculations
  const weaponPityCalc = CalculationService.calculatePityGuarantees(weaponPity, weaponGuaranteed, "WEAPON_EVENT");
  const weaponPullsToNext5Star = weaponPityCalc.value.wishesToNext5Star;
  const weaponPullsToCharted =
    weaponFatePoints >= 1 ? weaponPullsToNext5Star : weaponPullsToNext5Star + 80;
  const standardPullsToNext5Star = Math.max(0, 90 - Math.min(89, Math.max(0, standardPity)));

  // Live Local Wish Log combining compound-indexed Dexie query + optimistic React state
  const filteredWishRecords = React.useMemo(() => {
    const matchingOptimistic = optimisticAdded.filter(
      (r) => wishFilterBanner === "ALL" || r.bannerType === wishFilterBanner
    );
    const seenIds = new Set(
      matchingOptimistic.map((r) => r.id).filter((id): id is number => id !== undefined)
    );
    const merged = [
      ...matchingOptimistic,
      ...dbWishRecords.filter(
        (r) => r.id === undefined || (!optimisticDeletedIds.has(r.id) && !seenIds.has(r.id))
      ),
    ];
    return merged.sort((a, b) => {
      const dateCmp = (b.timestamp || "").localeCompare(a.timestamp || "");
      if (dateCmp !== 0) return dateCmp;
      return (b.id ?? 0) - (a.id ?? 0);
    });
  }, [dbWishRecords, optimisticAdded, optimisticDeletedIds, wishFilterBanner]);

  const displayedWishRecords = React.useMemo(() => {
    const q = wishSearchQuery.trim().toLowerCase();
    return filteredWishRecords.filter((r) => {
      if (wishRarityFilter !== "ALL" && r.rarity !== wishRarityFilter) return false;
      if (q && !r.itemName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filteredWishRecords, wishRarityFilter, wishSearchQuery]);

  const wishTotalPages = Math.max(1, Math.ceil(displayedWishRecords.length / wishPageSize));
  const safeWishPage = Math.min(wishPage, wishTotalPages);
  const paginatedWishRecords = React.useMemo(() => {
    const start = (safeWishPage - 1) * wishPageSize;
    return displayedWishRecords.slice(start, start + wishPageSize);
  }, [displayedWishRecords, safeWishPage, wishPageSize]);

  React.useEffect(() => {
    setWishPage(1);
  }, [wishFilterBanner, wishRarityFilter, wishSearchQuery]);

  const historySummary = React.useMemo(() => {
    const mapped: WishLogItem[] = filteredWishRecords.map((r, idx) => ({
      id: String(r.id ?? idx),
      bannerType: r.bannerType,
      name: r.itemName,
      itemType: r.itemType ?? (r.bannerType === "WEAPON_EVENT" ? "weapon" : "character"),
      rarity: r.rarity,
      pityCount: r.pityAtPull,
      date: r.timestamp,
      won5050: r.isFeatured,
      resultType: r.resultType,
    }));
    return summarizeWishHistory(mapped);
  }, [filteredWishRecords]);

  // Banner-specific live pity & guarantee status synced with the active Wish Log filter tab
  const activeFilterStatus = React.useMemo(() => {
    if (wishFilterBanner === "CHARACTER_EVENT") {
      return {
        pityText: `${pity} / 90`,
        statusLabel: isGuaranteed ? "Guaranteed Rate-Up" : "On 50/50",
        statusTone: isGuaranteed ? "text-emerald-400" : "text-gold-500",
        rateLabel: "50/50 Win Rate",
      };
    }
    if (wishFilterBanner === "WEAPON_EVENT") {
      return {
        pityText: `${weaponPity} / 80`,
        statusLabel:
          weaponFatePoints >= 1
            ? "Fate Point 1/1"
            : weaponGuaranteed
              ? "Guaranteed Featured"
              : "On 75/25",
        statusTone: weaponFatePoints >= 1 || weaponGuaranteed ? "text-emerald-400" : "text-gold-500",
        rateLabel: "75/25 Win Rate",
      };
    }
    if (wishFilterBanner === "STANDARD") {
      return {
        pityText: `${standardPity} / 90`,
        statusLabel: `${acquaintFates} Acquaint Fates`,
        statusTone: "text-sky-400",
        rateLabel: "50/50 Win Rate",
      };
    }
    if (wishFilterBanner === "CHRONICLED") {
      return {
        pityText: "0 / 90",
        statusLabel: "Fate Point Path",
        statusTone: "text-gold-500",
        rateLabel: "50/50 Win Rate",
      };
    }
    return null;
  }, [wishFilterBanner, pity, isGuaranteed, weaponPity, weaponFatePoints, weaponGuaranteed, standardPity, acquaintFates]);

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            Wish &amp; Pull Planner
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Multi-character target queue, wish allocation, shared pity tracking, savings forecasts, and pull history.
          </p>
        </div>

        {/* Tab switch buttons */}
        <div className="flex items-center gap-1 p-1 bg-muted/40 rounded-lg border border-border/60 shrink-0 self-start sm:self-auto">
          <Button
            variant={activeTab === "calculator" ? "fantasy" : "ghost"}
            size="sm"
            className="text-[11px] sm:text-xs px-2.5 sm:px-3 whitespace-nowrap"
            onClick={() => setActiveTab("calculator")}
          >
            <Calculator className="w-3.5 h-3.5 mr-1 shrink-0" />
            Pity Simulator
          </Button>
          <Button
            variant={activeTab === "projections" ? "fantasy" : "ghost"}
            size="sm"
            className="text-[11px] sm:text-xs px-2.5 sm:px-3 whitespace-nowrap"
            onClick={() => setActiveTab("projections")}
          >
            <TrendingUp className="w-3.5 h-3.5 mr-1 shrink-0" />
            Savings Forecast
          </Button>
          <Button
            variant={activeTab === "history" ? "fantasy" : "ghost"}
            size="sm"
            className="text-[11px] sm:text-xs px-2.5 sm:px-3 whitespace-nowrap"
            onClick={() => setActiveTab("history")}
          >
            <History className="w-3.5 h-3.5 mr-1 shrink-0" />
            Wish Log
          </Button>
        </div>
      </div>

      {/* Multi-Character Banner Target Queue, Wish Allocation & Scenario Simulator */}
      {activeTab === "calculator" && (
        <MultiTargetPlannerSection
          targets={multiTargets}
          allocationsByTargetId={allocationsByTargetId}
          allocationMode={multiSettings.allocationMode}
          projectedSavingsEnabled={multiSettings.projectedSavingsEnabled}
          projectedWishes={savings.totalProjectedWishes}
          primogems={primogems}
          intertwinedFates={fates}
          sharedPity={pity}
          sharedGuaranteed={isGuaranteed}
          lastFiveStar={sharedCharBanner?.lastFiveStar}
          lastFiveStarFeatured={sharedCharBanner?.lastFiveStarFeatured}
          ownedCharacters={ownedCharacters}
          bannerVersionByCharId={bannerVersionByCharId}
        />
      )}

      {/* Simulating Banner picker (driven by the Banner Radar) */}
      {activeTab !== "history" && sortedTargets.length > 0 && (
        <Card className="p-4 border-border/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Radar className="w-4 h-4 text-gold-500" />
                Simulating Banner
              </h3>
              <p className="text-xs text-muted-foreground">
                Pick an upcoming banner from the Banner Radar. Its estimated launch drives the savings forecast.
              </p>
            </div>
            <Link to="/banner-radar">
              <Button variant="ghost" size="sm" className="text-xs gap-1">
                Open Banner Radar
                <ExternalLink className="w-3 h-3" />
              </Button>
            </Link>
          </div>

          <div role="radiogroup" aria-label="Simulating banner" className="flex gap-2.5 overflow-x-auto pb-1">
            {sortedTargets.map((p) => {
              const isSelected = p.id === selectedTarget?.id;
              const official = p.evaluation.isOfficiallyConfirmed;
              const days = estimateDaysUntilBanner(p.estimatedVersion, p.estimatedPhase);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => {
                    setSelectedTargetId(p.id);
                    setDaysOverride(null);
                    wishPlannerRepo
                      .saveTargetSelection(p.id, desiredConstellation)
                      .then((ts) => setLastSavedAt(ts))
                      .catch(console.error);
                  }}
                  className={`shrink-0 min-w-[230px] text-left p-3 rounded-xl border-2 transition-all flex items-center gap-3 ${isSelected
                      ? "border-primary bg-primary/10"
                      : "border-border/70 bg-card hover:border-border"
                    }`}
                >
                  <ElementIcon element={p.element} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-sm text-foreground truncate">{p.characterName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      v{p.estimatedVersion} · Phase {p.estimatedPhase} · {p.isRerun ? "Rerun" : "Debut"}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-xs font-mono font-bold ${official ? "text-emerald-400" : "text-gold-500"}`}>
                      {official ? "Official" : `${p.evaluation.probabilityPercentage}%`}
                    </p>
                    <p className="text-[10px] text-muted-foreground">~{days}d</p>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {activeTab === "calculator" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Interactive Vault Parameters */}
          <Card fantasy className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Calculator className="w-4 h-4 text-gold-500" />
                Wishing Vault Inputs
              </CardTitle>
              <CardDescription className="text-xs">
                Adjust your current resources and banner status
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="vault-primogems-input" className="text-xs font-semibold text-foreground flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <PrimogemIcon className="w-4 h-4 shrink-0" />
                    Primogems
                  </span>
                  <span className="font-mono text-xs text-gold-500">
                    ≈ {wishesFromPrimos} Wishes
                  </span>
                </label>
                <AmountStepper
                  id="vault-primogems-input"
                  ariaLabel="Primogems"
                  value={primogems}
                  min={0}
                  step={160}
                  fullWidth
                  heightClass="h-9"
                  onChange={(n) => {
                    setPrimogems(n);
                    setIsDirty(true);
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="vault-fates-input" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <IntertwinedFateIcon className="w-4 h-4 shrink-0" />
                  <span>Intertwined Fates (Direct)</span>
                </label>
                <AmountStepper
                  id="vault-fates-input"
                  ariaLabel="Intertwined Fates"
                  value={fates}
                  min={0}
                  step={1}
                  fullWidth
                  heightClass="h-9"
                  onChange={(n) => {
                    setFates(n);
                    setIsDirty(true);
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <Button type="button" onClick={handleSaveData} className="gap-1.5">
                  Save Data
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleResetPlanner}>
                  Reset Pity
                </Button>
                {isDirty && (
                  <Badge variant="outline" className="text-amber-400 border-amber-500/40">
                    Unsaved changes
                  </Badge>
                )}
                {saveFeedback && (
                  <span className={`text-xs ${saveFeedback.type === "success" ? "text-emerald-400" : "text-destructive"}`}>
                    {saveFeedback.message}
                  </span>
                )}
                {lastSavedAt && !isDirty && (
                  <span className="text-[11px] text-muted-foreground">
                    Saved {new Date(lastSavedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>

              {/* Banner Pity Selector: Character / Weapon / Standard */}
              <div className="pt-2 border-t border-border/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Banner Pity Tracker</span>
                  <span className="text-[10px] font-mono text-muted-foreground">
                    {activePityBanner === "CHARACTER_EVENT"
                      ? "Soft 74 · Hard 90"
                      : activePityBanner === "WEAPON_EVENT"
                        ? "Soft 63 · Hard 80"
                        : "Soft 74 · Hard 90"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-muted/40 border border-border/60">
                  {(
                    [
                      { id: "CHARACTER_EVENT", label: "Character" },
                      { id: "WEAPON_EVENT", label: "Weapon" },
                      { id: "STANDARD", label: "Standard" },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setActivePityBanner(b.id)}
                      className={`h-7 rounded text-[11px] font-semibold transition-colors ${
                        activePityBanner === b.id
                          ? "bg-[#D7B66D] text-[#101B35]"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                {activePityBanner === "CHARACTER_EVENT" && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label htmlFor="vault-char-pity" className="text-xs font-semibold text-foreground flex items-center justify-between">
                        <span>Character Pity (0 - 89)</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {pity} / 90
                        </span>
                      </label>
                      <AmountStepper
                        id="vault-char-pity"
                        ariaLabel="Character Pity"
                        value={pity}
                        min={0}
                        max={89}
                        step={1}
                        fullWidth
                        heightClass="h-9"
                        onChange={(n) => {
                          setPity(n);
                          setIsDirty(true);
                        }}
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-foreground block mb-2">
                        Rate-Up Guarantee Status
                      </label>
                      <div className="flex gap-2">
                        <Button
                          variant={!isGuaranteed ? "fantasy" : "outline"}
                          size="sm"
                          className="flex-1 text-xs"
                          onClick={() => {
                            setIsGuaranteed(false);
                            setIsDirty(true);
                          }}
                        >
                          On 50/50
                        </Button>
                        <Button
                          variant={isGuaranteed ? "fantasy" : "outline"}
                          size="sm"
                          className="flex-1 text-xs"
                          onClick={() => {
                            setIsGuaranteed(true);
                            setIsDirty(true);
                          }}
                        >
                          Guaranteed Rate-Up
                        </Button>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-foreground flex items-center justify-between mb-2">
                        <span>Target Constellation</span>
                        <span className="font-mono text-gold-500">C{desiredConstellation}</span>
                      </label>
                      <div className="grid grid-cols-7 gap-1">
                        {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setDesiredConstellation(c);
                              if (selectedTargetId) {
                                wishPlannerRepo
                                  .saveTargetSelection(selectedTargetId, c)
                                  .then((ts) => setLastSavedAt(ts))
                                  .catch(console.error);
                              }
                            }}
                            className={`h-7 rounded text-[11px] font-mono font-semibold border transition-colors ${
                              desiredConstellation === c
                                ? "bg-[#D7B66D] text-[#101B35] border-[#F2D38A]"
                                : "bg-muted/40 text-foreground border-border hover:border-[#D7B66D]/60"
                            }`}
                          >
                            C{c}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activePityBanner === "WEAPON_EVENT" && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label htmlFor="vault-weapon-pity" className="text-xs font-semibold text-foreground flex items-center justify-between">
                        <span>Weapon Pity (0 - 79)</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {weaponPity} / 80
                        </span>
                      </label>
                      <AmountStepper
                        id="vault-weapon-pity"
                        ariaLabel="Weapon Pity"
                        value={weaponPity}
                        min={0}
                        max={79}
                        step={1}
                        fullWidth
                        heightClass="h-9"
                        onChange={(n) => {
                          setWeaponPity(n);
                          setIsDirty(true);
                        }}
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-foreground block mb-2">
                        Featured Weapon Status
                      </label>
                      <div className="flex gap-2">
                        <Button
                          variant={!weaponGuaranteed ? "fantasy" : "outline"}
                          size="sm"
                          className="flex-1 text-xs"
                          onClick={() => {
                            setWeaponGuaranteed(false);
                            setIsDirty(true);
                          }}
                        >
                          On 75/25
                        </Button>
                        <Button
                          variant={weaponGuaranteed ? "fantasy" : "outline"}
                          size="sm"
                          className="flex-1 text-xs"
                          onClick={() => {
                            setWeaponGuaranteed(true);
                            setIsDirty(true);
                          }}
                        >
                          Guaranteed Featured
                        </Button>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-foreground flex items-center justify-between mb-2">
                        <span>Epitomized Path Fate Points</span>
                        <span className="font-mono text-gold-500">{weaponFatePoints} / 1</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {[0, 1].map((pts) => (
                          <button
                            key={pts}
                            type="button"
                            onClick={() => {
                              setWeaponFatePoints(pts);
                              setIsDirty(true);
                            }}
                            className={`h-8 rounded text-xs font-mono font-semibold border transition-colors ${
                              weaponFatePoints === pts
                                ? "bg-[#D7B66D] text-[#101B35] border-[#F2D38A]"
                                : "bg-muted/40 text-foreground border-border hover:border-[#D7B66D]/60"
                            }`}
                          >
                            {pts === 0 ? "0 Points" : "1 Point (Guaranteed)"}
                          </button>
                        ))}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1.5">
                        Worst case for charted 5★ weapon:{" "}
                        <span className="font-mono font-semibold text-foreground">
                          {weaponPullsToCharted} pulls
                        </span>{" "}
                        ({(weaponPullsToCharted * 160).toLocaleString()} Primos).
                      </p>
                    </div>
                  </div>
                )}

                {activePityBanner === "STANDARD" && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label htmlFor="vault-standard-pity" className="text-xs font-semibold text-foreground flex items-center justify-between">
                        <span>Standard Pity (0 - 89)</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {standardPity} / 90
                        </span>
                      </label>
                      <AmountStepper
                        id="vault-standard-pity"
                        ariaLabel="Standard Pity"
                        value={standardPity}
                        min={0}
                        max={89}
                        step={1}
                        fullWidth
                        heightClass="h-9"
                        onChange={(n) => {
                          setStandardPity(n);
                          setIsDirty(true);
                        }}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="vault-acquaint-fates" className="text-xs font-semibold text-foreground flex items-center justify-between">
                        <span>Acquaint Fates</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {standardPullsToNext5Star} pulls to hard pity
                        </span>
                      </label>
                      <AmountStepper
                        id="vault-acquaint-fates"
                        ariaLabel="Acquaint Fates"
                        value={acquaintFates}
                        min={0}
                        step={1}
                        fullWidth
                        heightClass="h-9"
                        onChange={(n) => {
                          setAcquaintFates(n);
                          setIsDirty(true);
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Linked Community Target (picked in the Simulating Banner bar above) */}
              {selectedTarget && (
                <div className="pt-2 border-t border-border/60 text-[11px] text-muted-foreground">
                  Simulating{" "}
                  <span className="font-semibold text-foreground">{selectedTarget.characterName}</span>. Change the
                  banner in the Simulating Banner bar above.
                </div>
              )}

              <div className="p-3 rounded-lg bg-muted/40 border border-border/80 text-[11px] text-muted-foreground flex gap-2">
                <Info className="w-4 h-4 shrink-0 text-gold-500" />
                <span>
                  {activePityBanner === "WEAPON_EVENT"
                    ? "Weapon soft pity begins at pull 63; hard pity is 80. 1 Fate Point guarantees your charted 5★ weapon."
                    : "Soft pity begins at pull 74. Hard pity guarantees a 5-star at pull 90."}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Calculation & Simulation Results */}
          <div className="lg:col-span-2 space-y-6">
            <Card fantasy>
              <CardHeader className="pb-3 border-b border-border/50">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Target className="w-4 h-4 text-gold-500" />
                    Pull Readiness Analysis
                  </CardTitle>
                  <Badge variant={hasEnoughForNext5Star ? "gold" : "outline"}>
                    {hasEnoughForNext5Star ? "5-Star Ready" : "Accumulating Wishes"}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="p-6 space-y-6">
                {/* Total Pulls Available Banner */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:p-4 rounded-xl bg-gradient-to-r from-gold-500/15 via-card to-card border border-gold-500/30 min-w-0">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Total Pulling Power
                      </p>
                      <CalculationDetailsTrigger
                        meta={wishPowerCalc.meta}
                        explanation={wishPowerCalc.explanation}
                        triggerLabel="Wish Formula"
                      />
                    </div>
                    <p className="text-2xl sm:text-3xl font-extrabold text-foreground mt-0.5 flex items-center gap-2">
                      <IntertwinedFateIcon className="w-7 h-7 shrink-0" />
                      <span>{availableWishes}</span>{" "}
                      <span className="text-xs sm:text-sm font-normal text-muted-foreground">Available Wishes</span>
                    </p>
                  </div>
                  <div className="text-left sm:text-right text-xs text-muted-foreground font-mono space-y-1">
                    <p className="inline-flex items-center sm:justify-end gap-1.5">
                      <PrimogemIcon className="w-4 h-4 shrink-0" />
                      {primogems.toLocaleString()} Primos ({wishesFromPrimos} Wishes + {leftoverPrimos} Leftover)
                    </p>
                    <p className="flex items-center sm:justify-end gap-1.5">
                      <IntertwinedFateIcon className="w-4 h-4 shrink-0" />
                      + {fates} Intertwined Fates
                    </p>
                  </div>
                </div>

                {/* Target Card Highlight */}
                {selectedTarget && (
                  <div className="p-4 rounded-xl bg-muted/30 border border-border/70 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <ElementIcon element={selectedTarget.element} size="md" />
                      <div>
                        <h4 className="font-bold text-sm text-foreground flex items-center gap-2 flex-wrap">
                          {selectedTarget.characterName}
                          <Badge variant="rarity-5" className="text-[10px]">
                            {"★".repeat(selectedTarget.rarity)}
                          </Badge>
                          <Badge variant="gold" className="text-[10px] font-mono">
                            Target C{desiredConstellation} ({copiesNeeded} {copiesNeeded === 1 ? "copy" : "copies"})
                          </Badge>
                        </h4>
                        <p className="text-xs text-muted-foreground">
                          Estimated v{selectedTarget.estimatedVersion} Phase {selectedTarget.estimatedPhase} · {selectedTarget.isRerun ? "Rerun" : "New Debut"}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          ~{daysToTarget} days to launch · radar confidence{" "}
                          {selectedTarget.evaluation.isOfficiallyConfirmed
                            ? "Official"
                            : `${selectedTarget.evaluation.probabilityPercentage}%`}
                        </p>
                      </div>
                    </div>
                    <Link to="/banner-radar">
                      <Button variant="outline" size="sm" className="text-xs gap-1">
                        Radar Details
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </Link>
                  </div>
                )}

                {/* Outcome by the selected banner's launch */}
                {selectedTarget && (() => {
                  const deficit = Math.max(0, wishesToTargetConstellation - totalFutureWishes);
                  const surplus = Math.max(0, totalFutureWishes - wishesToTargetConstellation);
                  const guaranteedCopiesAtLaunch =
                    totalFutureWishes < targetCalculations.wishesToGuaranteedTarget
                      ? 0
                      : 1 + Math.floor((totalFutureWishes - targetCalculations.wishesToGuaranteedTarget) / 180);

                  return (
                    <div
                      className={`p-3.5 sm:p-4 rounded-xl border text-xs space-y-2 ${
                        copiesNeeded === 0 || futureCanGuarantee
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                          : "bg-amber-500/10 border-amber-500/30 text-amber-200"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-semibold text-foreground">
                          <ShieldCheck
                            className={`w-4 h-4 shrink-0 ${
                              copiesNeeded === 0 || futureCanGuarantee ? "text-emerald-400" : "text-amber-400"
                            }`}
                          />
                          <span>
                            Launch Forecast · {selectedTarget.characterName} (C{desiredConstellation}) in ~{daysToTarget}d
                          </span>
                        </div>
                        <Badge
                          variant={copiesNeeded === 0 || futureCanGuarantee ? "gold" : "outline"}
                          className="text-[10px]"
                        >
                          {copiesNeeded === 0
                            ? "Target Reached"
                            : hasEnoughForGuaranteed
                              ? "Guaranteed Now"
                              : futureCanGuarantee
                                ? "Feasible by Launch"
                                : `Short ${deficit} Pulls`}
                        </Badge>
                      </div>

                      <p className="leading-relaxed">
                        {copiesNeeded === 0 ? (
                          <>
                            You already own <strong className="text-foreground">{selectedTarget.characterName}</strong> at{" "}
                            <strong className="font-mono text-foreground">
                              C{ownedTargetChar?.constellation ?? desiredConstellation}
                            </strong>
                            . No additional pulls are required for this goal.
                          </>
                        ) : hasEnoughForGuaranteed ? (
                          <>
                            Your current stash (<strong className="font-mono text-foreground">{availableWishes}</strong> wishes) already
                            guarantees <strong className="text-foreground">C{desiredConstellation}</strong> ({copiesNeeded}{" "}
                            {copiesNeeded === 1 ? "copy" : "copies"}, worst case{" "}
                            <strong className="font-mono text-foreground">{wishesToTargetConstellation}</strong> pulls). With{" "}
                            <strong className="font-mono text-foreground">+{savings.totalProjectedWishes}</strong> projected
                            wishes by launch, you will have{" "}
                            <strong className="font-mono text-foreground">{surplus}</strong> wishes to spare.
                          </>
                        ) : futureCanGuarantee ? (
                          <>
                            Combining your current <strong className="font-mono text-foreground">{availableWishes}</strong> wishes
                            with <strong className="font-mono text-foreground">+{savings.totalProjectedWishes}</strong> projected
                            savings gives <strong className="font-mono text-foreground">{totalFutureWishes}</strong> wishes by launch —
                            covering the <strong className="font-mono text-foreground">{wishesToTargetConstellation}</strong>-pull
                            worst case for <strong className="text-foreground">C{desiredConstellation}</strong> ({copiesNeeded}{" "}
                            {copiesNeeded === 1 ? "copy" : "copies"}) with{" "}
                            <strong className="font-mono text-foreground">{surplus}</strong> pulls to spare.
                          </>
                        ) : (
                          <>
                            Projected <strong className="font-mono text-foreground">{totalFutureWishes}</strong> wishes (
                            {availableWishes} now + {savings.totalProjectedWishes} projected) is{" "}
                            <strong className="font-mono text-foreground">{deficit}</strong> pulls (
                            <strong className="font-mono text-foreground">{(deficit * 160).toLocaleString()}</strong> Primos) short of
                            the <strong className="font-mono text-foreground">{wishesToTargetConstellation}</strong>-pull worst case for{" "}
                            <strong className="text-foreground">C{desiredConstellation}</strong>.{" "}
                            {guaranteedCopiesAtLaunch > 0
                              ? `At worst case, your projected stash guarantees up to ${guaranteedCopiesAtLaunch} ${guaranteedCopiesAtLaunch === 1 ? "copy" : "copies"}.`
                              : "Consider saving additional wishes or adjusting your constellation goal."}
                          </>
                        )}
                      </p>
                    </div>
                  );
                })()}

                {/* Pity Progression */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-medium">
                    <span>Current Banner Position:</span>
                    <span className="font-mono text-gold-500 font-bold">
                      {pity} / 90 ({progressPct}%)
                    </span>
                  </div>
                  <div className="h-3 w-full rounded-full bg-muted overflow-hidden border border-border">
                    <div
                      className="h-full bg-gradient-to-r from-gold-500 to-amber-400 rounded-full"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* Milestone Matrix */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Milestone 1: Next 5-Star */}
                  <div className="p-4 rounded-xl bg-card border border-border/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-foreground">Next 5-Star (Any)</span>
                      <Badge variant={hasEnoughForNext5Star ? "gold" : "outline"}>
                        {hasEnoughForNext5Star ? "Covered" : "Need Wishes"}
                      </Badge>
                    </div>
                    <p className="text-2xl font-bold font-mono">
                      {targetCalculations.wishesToNext5Star}{" "}
                      <span className="text-xs text-muted-foreground font-sans font-normal">
                        Pulls Needed
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {hasEnoughForNext5Star
                        ? `Surplus: ${availableWishes - targetCalculations.wishesToNext5Star} pulls remaining after this 5★`
                        : `Deficit: Need ${wishesRemainingForNext5Star} more pulls (${wishesRemainingForNext5Star * 160} Primos)`}
                    </p>
                  </div>

                  {/* Milestone 2: Guaranteed Featured Character */}
                  <div className="p-4 rounded-xl bg-card border border-border/80 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-xs text-foreground">
                        Guaranteed Target (C{desiredConstellation})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <CalculationDetailsTrigger
                          meta={pityGuaranteesCalc.meta}
                          explanation={pityGuaranteesCalc.explanation}
                          triggerLabel="Pity Rules"
                        />
                        <Badge variant={hasEnoughForGuaranteed ? "gold" : "outline"}>
                          {hasEnoughForGuaranteed ? "Guaranteed" : "Worst Case"}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-2xl font-bold font-mono">
                      {wishesToTargetConstellation}{" "}
                      <span className="text-xs text-muted-foreground font-sans font-normal">
                        Pulls Needed ({copiesNeeded} {copiesNeeded === 1 ? "copy" : "copies"})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {copiesNeeded === 0
                        ? `Already owned at C${ownedTargetChar?.constellation ?? desiredConstellation}.`
                        : hasEnoughForGuaranteed
                          ? `You are 100% mathematically guaranteed to secure C${desiredConstellation} (${(wishesToTargetConstellation * 160).toLocaleString()} Primos max)!`
                          : `Worst case for C${desiredConstellation} requires ${wishesToTargetConstellation - availableWishes} more wishes (${((wishesToTargetConstellation - availableWishes) * 160).toLocaleString()} Primos).`}
                    </p>
                  </div>
                </div>

                {/* Weapon & Standard Banner Trackers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/60">
                  <button
                    type="button"
                    onClick={() => setActivePityBanner("WEAPON_EVENT")}
                    className={`text-left p-3.5 rounded-xl border transition-colors ${
                      activePityBanner === "WEAPON_EVENT"
                        ? "bg-gold-500/10 border-gold-500/40"
                        : "bg-muted/20 border-border/70 hover:border-border"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <Swords className="w-3.5 h-3.5 text-gold-500" />
                        Weapon Event Banner
                      </span>
                      <Badge variant="outline" className="text-[10px] font-mono">
                        FP {weaponFatePoints}/1
                      </Badge>
                    </div>
                    <div className="flex items-baseline justify-between mt-2">
                      <span className="text-sm font-mono font-bold text-foreground">
                        {weaponPity} / 80
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {weaponPullsToCharted} pulls max to charted 5★
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden mt-2">
                      <div
                        className="h-full bg-gold-500 rounded-full"
                        style={{ width: `${Math.min(100, Math.round((weaponPity / 80) * 100))}%` }}
                      />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActivePityBanner("STANDARD")}
                    className={`text-left p-3.5 rounded-xl border transition-colors ${
                      activePityBanner === "STANDARD"
                        ? "bg-gold-500/10 border-gold-500/40"
                        : "bg-muted/20 border-border/70 hover:border-border"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                        Standard Banner
                      </span>
                      <Badge variant="outline" className="text-[10px] font-mono">
                        {acquaintFates} Acquaint
                      </Badge>
                    </div>
                    <div className="flex items-baseline justify-between mt-2">
                      <span className="text-sm font-mono font-bold text-foreground">
                        {standardPity} / 90
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {standardPullsToNext5Star} pulls to next 5★
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden mt-2">
                      <div
                        className="h-full bg-sky-400 rounded-full"
                        style={{ width: `${Math.min(100, Math.round((standardPity / 90) * 100))}%` }}
                      />
                    </div>
                  </button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Projections Tab */}
      {activeTab === "projections" && (
        <div className="space-y-6">
          <Card fantasy>
            <CardHeader className="pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-gold-500 shrink-0" />
                    Savings Assumptions
                  </CardTitle>
                  <CardDescription className="text-xs mt-1">
                    Daily income, subscriptions, and rewards (auto-resets at Server Time)
                  </CardDescription>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground bg-muted/40 border border-border rounded-md px-2.5 py-1.5 shrink-0">
                  <Clock className="w-3.5 h-3.5 text-gold-500 shrink-0" />
                  <span className="font-medium text-foreground">Server:</span>
                  <select
                    aria-label="Genshin server region"
                    value={serverRegion}
                    onChange={(e) => setServerRegion(e.target.value as ServerRegion)}
                    className="bg-transparent text-xs font-mono text-gold-500 outline-none cursor-pointer"
                  >
                    {Object.values(SERVER_REGIONS).map((r) => (
                      <option key={r.id} value={r.id} className="bg-card text-foreground">
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {/* Banner timing */}
                <div className="flex flex-col justify-between gap-2.5 p-3.5 rounded-lg bg-muted/30 border border-border">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <label htmlFor="days-to-target-input" className="text-xs font-semibold text-foreground block">
                        Days Until {selectedTarget?.characterName ?? "Target"} Banner
                      </label>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {daysOverride === null ? (
                          selectedTarget
                            ? `Radar: v${selectedTarget.estimatedVersion} Phase ${selectedTarget.estimatedPhase}`
                            : "Set manually"
                        ) : (
                          <button type="button" className="underline text-gold-500" onClick={() => setDaysOverride(null)}>
                            Reset to radar ({estimatedDays}d)
                          </button>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-muted-foreground">Countdown</span>
                    <div className="flex items-center gap-1.5">
                      <AmountStepper
                        id="days-to-target-input"
                        value={daysToTarget}
                        min={1}
                        max={365}
                        step={1}
                        widthClass="w-12"
                        onChange={(n) => setDaysOverride(Math.max(1, n))}
                      />
                      <span className="text-[11px] text-muted-foreground">days</span>
                    </div>
                  </div>
                </div>

                {/* Welkin Moon */}
                <div className="flex flex-col justify-between gap-2.5 p-3.5 rounded-lg bg-muted/30 border border-border">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground">Welkin Moon Active</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">+90 Primogems per day</p>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer select-none shrink-0">
                      <span className={welkinActive ? "text-gold-500" : "text-muted-foreground"}>Active</span>
                      <input
                        type="checkbox"
                        checked={welkinActive}
                        onChange={(e) => setWelkinActive(e.target.checked)}
                        className="rounded border-border text-gold-500 focus:ring-gold-500 w-3.5 h-3.5"
                      />
                    </label>
                  </div>
                  <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0 text-gold-500/80" />
                    <span>Daily login reset at 04:00 ST</span>
                  </p>
                </div>

                {/* Gnostic Hymn Battle Pass */}
                <div
                  className={`flex flex-col justify-between gap-2.5 p-3.5 rounded-lg border transition-colors ${
                    battlePassActive && battlePassCollected
                      ? "bg-emerald-500/5 border-emerald-500/30"
                      : "bg-muted/30 border-border"
                  }`}
                  title={`Ends every patch (~6 weeks) at 03:59 AM Server Time on the Monday before update. Weekly BP missions reset Mondays at 04:00 AM ST (next: ${resetSchedule.weeklyBattlePass.nextResetLabel}).`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground">Gnostic Hymn Battle Pass</p>
                      <p
                        className={`text-[11px] mt-0.5 ${
                          battlePassActive && battlePassCollected
                            ? "text-emerald-400/90"
                            : "text-muted-foreground"
                        }`}
                      >
                        {battlePassActive && battlePassCollected
                          ? "Fully collected — excluded"
                          : "+680 Primos & 4 Fates per patch"}
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer select-none shrink-0">
                      <span className={battlePassActive ? "text-gold-500" : "text-muted-foreground"}>
                        Active
                      </span>
                      <input
                        type="checkbox"
                        checked={battlePassActive}
                        onChange={(e) => setBattlePassActive(e.target.checked)}
                        className="rounded border-border text-gold-500 focus:ring-gold-500 w-3.5 h-3.5"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p
                      className={`text-[10px] flex items-center gap-1 ${
                        battlePassActive && battlePassCollected
                          ? "text-emerald-400/80"
                          : "text-gold-500/90"
                      }`}
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>
                        Ends {resetSchedule.battlePass.nextResetLabel} ({resetSchedule.battlePass.countdownLabel})
                      </span>
                    </p>
                    <label
                      className={`inline-flex items-center gap-1.5 text-[11px] font-medium select-none shrink-0 ${
                        battlePassActive ? "cursor-pointer" : "opacity-45 cursor-not-allowed"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!battlePassActive}
                        checked={battlePassActive && battlePassCollected}
                        onChange={(e) => setBattlePassCollected(e.target.checked)}
                        className="rounded border-border text-emerald-500 focus:ring-emerald-500 w-3.5 h-3.5 disabled:opacity-50"
                      />
                      <span
                        className={
                          battlePassActive && battlePassCollected
                            ? "text-emerald-400"
                            : "text-muted-foreground"
                        }
                      >
                        Fully collected
                      </span>
                    </label>
                  </div>
                </div>

                {/* Rewards: header row (title + Collected) over reset info & stepper row */}
                {[
                  {
                    id: "estimated-events-input",
                    title: "Events Estimated Primogems",
                    hint: "In-game timers (ends 03:59 ST)",
                    resetLine: `Patch ends ${resetSchedule.events.nextResetLabel} (${resetSchedule.events.countdownLabel})`,
                    tooltip:
                      "Most limited-time events end at 03:59 AM Server Time; new daily stages unlock at 04:00 AM Server Time. Collected state auto-resets each patch.",
                    value: estimatedEvents,
                    unit: "Primos",
                    step: 100,
                    width: "w-16",
                    collected: eventsCollected,
                    onValue: (n: number) => setEstimatedEvents(n),
                    onCollected: (b: boolean) => setEventsCollected(b),
                  },
                  {
                    id: "estimated-abyss-input",
                    title: "Spiral Abyss / Theater Rewards",
                    hint: `Abyss ${resetSchedule.spiralAbyss.nextResetLabel.split(",")[0]} · Theater ${resetSchedule.imaginariumTheater.nextResetLabel.split(",")[0]}`,
                    resetLine: `Next: ${resetSchedule.abyssOrTheater.nextResetLabel} (${resetSchedule.abyssOrTheater.countdownLabel})`,
                    tooltip: `Spiral Abyss resets on the 16th at 04:00 AM ST (${resetSchedule.spiralAbyss.nextResetLabel}). Imaginarium Theater resets on the 1st at 04:00 AM ST (${resetSchedule.imaginariumTheater.nextResetLabel}).`,
                    value: estimatedAbyss,
                    unit: "Primos",
                    step: 100,
                    width: "w-16",
                    collected: abyssCollected,
                    onValue: (n: number) => setEstimatedAbyss(n),
                    onCollected: (b: boolean) => setAbyssCollected(b),
                  },
                  {
                    id: "stardust-exchange-input",
                    title: "Paimon's Bargains (Stardust)",
                    hint: "5 Fates / month (375 Stardust)",
                    resetLine: `Resets ${resetSchedule.paimonsBargains.nextResetLabel} (${resetSchedule.paimonsBargains.countdownLabel})`,
                    tooltip:
                      "Resets monthly on the 1st at 04:00 AM Server Time (Stardust Fates, Starglitter characters, and weapons).",
                    value: stardustFates,
                    unit: "Fates",
                    step: 5,
                    width: "w-12",
                    collected: stardustCollected,
                    onValue: (n: number) => setStardustFates(n),
                    onCollected: (b: boolean) => setStardustCollected(b),
                  },
                ].map((f) => (
                  <div
                    key={f.id}
                    title={f.tooltip}
                    className={`flex flex-col justify-between gap-2.5 p-3.5 rounded-lg border transition-colors ${
                      f.collected ? "bg-emerald-500/5 border-emerald-500/30" : "bg-muted/30 border-border"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <label htmlFor={f.id} className="text-xs font-semibold text-foreground block">
                          {f.title}
                        </label>
                        <p className={`text-[11px] mt-0.5 ${f.collected ? "text-emerald-400/90" : "text-muted-foreground"}`}>
                          {f.collected ? "Collected — excluded" : f.hint}
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer select-none shrink-0">
                        <input
                          type="checkbox"
                          checked={f.collected}
                          onChange={(e) => f.onCollected(e.target.checked)}
                          className="rounded border-border text-emerald-500 focus:ring-emerald-500 w-3.5 h-3.5"
                        />
                        <span className={f.collected ? "text-emerald-400" : "text-muted-foreground"}>Collected</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className={`text-[10px] flex items-center gap-1 ${f.collected ? "text-emerald-400/80" : "text-gold-500/90"}`}>
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{f.resetLine}</span>
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <AmountStepper
                          id={f.id}
                          value={f.value}
                          step={f.step}
                          disabled={f.collected}
                          widthClass={f.width}
                          onChange={f.onValue}
                        />
                        <span className="text-[11px] text-muted-foreground">{f.unit}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card fantasy>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-gold-500" />
                    Target Savings Forecast
                  </CardTitle>
                  <CardDescription className="text-xs mt-1">
                    Combined savings projected over {daysToTarget} days
                  </CardDescription>
                </div>
                <CalculationDetailsTrigger
                  meta={savingsForecastCalc.meta}
                  explanation={savingsForecastCalc.explanation}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-card border border-border/80">
                  <p className="text-xs text-muted-foreground uppercase font-medium">Daily Income Rate</p>
                  <p className="text-2xl font-bold font-mono text-foreground mt-1">
                    {savings.dailyIncome} <span className="text-xs font-normal text-muted-foreground">Primos/day</span>
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-card border border-border/80">
                  <p className="text-xs text-muted-foreground uppercase font-medium">Projected New Wishes</p>
                  <p className="text-2xl font-bold font-mono text-gold-500 mt-1">
                    +{savings.totalProjectedWishes} <span className="text-xs font-normal text-muted-foreground">Wishes</span>
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-card border border-border/80">
                  <p className="text-xs text-muted-foreground uppercase font-medium">Total At Banner Launch</p>
                  <p className="text-2xl font-bold font-mono text-foreground mt-1">
                    {totalFutureWishes} <span className="text-xs font-normal text-muted-foreground">Wishes</span>
                  </p>
                </div>
              </div>

              <div className={`p-4 rounded-xl border ${futureCanGuarantee ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300" : "bg-amber-500/10 border-amber-500/30 text-amber-300"}`}>
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{futureCanGuarantee ? "Guaranteed Target Feasible!" : "Additional Savings Needed for Worst Case"}</span>
                </div>
                <p className="text-xs mt-1 text-muted-foreground">
                  {futureCanGuarantee
                    ? `Your projected stash (${totalFutureWishes} wishes) exceeds the worst-case guaranteed requirement for C${desiredConstellation} (${wishesToTargetConstellation} wishes).`
                    : `You will have ${totalFutureWishes} wishes vs ${wishesToTargetConstellation} needed for C${desiredConstellation} worst case guarantee (deficit: ${wishesToTargetConstellation - totalFutureWishes} wishes).`}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Wish Log History Tab */}
      {activeTab === "history" && (
        <div className="space-y-6">
          {/* Hidden file input for UIGF / Paimon.moe JSON & CSV bulk import */}
          <input
            ref={wishImportInputRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            onChange={handleImportWishFile}
            className="hidden"
          />

          {/* KPI Summary Row — dynamically synced with active banner filter */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card className="p-4 border-border/70">
              <p className="text-xs text-muted-foreground uppercase">
                {activeFilterStatus ? "Current Banner Pity" : "Total 5★ Pulled"}
              </p>
              {activeFilterStatus ? (
                <>
                  <p className="text-2xl font-bold font-mono text-foreground">{activeFilterStatus.pityText}</p>
                  <p className={`text-[11px] font-semibold mt-0.5 ${activeFilterStatus.statusTone}`}>
                    {activeFilterStatus.statusLabel}
                  </p>
                </>
              ) : (
                <p className="text-2xl font-bold font-mono">{historySummary.total5Stars}</p>
              )}
            </Card>
            <Card className="p-4 border-border/70">
              <p className="text-xs text-muted-foreground uppercase">Average 5★ Pity</p>
              <p className="text-2xl font-bold font-mono text-gold-500">
                {historySummary.total5Stars > 0 ? historySummary.avgPity : "—"}
              </p>
              {activeFilterStatus && (
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {historySummary.total5Stars} 5★ logged
                </p>
              )}
            </Card>
            <Card className="p-4 border-border/70">
              <p className="text-xs text-muted-foreground uppercase">
                {activeFilterStatus?.rateLabel ?? "50/50 Win Rate"}
              </p>
              <p className="text-2xl font-bold font-mono">
                {wishFilterBanner === "STANDARD" || historySummary.winRate === null
                  ? "—"
                  : `${historySummary.winRate}%`}
              </p>
              {historySummary.capturingRadianceCount > 0 && (
                <p className="text-[11px] text-violet-300 mt-0.5">
                  Includes {historySummary.capturingRadianceCount} Capturing Radiance
                </p>
              )}
            </Card>
            <Card className="p-4 border-border/70">
              <p className="text-xs text-muted-foreground uppercase">
                {wishFilterBanner === "WEAPON_EVENT" ? "75/25 Won / Lost" : "50/50 Won / Lost"}
              </p>
              <p className="text-2xl font-bold font-mono">
                {wishFilterBanner === "STANDARD"
                  ? "N/A"
                  : `${historySummary.wonCount} / ${historySummary.lostCount}`}
              </p>
            </Card>
          </div>

          {/* Optimistic Action Toast with One-Click Undo */}
          {wishToast && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200 animate-in fade-in duration-150"
            >
              <span className="font-medium">{wishToast.message}</span>
              <div className="flex items-center gap-2 shrink-0">
                {wishToast.undo && (
                  <button
                    type="button"
                    onClick={async () => {
                      const undoFn = wishToast.undo;
                      setWishToast(null);
                      if (undoFn) await undoFn();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 font-semibold transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWishToast(null)}
                  className="text-emerald-300/70 hover:text-emerald-100 px-1"
                  aria-label="Dismiss notification"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* Log New Local Wish Form (Searchable Combobox + Auto-Inference + Quick-Add) */}
          <Card fantasy>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Plus className="w-4 h-4 text-gold-500" />
                    Log Wish to Local History
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Pick from the local catalog to auto-fill rarity &amp; 50/50 status. Press <kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono">Enter</kbd> to quick-log multiple pulls.
                  </CardDescription>
                </div>
                {newWishBanner === "CHARACTER_EVENT" && nextCharPullGuaranteed && (
                  <Badge variant="gold" className="text-[10px]">
                    Next 5★ Auto-Default: Guaranteed
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddWishRecord} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="space-y-1 sm:col-span-4 lg:col-span-3">
                    <label htmlFor="wish-banner-select" className="text-[11px] font-semibold text-foreground block">
                      Banner
                    </label>
                    <select
                      id="wish-banner-select"
                      value={newWishBanner}
                      onChange={(e) =>
                        handleWishBannerChange(e.target.value as LocalWishHistoryRecord["bannerType"])
                      }
                      className="w-full h-9 rounded-md border border-border bg-background/60 px-2.5 text-xs text-foreground outline-none focus:border-gold-500"
                    >
                      <option value="CHARACTER_EVENT" className="bg-card">Character Event</option>
                      <option value="WEAPON_EVENT" className="bg-card">Weapon Event</option>
                      <option value="STANDARD" className="bg-card">Standard</option>
                      <option value="CHRONICLED" className="bg-card">Chronicled</option>
                    </select>
                  </div>

                  <div className="space-y-1 sm:col-span-8 lg:col-span-6">
                    <label htmlFor="wish-item-name" className="text-[11px] font-semibold text-foreground block">
                      Character / Weapon Name
                    </label>
                    <WishItemCombobox
                      ref={wishNameInputRef}
                      id="wish-item-name"
                      value={newWishName}
                      bannerType={newWishBanner}
                      onChange={setNewWishName}
                      onSelectItem={handleSelectWishCatalogItem}
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-12 lg:col-span-3">
                    <label htmlFor="wish-date-input" className="text-[11px] font-semibold text-foreground block">
                      Date
                    </label>
                    <Input
                      id="wish-date-input"
                      type="date"
                      value={newWishDate}
                      onChange={(e) => setNewWishDate(e.target.value)}
                      className="h-9 text-xs px-2.5"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-foreground">Rarity:</span>
                      <select
                        aria-label="Wish rarity"
                        value={newWishRarity}
                        onChange={(e) => {
                          const r = Number(e.target.value) === 4 ? 4 : 5;
                          setNewWishRarity(r);
                          if (r === 5 && newWishBanner !== "STANDARD") {
                            setNewWishResult(
                              inferDefaultResult(newWishBanner, newWishName, 5, nextCharPullGuaranteed)
                            );
                          }
                        }}
                        className="h-8 rounded-md border border-border bg-background/60 px-2.5 text-xs font-mono text-gold-500 outline-none"
                      >
                        <option value={5} className="bg-card">5★</option>
                        <option value={4} className="bg-card">4★</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label htmlFor="wish-pity-input" className="text-[11px] font-semibold text-foreground">
                        Pity:
                      </label>
                      <AmountStepper
                        id="wish-pity-input"
                        ariaLabel="Wish pity"
                        value={newWishPity}
                        min={1}
                        max={newWishBanner === "WEAPON_EVENT" ? 80 : 90}
                        step={1}
                        widthClass="w-12"
                        onChange={setNewWishPity}
                      />
                    </div>

                    {/* Context-aware Result dropdown: hidden for 4★ and Standard Banner */}
                    {newWishRarity === 5 && newWishBanner !== "STANDARD" && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-foreground">Result:</span>
                        <select
                          aria-label="Wish guarantee result"
                          value={newWishResult}
                          onChange={(e) => setNewWishResult(e.target.value as WishResultType)}
                          className="h-8 rounded-md border border-border bg-background/60 px-2.5 text-xs text-foreground outline-none focus:border-gold-500"
                        >
                          {newWishBanner === "CHARACTER_EVENT" && (
                            <>
                              <option value="won" className="bg-card">Won 50/50</option>
                              <option value="lost" className="bg-card">Lost 50/50</option>
                              <option value="guaranteed" className="bg-card">Guaranteed</option>
                              <option value="capturing_radiance" className="bg-card">Capturing Radiance</option>
                            </>
                          )}
                          {newWishBanner === "WEAPON_EVENT" && (
                            <>
                              <option value="won_75_25" className="bg-card">Won 75/25 (Charted)</option>
                              <option value="other_featured" className="bg-card">Won 75/25 (Other Featured)</option>
                              <option value="lost_75_25" className="bg-card">Lost 75/25 (Standard)</option>
                              <option value="fate_point" className="bg-card">Fate Point Guaranteed</option>
                            </>
                          )}
                          {newWishBanner === "CHRONICLED" && (
                            <>
                              <option value="won" className="bg-card">Won 50/50</option>
                              <option value="lost" className="bg-card">Lost 50/50</option>
                              <option value="fate_point" className="bg-card">Fate Point Guaranteed</option>
                            </>
                          )}
                        </select>
                      </div>
                    )}
                  </div>

                  <Button type="submit" size="sm" className="h-8 px-4 gap-1.5 text-xs shrink-0">
                    <Plus className="w-3.5 h-3.5" />
                    Log Wish
                  </Button>
                </div>
              </form>
              {wishFormError && (
                <p className="text-xs text-destructive mt-2">{wishFormError}</p>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/70 overflow-hidden">
            <div className="px-5 py-3 border-b border-border/60 bg-muted/20 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
                  <History className="w-4 h-4 text-gold-500" />
                  Recent Wish Records
                </h3>
                <Badge variant="outline" className="text-xs font-mono">
                  Local · {displayedWishRecords.length}
                  {displayedWishRecords.length !== filteredWishRecords.length ? ` / ${filteredWishRecords.length}` : ""}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "ALL", label: "All" },
                    { id: "CHARACTER_EVENT", label: "Character" },
                    { id: "WEAPON_EVENT", label: "Weapon" },
                    { id: "STANDARD", label: "Standard" },
                    { id: "CHRONICLED", label: "Chronicled" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setWishFilterBanner(f.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      wishFilterBanner === f.id
                        ? "bg-[#D7B66D] text-[#101B35]"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => wishImportInputRef.current?.click()}
                  className="h-7 px-2.5 text-[11px] gap-1"
                  title="Import UIGF (v2–v4) JSON, Paimon.moe JSON, Backup JSON, or CSV"
                >
                  <Upload className="w-3 h-3" />
                  Import
                </Button>
                {totalWishCount > 0 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleExportWishBackup}
                      className="h-7 px-2.5 text-[11px] gap-1"
                      title="Export local IndexedDB wish log as a JSON backup"
                    >
                      <Download className="w-3 h-3" />
                      Export JSON
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleClearWishHistory}
                      className="h-7 px-2 text-[11px] text-rose-400 border-rose-500/30 hover:bg-rose-500/10"
                    >
                      Clear All
                    </Button>
                  </>
                )}
              </div>
            </div>

            {totalWishCount > 0 && (
              <div className="px-4 py-2 border-b border-border/50 bg-background/30 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground mr-0.5">Rarity:</span>
                  {(
                    [
                      { id: "ALL", label: "All" },
                      { id: 5, label: "5★ Only" },
                      { id: 4, label: "4★ Only" },
                    ] as const
                  ).map((rf) => (
                    <button
                      key={String(rf.id)}
                      type="button"
                      onClick={() => setWishRarityFilter(rf.id)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        wishRarityFilter === rf.id
                          ? rf.id === 5
                            ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                            : rf.id === 4
                              ? "bg-violet-500/20 text-violet-300 border border-violet-500/40"
                              : "bg-[#D7B66D] text-[#101B35]"
                          : "bg-muted/30 text-muted-foreground hover:text-foreground border border-transparent"
                      }`}
                    >
                      {rf.label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={wishSearchQuery}
                    onChange={(e) => setWishSearchQuery(e.target.value)}
                    placeholder="Filter by character or weapon..."
                    aria-label="Filter wish records by name"
                    className="w-full h-7 rounded-md border border-border/70 bg-background/60 pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-gold-500"
                  />
                </div>
              </div>
            )}

            {displayedWishRecords.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-foreground">
                  {totalWishCount === 0
                    ? "No local wish records logged yet"
                    : "No wish records match the current filters"}
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Log pulls above with catalog autocomplete, import a UIGF / Paimon.moe JSON or CSV export, or load sample wishes to preview analytics.
                </p>
                {totalWishCount === 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      type="button"
                      variant="fantasy"
                      size="sm"
                      onClick={() => wishImportInputRef.current?.click()}
                      className="text-xs gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import UIGF / CSV
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => wishPlannerRepo.importSampleWishHistory()}
                      className="text-xs"
                    >
                      Load Sample Wishes
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="divide-y divide-border/50">
                  {paginatedWishRecords.map((item) => {
                    const resultBadge = getWishResultBadge(item);
                    return (
                      <div
                        key={item.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-muted/10 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Badge
                            variant={item.rarity === 5 ? "rarity-5" : "rarity-4"}
                            className="shrink-0 text-[10px] px-1.5 py-0.5"
                          >
                            {item.rarity}★
                          </Badge>
                          <div className="min-w-0 flex flex-col sm:flex-row sm:items-center sm:gap-2">
                            <p className="font-semibold text-xs sm:text-sm text-foreground truncate">
                              {item.itemName}
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {item.bannerType.replace(/_/g, " ")} · {item.timestamp}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                          {resultBadge && (
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${resultBadge.className}`}
                            >
                              {resultBadge.label}
                            </span>
                          )}
                          <span className="font-mono font-semibold text-xs text-foreground whitespace-nowrap min-w-[3.75rem] text-right">
                            Pity {item.pityAtPull}
                          </span>
                          {item.id !== undefined && (
                            <button
                              type="button"
                              aria-label={`Delete ${item.itemName} wish record`}
                              onClick={() => handleDeleteWishOptimistic(item)}
                              className="p-1 rounded text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <Pagination
                  page={safeWishPage}
                  totalPages={wishTotalPages}
                  pageSize={wishPageSize}
                  pageSizes={[15, 25, 50, 100]}
                  totalItems={displayedWishRecords.length}
                  onPageChange={setWishPage}
                  onPageSizeChange={setWishPageSize}
                  className="px-4 py-3 bg-muted/10"
                />
              </>
            )}
          </Card>

          {/* How to Add Your Wish History Guide */}
          <Card className="border-border/70">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-gold-500" />
                    How to Add Your Wish History
                  </CardTitle>
                  <CardDescription className="text-xs mt-0.5">
                    Four ways to log or bulk-import your pulls into local browser storage.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => downloadWishCsvTemplate()}
                    className="h-7 px-2.5 text-[11px] gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    Download CSV Template
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => wishImportInputRef.current?.click()}
                    className="h-7 px-2.5 text-[11px] gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-gold-500" />
                    Import File
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {/* 1. Quick Manual Logging */}
                <div className="rounded-xl border border-border/70 bg-muted/15 p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="gold" className="text-[10px] font-mono px-1.5">1</Badge>
                    <h4 className="text-xs font-semibold text-foreground">
                      Quick Manual Logging
                    </h4>
                  </div>
                  <p className="text-[11px] text-gold-400/90 font-medium">
                    Best for Mobile &amp; Console
                  </p>
                  <ol className="text-xs text-muted-foreground space-y-1.5 list-decimal list-inside leading-relaxed">
                    <li>Select the <strong className="text-foreground/90">Banner</strong> you wished on (Character Event, Weapon, Standard, or Chronicled).</li>
                    <li>Start typing the <strong className="text-foreground/90">Character or Weapon Name</strong> and pick it from the autocomplete list — rarity and 50/50 status will fill in automatically.</li>
                    <li>Enter your <strong className="text-foreground/90">Pity</strong> count and <strong className="text-foreground/90">Date</strong>, then click <strong className="text-foreground/90">+ Log Wish</strong> (or press <kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono">Enter</kbd>).</li>
                  </ol>
                </div>

                {/* 2. Import UIGF JSON */}
                <div className="rounded-xl border border-border/70 bg-muted/15 p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="gold" className="text-[10px] font-mono px-1.5">2</Badge>
                    <h4 className="text-xs font-semibold text-foreground">
                      Import a UIGF JSON File
                    </h4>
                  </div>
                  <p className="text-[11px] text-gold-400/90 font-medium">
                    From Desktop Trackers (Snap Hutao, Starward, Genshin Wish Export, Paimon.moe)
                  </p>
                  <ol className="text-xs text-muted-foreground space-y-1.5 list-decimal list-inside leading-relaxed">
                    <li>Open your desktop tracker and export your wish history in <strong className="text-foreground/90">UIGF (.json)</strong> format.</li>
                    <li>Click <strong className="text-foreground/90">Import</strong> in this app and select your <code className="text-[11px] text-foreground/90">.json</code> file.</li>
                    <li>Your pulls, pity counts, and 50/50 history will populate automatically.</li>
                  </ol>
                </div>

                {/* 3. Bulk Import via CSV */}
                <div className="rounded-xl border border-border/70 bg-muted/15 p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="gold" className="text-[10px] font-mono px-1.5">3</Badge>
                    <h4 className="text-xs font-semibold text-foreground">
                      Bulk Import via CSV
                    </h4>
                  </div>
                  <p className="text-[11px] text-gold-400/90 font-medium">
                    Spreadsheet (Excel / Google Sheets)
                  </p>
                  <ol className="text-xs text-muted-foreground space-y-1.5 list-decimal list-inside leading-relaxed">
                    <li>Click <strong className="text-foreground/90">Download CSV Template</strong> above to get a pre-formatted spreadsheet.</li>
                    <li>Fill in your past pulls using Excel or Google Sheets (keep the header row unchanged).</li>
                    <li>Save as <code className="text-[11px] text-foreground/90">.csv</code>, click <strong className="text-foreground/90">Import</strong>, and upload the file.</li>
                  </ol>
                </div>
              </div>

              {/* 4. Auto-Import from Genshin Impact (PC Only — 100% Local PowerShell Exporter) */}
              <div className="rounded-xl border border-gold-500/25 bg-gold-500/5 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="gold" className="text-[10px] font-mono px-1.5">4</Badge>
                    <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-gold-500" />
                      Auto-Import from Genshin Impact (PC Only)
                    </h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href="/scripts/export-wishes.ps1"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-muted-foreground hover:text-gold-400 underline underline-offset-2 inline-flex items-center gap-1"
                    >
                      Inspect Script
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <ol className="text-xs text-muted-foreground space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>
                    Launch <strong className="text-foreground/90">Genshin Impact</strong> on PC, open the{" "}
                    <strong className="text-foreground/90">Wish</strong> menu, and click{" "}
                    <strong className="text-foreground/90">History</strong> (wait for page 1 to load).
                  </li>
                  <li>
                    Open <strong className="text-foreground/90">Windows PowerShell</strong>, paste the command below, and press{" "}
                    <kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono">Enter</kbd>. It fetches all 4 banners locally, saves a UIGF JSON file to your{" "}
                    <code className="text-[11px] text-foreground/90">Downloads</code> folder, and copies the JSON to your clipboard:
                  </li>
                </ol>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-border/80 bg-[#070d19]/90 p-2.5">
                  <code className="text-[11px] font-mono text-emerald-300 break-all flex-1 select-all">
                    {powershellCommand}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopyPowershellCommand}
                    className="h-7 px-2.5 text-[11px] gap-1.5 shrink-0"
                  >
                    {psCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Command
                      </>
                    )}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <p className="text-[11px] text-muted-foreground">
                    3. Click <strong className="text-foreground/90">Paste Exported JSON</strong> (or upload the saved{" "}
                    <code className="text-[10px] text-foreground/90">genshin-wishes-uigf-*.json</code> file).{" "}
                    <span className="text-emerald-400/90">100% local — your authkey never leaves your PC.</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="fantasy"
                      size="sm"
                      onClick={handlePasteClipboardImport}
                      className="h-7 px-2.5 text-[11px] gap-1.5"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      Paste Exported JSON
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowPasteBox((v) => !v)}
                      className="h-7 px-2.5 text-[11px]"
                    >
                      {showPasteBox ? "Hide Paste Box" : "Manual Paste"}
                    </Button>
                  </div>
                </div>

                {showPasteBox && (
                  <div className="space-y-2 pt-1">
                    <textarea
                      value={pasteImportText}
                      onChange={(e) => setPasteImportText(e.target.value)}
                      rows={4}
                      placeholder='Paste the UIGF JSON copied by PowerShell (e.g. {"info":...,"list":[...]}) or CSV here...'
                      className="w-full rounded-md border border-border bg-background/70 p-2.5 text-xs font-mono text-foreground placeholder:text-muted-foreground outline-none focus:border-gold-500"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setShowPasteBox(false);
                          setPasteImportText("");
                        }}
                        className="h-7 px-2.5 text-[11px]"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="fantasy"
                        size="sm"
                        onClick={handleManualPasteImport}
                        className="h-7 px-3 text-[11px]"
                      >
                        Import Pasted Data
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Local Storage Note */}
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <HardDrive className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    <strong className="text-amber-300">Local Storage Note:</strong> Your wish history is saved locally in your browser (IndexedDB) and never leaves your device. Use the{" "}
                    <strong className="text-foreground/90">Export JSON</strong> backup button occasionally so you don&apos;t lose your records if you clear your browser data.
                  </p>
                </div>
                {totalWishCount > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleExportWishBackup}
                    className="h-7 px-2.5 text-[11px] gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Backup
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}