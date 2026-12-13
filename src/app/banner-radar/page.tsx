"use client";

import * as React from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ElementIcon } from "@/components/ui/element-icon";
import { Input } from "@/components/ui/input";
import {
  Radar, Sparkles, AlertTriangle, ShieldCheck, ExternalLink,
  ChevronLeft, ChevronRight, Info, PlusCircle, CheckCircle2, History,
  TrendingUp, Users, Clock, AlertCircle, Bookmark, Compass, RefreshCw, Image as ImageIcon, Swords, Globe, X
} from "lucide-react";
import {
  BannerPrediction,
  estimateDaysUntilVersionPhase,
} from "@/lib/data/banner-radar-data";
import { getDemoData } from "@/lib/data/demo-provider";
import { localDb } from "@/lib/db/indexed-db";
import { usePlayerProfile, useBannerTracking } from "@/lib/hooks/use-local-player";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import {
  getActiveWishBanners,
  getPastWishBanners,
  getBannerRemainingMs,
  formatBannerCountdown,
} from "@/lib/repositories/WishEventHistoryRepository";
import { SERVER_REGIONS, ServerRegion } from "@/lib/utils/reset-schedule";
import { UIGF_LAUNCHER_ARCHIVE_URL } from "@/lib/repositories/LauncherBackgroundRepository";
import { useHybridBannerRadar } from "@/lib/repositories/BannerRadarRepository";
import { Pagination } from "@/components/ui/pagination";
import { totalAvailableWishes, wishesToTarget } from "@/lib/calculations";

const STATUS_VARIANTS: Record<string, { label: string; color: string; badgeVariant?: string }> = {
  "Officially confirmed": { label: "Official", color: "emerald" },
  "Corroborated": { label: "Corroborated", color: "gold" },
  "Developing": { label: "Developing", color: "blue" },
  "Disputed": { label: "Disputed", color: "amber" },
  "Unverified": { label: "Unverified", color: "stone" },
  "Stale": { label: "Stale", color: "rose" },
};

export default function BannerRadarPage() {
  const demo = React.useMemo(() => getDemoData(), []);
  const { profile: localProfile } = usePlayerProfile();
  const { banners: trackedBanners } = useBannerTracking();
  const profile = localProfile ?? demo.profile;
  const characterEventPity =
    trackedBanners.find((b) => b.bannerType === "CHARACTER_EVENT") ?? demo.characterEventPity;

  // Server region (synced with Dexie savings_assumptions) + 1-minute live clock (zero network polling)
  const [serverRegion, setServerRegion] = React.useState<ServerRegion>("ASIA");
  const [nowTick, setNowTick] = React.useState<number>(() => Date.now());

  React.useEffect(() => {
    let cancelled = false;
    localDb.settings
      .get("savings_assumptions")
      .then((rec) => {
        if (cancelled) return;
        const saved = rec?.value as { serverRegion?: ServerRegion } | undefined;
        if (saved?.serverRegion && saved.serverRegion in SERVER_REGIONS) {
          setServerRegion(saved.serverRegion);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const nowDate = React.useMemo(() => new Date(nowTick), [nowTick]);

  // Tab: Rerun Radar vs Historical Wish Event Data (v1.0–latest)
  const [activeTab, setActiveTab] = React.useState<"radar" | "history">("radar");
  const [radarEntityTab, setRadarEntityTab] = React.useState<"characters" | "weapons">("characters");
  const {
    radar: hybridRadar,
    predictions,
    weaponPredictions,
    historyBanners,
    historySource,
    isRefreshing: radarRefreshing,
    refresh: loadAutomatedRadar,
  } = useHybridBannerRadar(serverRegion);
  const historyLoading = radarRefreshing && historyBanners.length === 0;
  const loadHistory = loadAutomatedRadar;
  const [historySearch, setHistorySearch] = React.useState("");
  const debouncedHistorySearch = useDebouncedValue(historySearch, 150);
  const [historyCategory, setHistoryCategory] = React.useState<string>("All");
  const [historyPage, setHistoryPage] = React.useState(1);
  const [historyPageSize, setHistoryPageSize] = React.useState(12);

  const [activeBgIndex, setActiveBgIndex] = React.useState(0);

  const activeWishBanners = React.useMemo(
    () => getActiveWishBanners(historyBanners, nowDate, serverRegion),
    [historyBanners, nowDate, serverRegion]
  );

  // Exclude currently running banners from Wish Event History until their duration ends
  const pastHistoryBanners = React.useMemo(
    () => getPastWishBanners(historyBanners, nowDate, serverRegion),
    [historyBanners, nowDate, serverRegion]
  );

  // Live active Wish Event banners only (Character, Weapon, Chronicled) with live server-time countdowns
  const wishShowcaseSlides = React.useMemo(() => {
    return activeWishBanners
      .filter((b) => Boolean(b.bannerImage))
      .map((b) => {
        const featuredSummary =
          b.featuredNames && b.featuredNames.length > 0
            ? b.featuredNames.slice(0, 3).join(", ") +
              (b.featuredNames.length > 3 ? ` +${b.featuredNames.length - 3}` : "")
            : b.shortName || b.bannerCategory;
        const remainingMs = getBannerRemainingMs(b, nowDate, serverRegion);
        const countdown = formatBannerCountdown(remainingMs);
        return {
          id: `wish-${b.id}`,
          title: b.title,
          subtitle: featuredSummary,
          badge: b.bannerCategory.replace(" Event", "").replace(" Wish", ""),
          image: b.bannerImage!,
          fallbackImage: b.bannerImageBackup,
          dateLabel: `Ends in ${countdown} (${b.endTime.slice(0, 10)})`,
        };
      });
  }, [activeWishBanners, nowDate, serverRegion]);

  const activeSlide = wishShowcaseSlides[activeBgIndex] ?? wishShowcaseSlides[0] ?? null;

  const latestHistoryVersion = React.useMemo(() => {
    const active = activeWishBanners[0]?.version;
    if (active) return active;
    const latestPast = pastHistoryBanners[0]?.version;
    return latestPast ?? "";
  }, [activeWishBanners, pastHistoryBanners]);

  const latestPastHistoryVersion = pastHistoryBanners[0]?.version ?? "";

  React.useEffect(() => {
    setHistoryPage(1);
  }, [historySearch, historyCategory]);

  // Local-First Player Wish Planning State (never uploaded to community DB)
  const availableWishes = totalAvailableWishes(profile.primogems, profile.intertwinedFates);
  const currentPity = characterEventPity?.currentPity ?? 0;
  const isGuaranteed = characterEventPity?.isGuaranteed ?? false;
  const targetPlanning = React.useMemo(
    () => wishesToTarget(currentPity, isGuaranteed),
    [currentPity, isGuaranteed]
  );

  // Filters
  const [filterVersion, setFilterVersion] = React.useState<string>("all");
  const [filterStatus, setFilterStatus] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState<string>("");

  // "Why this percentage?" modal state
  const [selectedPrediction, setSelectedPrediction] = React.useState<BannerPrediction | null>(null);

  // Community submission modal state
  const [submissionOpen, setSubmissionOpen] = React.useState<boolean>(false);
  const [submissionSuccess, setSubmissionSuccess] = React.useState<boolean>(false);
  const submissionTimerRef = React.useRef<number | null>(null);
  const [submissionData, setSubmissionData] = React.useState({
    characterName: "",
    version: "7.3",
    sourcePlatform: "Reddit",
    sourceUrl: "",
    evidenceNotes: "",
  });

  const closeSubmissionModal = React.useCallback(() => {
    if (submissionTimerRef.current !== null) {
      window.clearTimeout(submissionTimerRef.current);
      submissionTimerRef.current = null;
    }
    setSubmissionOpen(false);
    setSubmissionSuccess(false);
  }, []);

  React.useEffect(() => {
    return () => {
      if (submissionTimerRef.current !== null) {
        window.clearTimeout(submissionTimerRef.current);
      }
    };
  }, []);

  // Escape key close & body scroll lock whenever either modal is open
  const anyModalOpen = Boolean(selectedPrediction) || submissionOpen;
  React.useEffect(() => {
    if (!anyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSelectedPrediction(null);
        closeSubmissionModal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [anyModalOpen, closeSubmissionModal]);

  const versions = React.useMemo(
    () => [
      "all",
      ...Array.from(new Set(predictions.map((p) => p.estimatedVersion))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
    ],
    [predictions]
  );

  const statuses = ["all", "Officially confirmed", "Corroborated", "Developing", "Disputed", "Stale"];

  const filteredPredictions = React.useMemo(
    () =>
      predictions.filter((p) => {
        const matchVer = filterVersion === "all" || p.estimatedVersion === filterVersion;
        const matchStatus = filterStatus === "all" || p.evaluation.status === filterStatus;
        const matchSearch =
          p.characterName.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.characterId.toLowerCase().includes(searchQuery.toLowerCase());
        return matchVer && matchStatus && matchSearch;
      }),
    [predictions, filterVersion, filterStatus, searchQuery]
  );

  const filteredWeaponPredictions = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return weaponPredictions.filter((w) => {
      const matchVer = filterVersion === "all" || w.estimatedVersion === filterVersion;
      const matchSearch =
        !q ||
        w.weaponName.toLowerCase().includes(q) ||
        w.weaponType.toLowerCase().includes(q) ||
        (w.secondaryStatType?.toLowerCase().includes(q) ?? false);
      return matchVer && matchSearch;
    });
  }, [weaponPredictions, filterVersion, searchQuery]);

  const lastSyncedLabel = React.useMemo(() => {
    if (!hybridRadar.generatedAt) return null;
    const parsed = Date.parse(hybridRadar.generatedAt);
    if (Number.isNaN(parsed)) return hybridRadar.generatedAt.slice(0, 10);
    return new Date(parsed).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [hybridRadar.generatedAt]);

  const filteredHistory = React.useMemo(() => {
    const q = debouncedHistorySearch.trim().toLowerCase();
    return pastHistoryBanners.filter((b) => {
      const matchCat = historyCategory === "All" || b.bannerCategory === historyCategory;
      const matchQuery =
        !q ||
        b.title.toLowerCase().includes(q) ||
        b.version.toLowerCase().includes(q) ||
        (b.shortName?.toLowerCase().includes(q) ?? false) ||
        (b.featuredNames?.some((n) => n.toLowerCase().includes(q)) ?? false) ||
        (b.featuredFourStarNames?.some((n) => n.toLowerCase().includes(q)) ?? false);
      return matchCat && matchQuery;
    });
  }, [pastHistoryBanners, historyCategory, debouncedHistorySearch]);

  const historyTotalPages = Math.max(1, Math.ceil(filteredHistory.length / historyPageSize));
  const pagedHistory = React.useMemo(
    () =>
      filteredHistory.slice(
        (historyPage - 1) * historyPageSize,
        historyPage * historyPageSize
      ),
    [filteredHistory, historyPage, historyPageSize]
  );

  function handleSubmittal(e: React.FormEvent) {
    e.preventDefault();
    setSubmissionSuccess(true);
    setSubmissionData({
      characterName: "",
      version: "7.3",
      sourcePlatform: "Reddit",
      sourceUrl: "",
      evidenceNotes: "",
    });
    if (submissionTimerRef.current !== null) {
      window.clearTimeout(submissionTimerRef.current);
    }
    submissionTimerRef.current = window.setTimeout(() => {
      submissionTimerRef.current = null;
      setSubmissionSuccess(false);
      setSubmissionOpen(false);
    }, 2000);
  }

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border/60">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            Community Banner Radar
            <span className="text-xs font-mono font-normal px-2 py-0.5 rounded bg-gold-500/15 text-gold-600 dark:text-gold-400 border border-gold-500/30">
              Heuristic Engine
            </span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Transparent probability-of-truth estimates for upcoming character banners and reruns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/40 border border-border/60 rounded-lg px-2 py-1">
            <Globe className="w-3.5 h-3.5 text-gold-500" />
            <select
              aria-label="Server region timezone"
              value={serverRegion}
              onChange={(e) => setServerRegion(e.target.value as ServerRegion)}
              className="bg-transparent text-xs font-medium text-foreground outline-none cursor-pointer"
            >
              {(Object.keys(SERVER_REGIONS) as ServerRegion[]).map((key) => (
                <option key={key} value={key} className="bg-card text-foreground">
                  {SERVER_REGIONS[key].label}
                </option>
              ))}
            </select>
          </label>
          <Button
            variant="outline-gold"
            size="sm"
            onClick={() => setSubmissionOpen(true)}
            className="text-xs gap-1.5"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Submit Evidence Link
          </Button>
        </div>
      </div>

      {/* Personal Player Planning Integration Bar (Local-First: strictly private) */}
      <Card className="p-4 border-gold-500/30 bg-gradient-to-r from-gold-500/5 via-card to-card">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-gold-500/10 text-gold-500">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs uppercase font-semibold text-gold-600 dark:text-gold-400">
                Personal Wish Planning (Local Private Data)
              </p>
              <p className="text-sm text-foreground">
                <span className="font-mono font-bold">{availableWishes} Total Wishes</span> ({profile.primogems.toLocaleString()} Primos + {profile.intertwinedFates} Fates) · Current Pity: <span className="font-mono font-bold">{currentPity}/90</span> {isGuaranteed ? "(Guaranteed)" : "(50/50)"}
              </p>
            </div>
          </div>
          <div className="text-xs text-muted-foreground flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Private client-side integration — personal stats are never uploaded to community tables.</span>
          </div>
        </div>
      </Card>

      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 p-1 bg-muted/40 rounded-lg border border-border/60 w-fit">
          <button
            onClick={() => setActiveTab("radar")}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === "radar"
                ? "bg-gold-500/20 text-gold-600 dark:text-gold-400"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Radar className="w-3.5 h-3.5" />
            Rerun Radar
          </button>
          <button
            onClick={() => setActiveTab("history")}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 ${
              activeTab === "history"
                ? "bg-gold-500/20 text-gold-600 dark:text-gold-400"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Wish Event History
          </button>
        </div>

        {activeTab === "radar" && (
          <div className="flex flex-wrap items-center gap-2">
            {lastSyncedLabel && (
              <span className="text-[11px] text-muted-foreground font-mono">
                Last synced: {lastSyncedLabel}
              </span>
            )}
            <Badge variant="outline" className="text-[10px] font-mono">
              {hybridRadar.mode === "hybrid"
                ? `Auto-Radar · ${hybridRadar.feedOrigin === "remote" ? "Live GitHub" : "Hybrid"}`
                : hybridRadar.mode === "drought-only"
                  ? "Auto-Radar · Drought Engine"
                  : hybridRadar.mode === "feed-only"
                    ? "Auto-Radar · Feed"
                    : "Baseline Predictions"}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadAutomatedRadar(true)}
              disabled={radarRefreshing}
              className="text-xs gap-1.5 h-8"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${radarRefreshing ? "animate-spin" : ""}`} />
              Refresh Radar
            </Button>
          </div>
        )}

        {activeTab === "history" && (
          <div className="flex flex-wrap items-center gap-2">
            {lastSyncedLabel && (
              <span className="text-[11px] text-muted-foreground font-mono">
                Last synced: {lastSyncedLabel}
              </span>
            )}
            <Badge variant="outline" className="text-[10px] font-mono">
              {historySource === "radar-feed"
                ? `Unified Feed${latestPastHistoryVersion ? ` · v1.0–v${latestPastHistoryVersion}` : ""}`
                : historySource === "paimon-moe"
                  ? `paimon.moe Live${latestPastHistoryVersion ? ` · v1.0–v${latestPastHistoryVersion}` : ""}`
                  : historySource === "github"
                    ? "GitHub Archive"
                    : historySource === "cache"
                      ? `Cached${latestPastHistoryVersion ? ` · v1.0–v${latestPastHistoryVersion}` : ""}`
                      : "Not Loaded"}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadHistory(true)}
              disabled={historyLoading}
              className="text-xs gap-1.5 h-8"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? "animate-spin" : ""}`} />
              Sync Banner Data
            </Button>
          </div>
        )}
      </div>

      {activeTab === "radar" && (
      <>
      {/* Official Current Wish Banners Showcase (Wish Banners only — excludes quest/area promos) */}
      {activeSlide && (
        <Card fantasy className="overflow-hidden border-gold-500/30">
          <div className="px-4 py-2.5 border-b border-border/60 bg-muted/20 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ImageIcon className="w-4 h-4 text-gold-500 shrink-0" />
              <h3 className="text-xs sm:text-sm font-semibold text-foreground truncate">
                Current Official Wish Banners
              </h3>
              <Badge variant="gold" className="text-[10px] font-mono shrink-0">
                {latestHistoryVersion ? `v${latestHistoryVersion} · Live` : "hk4e_global · Live"}
              </Badge>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <a
                href={UIGF_LAUNCHER_ARCHIVE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-gold-500 hover:underline font-medium"
              >
                UIGF Archive
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Full 16:9 Official Wish Banner Viewer */}
            <div className="lg:col-span-8 relative bg-black/50 group">
              <div className="aspect-video w-full overflow-hidden flex items-center justify-center">
                <img
                  key={activeSlide.id}
                  src={activeSlide.image}
                  alt={activeSlide.title}
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (activeSlide.fallbackImage && img.src !== activeSlide.fallbackImage) {
                      img.src = activeSlide.fallbackImage;
                    }
                  }}
                  className="w-full h-full object-contain bg-[#0c1324]"
                />
              </div>

              {wishShowcaseSlides.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous wish banner"
                    onClick={() =>
                      setActiveBgIndex(
                        (prev) => (prev - 1 + wishShowcaseSlides.length) % wishShowcaseSlides.length
                      )
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/15 flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next wish banner"
                    onClick={() =>
                      setActiveBgIndex((prev) => (prev + 1) % wishShowcaseSlides.length)
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/15 flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}

              <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-black/70 border border-white/15 text-[10px] font-mono text-white">
                  {activeBgIndex + 1} / {wishShowcaseSlides.length}
                </span>
                <a
                  href={activeSlide.image}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-0.5 rounded bg-black/70 hover:bg-black/90 border border-white/15 text-[10px] text-gold-400 inline-flex items-center gap-1 transition-colors"
                >
                  Full Art
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </div>

            {/* Active Wish Banners Rail */}
            <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-border/60 bg-card/50 p-3 flex flex-col justify-between gap-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2 max-h-[360px] overflow-y-auto pr-0.5">
                {wishShowcaseSlides.map((slide, idx) => {
                  const isActive = idx === activeBgIndex;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setActiveBgIndex(idx)}
                      className={`text-left p-2 rounded-lg border transition-all flex items-center gap-2.5 ${
                        isActive
                          ? "border-gold-500/70 bg-gold-500/10"
                          : "border-border/60 bg-muted/20 hover:border-border"
                      }`}
                    >
                      <div className="w-20 aspect-video rounded overflow-hidden bg-black/40 shrink-0 border border-border/50">
                        <img
                          src={slide.image}
                          alt={slide.title}
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (slide.fallbackImage && img.src !== slide.fallbackImage) {
                              img.src = slide.fallbackImage;
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {slide.title}
                          </span>
                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded shrink-0 bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            {slide.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                          {slide.subtitle}
                        </p>
                        <p className="text-[10px] text-gold-500/90 font-mono truncate">
                          {slide.dateLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <p className="text-[10px] text-muted-foreground border-t border-border/50 pt-2 leading-relaxed">
                Filtered to active Wish Banners only — Archon Quest and area event promos are excluded.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Filters Bar + Characters / Weapons Radar Toggle */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap gap-2 items-center">
          {/* Characters | Weapons Segmented Toggle */}
          <div className="flex gap-1 p-0.5 bg-muted/40 rounded-md border border-border/60">
            <button
              type="button"
              onClick={() => setRadarEntityTab("characters")}
              className={`text-xs px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1.5 ${
                radarEntityTab === "characters"
                  ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Users className="w-3 h-3" />
              Characters ({predictions.length})
            </button>
            <button
              type="button"
              onClick={() => setRadarEntityTab("weapons")}
              className={`text-xs px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1.5 ${
                radarEntityTab === "weapons"
                  ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Swords className="w-3 h-3" />
              Weapons ({weaponPredictions.length})
            </button>
          </div>

          <Input
            placeholder={radarEntityTab === "weapons" ? "Filter by weapon..." : "Filter by character..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-8 text-xs sm:w-48"
          />

          {/* Version Filter */}
          <div className="flex gap-1 p-0.5 bg-muted/40 rounded-md border border-border/60">
            {versions.map((v) => (
              <button
                key={v}
                onClick={() => setFilterVersion(v)}
                className={`text-xs px-2.5 py-1 rounded transition-colors ${filterVersion === v
                    ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                {v === "all" ? "All Versions" : `v${v}`}
              </button>
            ))}
          </div>

          {/* Status Filter (Characters tab) */}
          {radarEntityTab === "characters" && (
            <div className="flex gap-1 p-0.5 bg-muted/40 rounded-md border border-border/60">
              {statuses.map((s) => (
                <button
                  key={s}
                  onClick={() => setFilterStatus(s)}
                  className={`text-xs px-2.5 py-1 rounded transition-colors ${filterStatus === s
                      ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                    }`}
                >
                  {s === "all" ? "All Statuses" : s}
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="text-xs text-muted-foreground font-mono">
          Showing {radarEntityTab === "weapons" ? filteredWeaponPredictions.length : filteredPredictions.length} prediction(s)
        </p>
      </div>

      {/* Weapon Rerun Drought Grid */}
      {radarEntityTab === "weapons" ? (
        filteredWeaponPredictions.length === 0 ? (
          <Card className="p-8 text-center border-dashed border-border">
            <p className="text-sm font-medium text-foreground">No limited 5★ weapon drought predictions match your filter.</p>
            <p className="text-xs text-muted-foreground mt-1">
              Standard-pool 5★ weapons and currently running Weapon Event weapons are automatically excluded.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredWeaponPredictions.map((wp) => {
              const tierLabel =
                wp.isOfficial || wp.tier === "official"
                  ? "Official"
                  : wp.tier === "first-rerun"
                    ? "First Rerun Window"
                    : wp.tier === "chronicled"
                      ? "Chronicled Drought"
                      : "Overdue Rerun";
              return (
                <Card
                  key={wp.id}
                  className={`border-border/70 overflow-hidden flex flex-col justify-between transition-all hover:border-gold-500/40 ${
                    wp.isOfficial ? "ring-1 ring-emerald-500/30 bg-emerald-500/5" : ""
                  }`}
                >
                  <div className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="rarity-5" className="text-xs">
                        {"★".repeat(wp.rarity)}
                      </Badge>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-muted/60 border border-border/60 text-foreground font-semibold">
                          v{wp.estimatedVersion} Phase {wp.estimatedPhase}
                        </span>
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded border ${
                            wp.isOfficial || wp.tier === "official"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                              : wp.tier === "first-rerun"
                                ? "bg-gold-500/15 text-gold-600 dark:text-gold-400 border-gold-500/30"
                                : wp.tier === "chronicled"
                                  ? "bg-violet-500/15 text-violet-400 border-violet-500/30"
                                  : "bg-blue-500/15 text-blue-400 border-blue-500/30"
                          }`}
                        >
                          {tierLabel}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gold-500/10 border border-gold-500/30 flex items-center justify-center shrink-0 text-gold-400">
                        <Swords className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-foreground leading-tight truncate">
                          {wp.weaponName}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {wp.weaponType}
                          {wp.secondaryStatType ? ` · ${wp.secondaryStatType}` : ""}
                          {" · "}
                          {wp.bannerType === "CHRONICLED_WISH" ? "Chronicled Wish" : "Weapon Event"}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">
                          {wp.isOfficial || wp.tier === "official" ? "Official Confirmation" : "Rerun Likelihood"}
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            wp.isOfficial || wp.tier === "official"
                              ? "text-emerald-500 dark:text-emerald-400"
                              : "text-gold-500"
                          }`}
                        >
                          {wp.probabilityPercentage}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-muted/60 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            wp.isOfficial || wp.tier === "official"
                              ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                              : "bg-gradient-to-r from-amber-500 to-gold-400"
                          }`}
                          style={{ width: `${wp.probabilityPercentage}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] bg-muted/20 rounded-lg p-2.5 border border-border/50">
                      <div>
                        <span className="text-muted-foreground block text-[10px]">Last Seen</span>
                        <span className="font-mono font-semibold text-foreground">
                          {wp.droughtStats.runCount === 0
                            ? "New Debut"
                            : `v${wp.droughtStats.lastVersion}`}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px]">
                          {wp.droughtStats.runCount === 0 ? "Release" : "Drought"}
                        </span>
                        <span className="font-mono font-semibold text-foreground">
                          {wp.droughtStats.runCount === 0
                            ? `v${wp.estimatedVersion} P${wp.estimatedPhase}`
                            : `~${Math.round(wp.droughtStats.patchesSinceLastRun)}p (${wp.droughtStats.daysSinceLastRun}d)`}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px]">Total Runs</span>
                        <span className="font-mono font-semibold text-foreground">
                          {wp.droughtStats.runCount === 0 ? "Debut" : wp.droughtStats.runCount}
                        </span>
                      </div>
                    </div>

                    {wp.officialUrl && (
                      <a
                        href={wp.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:underline"
                      >
                        {wp.officialUrl.includes("hoyolab.com")
                          ? "Official HoYoLAB Notice"
                          : "Official HoYoverse Notice"}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : (
      /* Predictions Grid */
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredPredictions.map((pred) => {
          const evalRes = pred.evaluation;
          const statusMeta = STATUS_VARIANTS[evalRes.status] ?? { label: evalRes.status, color: "stone" };
          const canAfford = availableWishes >= targetPlanning.wishesToGuaranteedTarget;

          return (
            <Card
              key={pred.id}
              className={`border-border/70 overflow-hidden flex flex-col justify-between transition-all hover:border-gold-500/40 ${evalRes.isOfficiallyConfirmed ? "ring-1 ring-emerald-500/30 bg-emerald-500/5" : ""
                }`}
            >
              <div className="p-4 space-y-3">
                {/* Top Badge Line */}
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={pred.rarity === 5 ? "rarity-5" : "rarity-4"} className="text-xs">
                    {"★".repeat(pred.rarity)}
                  </Badge>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-muted/60 border border-border/60 text-foreground font-semibold">
                      v{pred.estimatedVersion} Phase {pred.estimatedPhase}
                    </span>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded border ${evalRes.isOfficiallyConfirmed
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                          : evalRes.status === "Corroborated"
                            ? "bg-gold-500/15 text-gold-600 dark:text-gold-400 border-gold-500/30"
                            : evalRes.status === "Disputed"
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                              : "bg-muted/50 text-muted-foreground border-border/60"
                        }`}
                    >
                      {evalRes.status}
                    </span>
                  </div>
                </div>

                {/* Character Name & Rerun Flag */}
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-lg text-foreground leading-tight flex items-center gap-2">
                      <span>{pred.characterName}</span>
                      <ElementIcon element={pred.element} size="sm" />
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {pred.element} · {pred.weaponType} · {pred.isRerun ? "Estimated Rerun" : "New Character Debut"}
                    </p>
                  </div>

                  {/* Probability Ring / Badge */}
                  <div className="text-right">
                    <div className="flex items-baseline justify-end gap-1">
                      <span className="text-2xl font-black font-mono text-gold-600 dark:text-gold-400">
                        {evalRes.isOfficiallyConfirmed ? "100%" : `${evalRes.probabilityPercentage}%`}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground uppercase font-medium">
                      {evalRes.confidenceLevel}
                    </p>
                  </div>
                </div>

                {/* Probability Bar */}
                <div className="space-y-1">
                  <div className="h-2 w-full rounded-full bg-muted/60 overflow-hidden">
                    <div
                      className={`h-full transition-all rounded-full ${evalRes.isOfficiallyConfirmed
                          ? "bg-emerald-500"
                          : evalRes.probabilityPercentage >= 75
                            ? "bg-gold-500"
                            : evalRes.probabilityPercentage >= 50
                              ? "bg-blue-500"
                              : "bg-stone-500"
                        }`}
                      style={{ width: `${evalRes.probabilityPercentage}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      {pred.droughtStats
                        ? `Last run: v${pred.droughtStats.lastVersion} (~${Math.round(pred.droughtStats.patchesSinceLastRun)} patches ago)`
                        : `${evalRes.independentSourceCount} independent source(s)`}
                    </span>
                    {evalRes.contradictingEvidenceCount > 0 ? (
                      <span className="text-amber-500 font-medium">
                        {evalRes.contradictingEvidenceCount} conflicting report(s)
                      </span>
                    ) : pred.automationSource === "drought-engine" || pred.automationSource === "automated-feed" ? (
                      <span className="text-[10px] font-mono text-gold-500/90">
                        {pred.bannerType === "CHRONICLED_WISH" ? "Chronicled Due" : "Auto-Drought"}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Personal Player Planning Integration Callout */}
                <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60 space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Player Target Assessment:</span>
                    <span className={canAfford ? "text-emerald-500 font-semibold" : "text-amber-500 font-semibold"}>
                      {canAfford ? "Guarantee Ready" : `Need ~${Math.max(0, targetPlanning.wishesToGuaranteedTarget - availableWishes)} more wishes`}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {(() => {
                      const days = estimateDaysUntilVersionPhase(pred.estimatedVersion, pred.estimatedPhase);
                      return days === 0
                        ? `Live now in v${pred.estimatedVersion} Phase ${pred.estimatedPhase}.`
                        : `Estimated v${pred.estimatedVersion} Phase ${pred.estimatedPhase} gives ~${days} days to save.`;
                    })()}
                  </p>
                </div>
              </div>

              {/* Card Footer: "Why this percentage?" Trigger */}
              <div className="p-3 border-t border-border/60 bg-muted/20 flex items-center justify-between">
                <button
                  onClick={() => setSelectedPrediction(pred)}
                  className="text-xs text-gold-600 dark:text-gold-400 hover:underline flex items-center gap-1 font-medium"
                >
                  <Info className="w-3.5 h-3.5" />
                  Why this percentage?
                </button>

                <span className="text-[10px] text-muted-foreground font-mono">
                  {pred.evidence.length} evidence citation(s)
                </span>
              </div>
            </Card>
          );
        })}
      </div>
      )}
      </>
      )}

      {/* Wish Event History Tab (Masterain98/Genshin-Wish-Event-History-Data) */}
      {activeTab === "history" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex flex-wrap gap-2 items-center">
              <Input
                placeholder="Search banner, character, or version (e.g. 7.1, Linnea)..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="h-8 text-xs sm:w-72"
              />
              <div className="flex flex-wrap gap-1 p-0.5 bg-muted/40 rounded-md border border-border/60">
                {["All", "Character Event", "Weapon Event", "Chronicled Wish"].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setHistoryCategory(cat)}
                    className={`text-xs px-2.5 py-1 rounded transition-colors ${
                      historyCategory === cat
                        ? "bg-gold-500/20 text-gold-600 dark:text-gold-400 font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted-foreground font-mono">
              {filteredHistory.length} historical banner(s)
            </p>
          </div>

          {historyLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-56 animate-pulse rounded-xl bg-muted/40 border border-border/50" />
              ))}
            </div>
          ) : pagedHistory.length === 0 ? (
            <Card className="p-8 text-center border-dashed border-border">
              <p className="text-sm font-medium text-foreground">No banner history records match your filters.</p>
              <p className="text-xs text-muted-foreground mt-1">
                Click &ldquo;Sync Banner Data&rdquo; to fetch the latest wish event history (v1.0 through latest patch).
              </p>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {pagedHistory.map((b) => (
                  <Card key={b.id} className="border-border/70 overflow-hidden flex flex-col justify-between">
                    {b.bannerImage && (
                      <div className="h-36 w-full bg-muted/30 overflow-hidden border-b border-border/50">
                        <img
                          src={b.bannerImage}
                          alt={b.title}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (b.bannerImageBackup && img.src !== b.bannerImageBackup) {
                              img.src = b.bannerImageBackup;
                            } else {
                              img.style.display = "none";
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="gold" className="text-[10px] font-mono">
                          v{b.version}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {b.bannerCategory}
                        </Badge>
                      </div>
                      <h3 className="font-bold text-base text-foreground leading-snug">
                        {b.title}
                      </h3>
                      <p className="text-xs text-muted-foreground font-mono">
                        {b.startTime.slice(0, 10)} → {b.endTime.slice(0, 10)}
                      </p>
                      <div className="pt-1 space-y-1 text-xs text-muted-foreground">
                        {b.featuredNames && b.featuredNames.length > 0 ? (
                          <p className="text-foreground/90 truncate" title={b.featuredNames.join(", ")}>
                            <span className="text-gold-500 font-semibold">5★</span>{" "}
                            {b.featuredNames.slice(0, 3).join(", ")}
                            {b.featuredNames.length > 3 ? ` +${b.featuredNames.length - 3}` : ""}
                          </p>
                        ) : (
                          <span>{b.featuredFiveStars.length}× 5★ Featured</span>
                        )}
                        <p className="text-[11px] text-muted-foreground">
                          {b.featuredFiveStars.length}× 5★ · {b.featuredFourStars.length}× 4★ Featured
                        </p>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
              <Pagination
                page={historyPage}
                totalPages={historyTotalPages}
                pageSize={historyPageSize}
                totalItems={filteredHistory.length}
                onPageChange={setHistoryPage}
                onPageSizeChange={setHistoryPageSize}
              />
            </>
          )}
        </div>
      )}

      {/* "Why this percentage?" Explanation Modal */}
      {selectedPrediction && (
        <div
          className="!mt-0 fixed inset-x-0 bottom-0 top-14 lg:left-64 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPrediction(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedPrediction.characterName} score breakdown`}
            className="genshin-modal max-w-2xl w-full max-h-full flex flex-col rounded-xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b border-border/60 bg-muted/20">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg sm:text-xl font-bold text-foreground truncate">
                    {selectedPrediction.characterName} (v{selectedPrediction.estimatedVersion})
                  </h3>
                  <Badge variant={selectedPrediction.evaluation.isOfficiallyConfirmed ? "default" : "gold"}>
                    {selectedPrediction.evaluation.isOfficiallyConfirmed
                      ? "100% Official"
                      : `${selectedPrediction.evaluation.probabilityPercentage}% Estimated`}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Transparent 5-Factor Heuristic Engine Score Breakdown
                </p>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Close"
                onClick={() => setSelectedPrediction(null)}
                className="h-8 w-8 p-0 shrink-0"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5">
              {/* Explanation Summary */}
              <div className="p-3.5 rounded-lg bg-gold-500/10 border border-gold-500/20 text-xs text-foreground leading-relaxed">
                <p className="font-semibold text-gold-700 dark:text-gold-300 mb-1 flex items-center gap-1.5">
                  <Info className="w-4 h-4 shrink-0" />
                  Algorithm Assessment:
                </p>
                {selectedPrediction.evaluation.summaryExplanation}
              </div>

              {/* 5-Factor Score Breakdown */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold text-foreground">5-Factor Weight Breakdown:</h4>

                {[
                  {
                    name: "Historical Source Accuracy (30%)",
                    factor: selectedPrediction.evaluation.breakdown.historicalSourceAccuracy,
                  },
                  {
                    name: "Independent Source Agreement (25%)",
                    factor: selectedPrediction.evaluation.breakdown.independentSourceAgreement,
                  },
                  {
                    name: "Evidence Credibility (20%)",
                    factor: selectedPrediction.evaluation.breakdown.evidenceCredibility,
                  },
                  {
                    name: "Evidence Freshness (15%)",
                    factor: selectedPrediction.evaluation.breakdown.evidenceFreshness,
                  },
                  {
                    name: "Consistency & Lack of Contradiction (10%)",
                    factor: selectedPrediction.evaluation.breakdown.consistencyWithOtherEvidence,
                  },
                ].map(({ name, factor }) => (
                  <div key={name} className="p-3 rounded-lg border border-border/60 bg-muted/20 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground">{name}</span>
                      <span className="font-mono font-bold text-gold-600 dark:text-gold-400 shrink-0">
                        +{factor.weightedScore}% (raw: {factor.rawScore}%)
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{factor.explanation}</p>
                  </div>
                ))}
              </div>

              {/* Evidence Citation List */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold text-foreground">Attributed Primary Evidence:</h4>
                <div className="space-y-2">
                  {selectedPrediction.evidence.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-lg border border-border/60 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-foreground">{ev.source.name}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {ev.source.platform}
                          </Badge>
                          <Badge variant={ev.stance === "Contradicts" ? "destructive" : "default"} className="text-[10px]">
                            {ev.stance}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground mt-0.5">
                          Claim: {ev.claimType} · Historical Accuracy: {Math.round(ev.source.historicalAccuracy * 100)}%
                        </p>
                      </div>

                      <a
                        href={ev.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-gold-600 dark:text-gold-400 hover:underline shrink-0"
                      >
                        Original Post <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Community Evidence Link Submission Modal */}
      {submissionOpen && (
        <div
          className="!mt-0 fixed inset-x-0 bottom-0 top-14 lg:left-64 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSubmissionModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Submit Banner Prediction Evidence"
            className="genshin-modal max-w-md w-full max-h-full flex flex-col rounded-xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-border/60 bg-muted/20">
              <h3 className="font-bold text-sm sm:text-base text-foreground flex items-center gap-2">
                <PlusCircle className="w-4 h-4 text-gold-500 shrink-0" />
                Submit Banner Prediction Evidence
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Close"
                onClick={closeSubmissionModal}
                className="h-8 w-8 p-0 shrink-0"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Scrollable Form Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5">
              {submissionSuccess ? (
                <div className="p-4 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>Evidence submitted to the community verification queue!</span>
                </div>
              ) : (
                <form onSubmit={handleSubmittal} className="space-y-3.5 text-xs">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase block">
                      Character or Weapon
                    </label>
                    <Input
                      required
                      placeholder="e.g. Anastasya, Danica, Staff of Homa"
                      value={submissionData.characterName}
                      onChange={(e) => setSubmissionData({ ...submissionData, characterName: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground uppercase block">
                        Estimated Version
                      </label>
                      <Input
                        required
                        placeholder="e.g. 7.3"
                        value={submissionData.version}
                        onChange={(e) => setSubmissionData({ ...submissionData, version: e.target.value })}
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground uppercase block">
                        Source Platform
                      </label>
                      <select
                        className="w-full h-9 px-2.5 rounded-md border border-border bg-background/60 text-xs text-foreground outline-none focus:border-gold-500"
                        value={submissionData.sourcePlatform}
                        onChange={(e) => setSubmissionData({ ...submissionData, sourcePlatform: e.target.value })}
                      >
                        <option value="Official" className="bg-card">Official (HoYoLAB / HoYoverse)</option>
                        <option value="Reddit" className="bg-card">Reddit</option>
                        <option value="Discord" className="bg-card">Discord</option>
                        <option value="X" className="bg-card">X (Twitter)</option>
                        <option value="Bilibili" className="bg-card">Bilibili</option>
                        <option value="YouTube" className="bg-card">YouTube</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase block">
                      Original Post URL
                    </label>
                    <Input
                      required
                      type="url"
                      placeholder="https://www.hoyolab.com/article/..."
                      value={submissionData.sourceUrl}
                      onChange={(e) => setSubmissionData({ ...submissionData, sourceUrl: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase block">
                      Evidence Summary &amp; Attribution
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Describe datamined files, official notice details, or livestream timestamps..."
                      value={submissionData.evidenceNotes}
                      onChange={(e) => setSubmissionData({ ...submissionData, evidenceNotes: e.target.value })}
                      className="w-full p-2.5 rounded-md border border-border bg-background/60 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-gold-500"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={closeSubmissionModal}
                      className="text-xs h-8 px-3"
                    >
                      Cancel
                    </Button>
                    <Button type="submit" variant="fantasy" size="sm" className="text-xs h-8 px-4">
                      Submit for Verification
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
