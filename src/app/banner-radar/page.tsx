"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { getCharacterPortrait } from "@/lib/data/character-portraits";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ElementIcon } from "@/components/ui/element-icon";
import { PrimogemIcon, IntertwinedFateIcon } from "@/components/ui/primogem-icon";
import { Input } from "@/components/ui/input";
import {
  Radar, Sparkles, AlertTriangle, ShieldCheck, ExternalLink,
  ChevronLeft, ChevronRight, Info, PlusCircle, CheckCircle2, History,
  TrendingUp, Users, Clock, AlertCircle, Bookmark, Compass, RefreshCw, Image as ImageIcon
} from "lucide-react";
import {
  BannerPrediction,
  estimateDaysUntilVersionPhase,
} from "@/lib/data/banner-radar-data";
import { getDemoData } from "@/lib/data/demo-provider";
import { usePlayerProfile, useBannerTracking } from "@/lib/hooks/use-local-player";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import {
  getActiveWishBanners,
  getPastWishBanners,
} from "@/lib/repositories/WishEventHistoryRepository";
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

  // Tab: Rerun Radar vs Historical Wish Event Data (paimon.moe v1.0–latest)
  const [activeTab, setActiveTab] = React.useState<"radar" | "history">("radar");
  const {
    radar: hybridRadar,
    predictions,
    historyBanners,
    historySource,
    isRefreshing: radarRefreshing,
    lastRefreshedAt,
    refreshError,
    refresh: loadAutomatedRadar,
  } = useHybridBannerRadar();
  const historyLoading = radarRefreshing && historyBanners.length === 0;
  const loadHistory = loadAutomatedRadar;
  const [historySearch, setHistorySearch] = React.useState("");
  const debouncedHistorySearch = useDebouncedValue(historySearch, 150);
  const [historyCategory, setHistoryCategory] = React.useState<string>("All");
  const [historyPage, setHistoryPage] = React.useState(1);
  const [historyPageSize, setHistoryPageSize] = React.useState(12);

  const [activeBgIndex, setActiveBgIndex] = React.useState(0);

  const activeWishBanners = React.useMemo(
    () => getActiveWishBanners(historyBanners),
    [historyBanners]
  );

  // Exclude currently running banners from Wish Event History until their duration ends
  const pastHistoryBanners = React.useMemo(
    () => getPastWishBanners(historyBanners),
    [historyBanners]
  );

  // Live active Wish Event banners only (Character, Weapon, Chronicled)
  const wishShowcaseSlides = React.useMemo(() => {
    return activeWishBanners
      .filter((b) => Boolean(b.bannerImage))
      .map((b) => {
        const featuredSummary =
          b.featuredNames && b.featuredNames.length > 0
            ? b.featuredNames.slice(0, 3).join(", ") +
              (b.featuredNames.length > 3 ? ` +${b.featuredNames.length - 3}` : "")
            : b.shortName || b.bannerCategory;
        return {
          id: `wish-${b.id}`,
          title: b.title,
          subtitle: featuredSummary,
          badge: b.bannerCategory.replace(" Event", "").replace(" Wish", ""),
          image: b.bannerImage!,
          fallbackImage: b.bannerImageBackup,
          dateLabel: `Ends ${b.endTime.slice(0, 10)}`,
        };
      });
  }, [activeWishBanners]);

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
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 150);
  const [showPortraits, setShowPortraits] = React.useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("cg_banner_radar_portraits");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  const togglePortraits = React.useCallback(() => {
    setShowPortraits((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("cg_banner_radar_portraits", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // "Why this percentage?" modal state
  const [selectedPrediction, setSelectedPrediction] = React.useState<BannerPrediction | null>(null);

  // Community submission modal state
  const [submissionOpen, setSubmissionOpen] = React.useState<boolean>(false);
  const [submissionSuccess, setSubmissionSuccess] = React.useState<boolean>(false);
  const [submissionData, setSubmissionData] = React.useState({
    characterName: "",
    version: "7.3",
    sourcePlatform: "Reddit",
    sourceUrl: "",
    evidenceNotes: "",
  });

  // Lock background scroll & close active modal on Escape
  const anyModalOpen = Boolean(selectedPrediction) || submissionOpen;
  React.useEffect(() => {
    if (!anyModalOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSelectedPrediction(null);
        setSubmissionOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [anyModalOpen]);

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

  const filteredPredictions = React.useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase();
    return predictions.filter((p) => {
      const matchVer = filterVersion === "all" || p.estimatedVersion === filterVersion;
      const matchStatus = filterStatus === "all" || p.evaluation.status === filterStatus;
      const matchSearch =
        !q ||
        p.characterName.toLowerCase().includes(q) ||
        p.characterId.toLowerCase().includes(q);
      return matchVer && matchStatus && matchSearch;
    });
  }, [predictions, filterVersion, filterStatus, debouncedSearchQuery]);

  const canAffordTarget = availableWishes >= targetPlanning.wishesToGuaranteedTarget;
  const wishesNeededForGuarantee = Math.max(0, targetPlanning.wishesToGuaranteedTarget - availableWishes);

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
    setTimeout(() => {
      setSubmissionSuccess(false);
      setSubmissionOpen(false);
      setSubmissionData({
        characterName: "",
        version: "5.4",
        sourcePlatform: "Reddit",
        sourceUrl: "",
        evidenceNotes: "",
      });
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

        <div className="flex items-center gap-2">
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
            <div className="p-2 rounded-xl bg-gold-500/10 border border-gold-500/20">
              <IntertwinedFateIcon className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs uppercase font-semibold text-gold-600 dark:text-gold-400">
                Personal Wish Planning (Local Private Data)
              </p>
              <p className="text-sm text-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span className="font-mono font-bold">{availableWishes} Total Wishes</span>
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  (<PrimogemIcon className="w-3.5 h-3.5 inline" /> {profile.primogems.toLocaleString()} Primos + <IntertwinedFateIcon className="w-3.5 h-3.5 inline" /> {profile.intertwinedFates} Fates)
                </span>
                <span>· Current Pity: <span className="font-mono font-bold">{currentPity}/90</span> {isGuaranteed ? "(Guaranteed)" : "(50/50)"}</span>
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
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[10px] font-mono">
              {hybridRadar.mode === "hybrid"
                ? `Auto-Radar · Hybrid${hybridRadar.generatedAt ? ` (${hybridRadar.generatedAt.slice(0, 10)})` : ""}`
                : hybridRadar.mode === "drought-only"
                  ? "Auto-Radar · Drought Engine"
                  : hybridRadar.mode === "feed-only"
                    ? "Auto-Radar · Feed"
                    : "Baseline Predictions"}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadAutomatedRadar(true)}
              disabled={radarRefreshing}
              className="text-xs gap-1.5 h-8"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${radarRefreshing ? "animate-spin" : ""}`} />
              {radarRefreshing ? "Refreshing…" : "Refresh Radar"}
            </Button>
            {lastRefreshedAt && !radarRefreshing && (
              <span className="text-[11px] text-emerald-400 font-mono">
                Synced {lastRefreshedAt}
              </span>
            )}
            {refreshError && (
              <span className="text-[11px] text-amber-400">
                {refreshError}
              </span>
            )}
          </div>
        )}

        {activeTab === "history" && (
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[10px] font-mono">
              {historySource === "paimon-moe"
                ? `paimon.moe Live${latestPastHistoryVersion ? ` · v1.0–v${latestPastHistoryVersion}` : ""}`
                : historySource === "github"
                  ? "GitHub Archive"
                  : historySource === "cache"
                    ? `Cached${latestPastHistoryVersion ? ` · v1.0–v${latestPastHistoryVersion}` : ""}`
                    : "Not Loaded"}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadHistory(true)}
              disabled={radarRefreshing}
              className="text-xs gap-1.5 h-8"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${radarRefreshing ? "animate-spin" : ""}`} />
              {radarRefreshing ? "Syncing…" : "Sync Banner Data"}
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

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap gap-2 items-center">
          <Input
            placeholder="Filter by character..."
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

          {/* Status Filter */}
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
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Button
            type="button"
            variant={showPortraits ? "outline-gold" : "outline"}
            size="sm"
            onClick={togglePortraits}
            className="h-8 text-xs gap-1.5"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            {showPortraits ? "Portraits: On" : "Portraits: Off"}
          </Button>
          <p className="text-xs text-muted-foreground font-mono">
            Showing {filteredPredictions.length} prediction(s)
          </p>
        </div>
      </div>

      {/* Predictions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredPredictions.map((pred) => (
          <PredictionCard
            key={pred.id}
            pred={pred}
            canAfford={canAffordTarget}
            wishesNeeded={wishesNeededForGuarantee}
            showPortrait={showPortraits}
            onInspect={setSelectedPrediction}
          />
        ))}
      </div>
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
      {selectedPrediction && typeof document !== "undefined" && createPortal(
        <div
          className="cg-modal-backdrop z-[100] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-200"
          onClick={() => setSelectedPrediction(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedPrediction.characterName} probability breakdown`}
            onClick={(e) => e.stopPropagation()}
            className="genshin-modal max-w-5xl w-full max-h-full flex flex-col rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="shrink-0 flex items-start justify-between gap-3 border-b border-border/70 px-7 py-5 bg-muted/20">
              <div className="min-w-0">
                <div className="flex items-center flex-wrap gap-3">
                  <h3 className="text-2xl sm:text-3xl font-bold text-foreground leading-tight">
                    {selectedPrediction.characterName} (v{selectedPrediction.estimatedVersion})
                  </h3>
                  <Badge variant="gold" className="text-sm px-3 py-1">
                    {selectedPrediction.evaluation.isOfficiallyConfirmed ? "100% Official" : `${selectedPrediction.evaluation.probabilityPercentage}% Estimated`}
                  </Badge>
                </div>
                <p className="text-sm sm:text-base text-muted-foreground mt-1">
                  Transparent 5-Factor Heuristic Engine Score Breakdown
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedPrediction(null)}
                className="text-sm h-10 px-4 shrink-0"
              >
                Close
              </Button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 sm:p-7 space-y-6">
            {/* Explanation Summary */}
            <div className="p-5 rounded-xl bg-gold-500/12 border border-gold-500/35 text-base sm:text-lg text-foreground leading-relaxed">
              <p className="font-bold text-gold-700 dark:text-gold-300 mb-1.5 flex items-center gap-2">
                <Info className="w-5 h-5 shrink-0" />
                Algorithm Assessment:
              </p>
              {selectedPrediction.evaluation.summaryExplanation}
            </div>

            {/* 5-Factor Score Breakdown */}
            <div className="space-y-3.5">
              <h4 className="text-base sm:text-lg font-bold text-foreground">5-Factor Weight Breakdown:</h4>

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
                <div key={name} className="p-4 rounded-xl border border-border/70 bg-muted/25 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap text-base">
                    <span className="font-semibold text-foreground">{name}</span>
                    <span className="font-mono font-bold text-gold-600 dark:text-gold-300">
                      +{factor.weightedScore}% (raw: {factor.rawScore}%)
                    </span>
                  </div>
                  <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">{factor.explanation}</p>
                </div>
              ))}
            </div>

            {/* Evidence Citation List */}
            <div className="space-y-3.5">
              <h4 className="text-base sm:text-lg font-bold text-foreground">Attributed Primary Evidence:</h4>
              <div className="space-y-2.5">
                {selectedPrediction.evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-4 rounded-xl border border-border/70 bg-card/85 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-base"
                  >
                    <div>
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="font-semibold text-foreground">{ev.source.name}</span>
                        <Badge variant="outline" className="text-xs">
                          {ev.source.platform}
                        </Badge>
                        <Badge variant={ev.stance === "Contradicts" ? "destructive" : "default"} className="text-xs">
                          {ev.stance}
                        </Badge>
                      </div>
                      <p className="text-sm sm:text-base text-muted-foreground mt-1">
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
        </div>,
        document.body
      )}

      {/* Community Evidence Link Submission Modal */}
      {submissionOpen && typeof document !== "undefined" && createPortal(
        <div
          className="cg-modal-backdrop z-[100] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-200"
          onClick={() => setSubmissionOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Submit Banner Prediction Evidence"
            onClick={(e) => e.stopPropagation()}
            className="genshin-modal max-w-2xl w-full max-h-full flex flex-col rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between border-b border-border/70 px-7 py-5 bg-muted/20">
              <h3 className="font-bold text-xl sm:text-2xl text-foreground flex items-center gap-2.5">
                <PlusCircle className="w-5 h-5 text-gold-400" />
                Submit Banner Prediction Evidence
              </h3>
              <Button type="button" variant="outline" size="sm" onClick={() => setSubmissionOpen(false)} className="text-sm h-9 px-4">
                Cancel
              </Button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 sm:p-7">
            {submissionSuccess ? (
              <div className="p-5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-base flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <span>Evidence submitted to the community verification queue!</span>
              </div>
            ) : (
              <form onSubmit={handleSubmittal} className="space-y-4 text-sm sm:text-base">
                <div className="space-y-1.5">
                  <label className="font-semibold text-muted-foreground uppercase text-xs sm:text-sm">Character</label>
                  <Input
                    required
                    placeholder="e.g. Anastasya, Danica, Sandrone"
                    value={submissionData.characterName}
                    onChange={(e) => setSubmissionData({ ...submissionData, characterName: e.target.value })}
                    className="h-10 text-base"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="font-semibold text-muted-foreground uppercase text-xs sm:text-sm">Estimated Version</label>
                    <Input
                      required
                      placeholder="e.g. 7.4"
                      value={submissionData.version}
                      onChange={(e) => setSubmissionData({ ...submissionData, version: e.target.value })}
                      className="h-10 text-base"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-muted-foreground uppercase">Source Platform</label>
                    <select
                      className="w-full h-8 px-2 rounded-md border border-border/70 dark:border-[#D7B66D]/25 bg-card dark:bg-[#101B35]/80 text-xs text-foreground"
                      value={submissionData.sourcePlatform}
                      onChange={(e) => setSubmissionData({ ...submissionData, sourcePlatform: e.target.value })}
                    >
                      <option value="Reddit">Reddit</option>
                      <option value="Discord">Discord</option>
                      <option value="X">X (Twitter)</option>
                      <option value="Bilibili">Bilibili</option>
                      <option value="YouTube">YouTube</option>
                      <option value="Official">Official Source</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-muted-foreground uppercase">Original Post URL</label>
                  <Input
                    required
                    type="url"
                    placeholder="https://reddit.com/r/Genshin_Impact_Leaks/..."
                    value={submissionData.sourceUrl}
                    onChange={(e) => setSubmissionData({ ...submissionData, sourceUrl: e.target.value })}
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-muted-foreground uppercase">Evidence Summary & Attribution</label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Describe datamined files, leaker attribution, or livestream timestamps..."
                    value={submissionData.evidenceNotes}
                    onChange={(e) => setSubmissionData({ ...submissionData, evidenceNotes: e.target.value })}
                    className="w-full p-2 rounded-md border border-border/70 dark:border-[#D7B66D]/25 bg-card dark:bg-[#101B35]/80 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-gold-500"
                  />
                </div>

                <Button type="submit" variant="fantasy" size="sm" className="w-full text-xs">
                  Submit for Verification
                </Button>
              </form>
            )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </AppShell>
  );
}

const PredictionCard = React.memo(function PredictionCard({
  pred,
  canAfford,
  wishesNeeded,
  showPortrait,
  onInspect,
}: {
  pred: BannerPrediction & {
    automationSource?: string;
    droughtStats?: { lastVersion: string; patchesSinceLastRun: number };
  };
  canAfford: boolean;
  wishesNeeded: number;
  showPortrait: boolean;
  onInspect: (pred: BannerPrediction) => void;
}) {
  const evalRes = pred.evaluation;
  const [portraitFailed, setPortraitFailed] = React.useState(false);
  const portrait = React.useMemo(
    () => getCharacterPortrait(pred.characterId, pred.characterName),
    [pred.characterId, pred.characterName]
  );
  const days = React.useMemo(
    () => estimateDaysUntilVersionPhase(pred.estimatedVersion, pred.estimatedPhase),
    [pred.estimatedVersion, pred.estimatedPhase]
  );
  const statusLabel = evalRes.isOfficiallyConfirmed ? "Official" : evalRes.status;

  return (
    <Card
      className={`border-border/70 overflow-hidden flex flex-col justify-between transition-all hover:border-gold-500/40 ${
        evalRes.isOfficiallyConfirmed ? "ring-1 ring-emerald-500/30 bg-emerald-500/5" : ""
      }`}
    >
      {/* Optional Clickable Character Portrait Header -> Redirects to Characters Page */}
      {showPortrait && (
        <Link
          to={`/characters?characterId=${encodeURIComponent(pred.characterId)}`}
          className="group relative h-44 w-full bg-gradient-to-b from-[#1C3154]/65 via-[#101B35]/85 to-[#0b1426]/95 border-b border-border/50 flex items-center justify-center overflow-hidden p-2"
          title={`View ${pred.characterName} on Characters page`}
        >
          {portrait && !portraitFailed ? (
            <img
              src={portrait.src}
              alt={`${pred.characterName} Portrait`}
              loading="lazy"
              decoding="async"
              onError={() => setPortraitFailed(true)}
              className="h-full w-full object-contain object-top transition-transform duration-300 group-hover:scale-105 drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1.5 text-muted-foreground">
              <ElementIcon element={pred.element} size="md" showBg />
              <span className="text-xs font-medium">{pred.characterName}</span>
            </div>
          )}
          <span className="absolute bottom-2 right-2 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#101B35]/85 text-[#F2D38A] border border-[#D7B66D]/40 opacity-90 group-hover:opacity-100 transition-opacity">
            View Character →
          </span>
        </Link>
      )}

      <div className="p-4 space-y-3">
        {/* Top Badge Line (non-wrapping, clean alignment) */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Badge variant={pred.rarity === 5 ? "rarity-5" : "rarity-4"} className="text-xs shrink-0 whitespace-nowrap">
            {"★".repeat(pred.rarity)}
          </Badge>

          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-muted/60 border border-border/60 text-foreground font-semibold whitespace-nowrap">
              v{pred.estimatedVersion} · Phase {pred.estimatedPhase}
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                evalRes.isOfficiallyConfirmed
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                  : evalRes.status === "Corroborated"
                    ? "bg-gold-500/15 text-gold-600 dark:text-gold-400 border-gold-500/30"
                    : evalRes.status === "Disputed"
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                      : "bg-muted/50 text-muted-foreground border-border/60"
              }`}
            >
              {statusLabel}
            </span>
          </div>
        </div>

        {/* Character Identity + Probability Score (separated cleanly so icons never collide) */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="pt-0.5 shrink-0">
              <ElementIcon element={pred.element} size="sm" showBg />
            </div>
            <div className="min-w-0">
              <Link
                to={`/characters?characterId=${encodeURIComponent(pred.characterId)}`}
                className="font-bold text-base sm:text-lg text-foreground hover:text-gold-400 transition-colors leading-snug block break-words"
              >
                {pred.characterName}
              </Link>
              <p className="text-xs text-muted-foreground mt-0.5">
                {pred.element} · {pred.weaponType} · {pred.isRerun ? "Rerun" : "New Debut"}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="text-2xl font-black font-mono text-gold-600 dark:text-gold-400 leading-none block">
              {evalRes.isOfficiallyConfirmed ? "100%" : `${evalRes.probabilityPercentage}%`}
            </span>
            <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider mt-1">
              {evalRes.confidenceLevel}
            </p>
          </div>
        </div>

        <div className="space-y-1">
          <div className="h-2 w-full rounded-full bg-muted/60 overflow-hidden">
            <div
              className={`h-full transition-all rounded-full ${
                evalRes.isOfficiallyConfirmed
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

        <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60 space-y-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Player Target Assessment:</span>
            <span className={canAfford ? "text-emerald-500 font-semibold" : "text-amber-500 font-semibold"}>
              {canAfford ? "Guarantee Ready" : `Need ~${wishesNeeded} more wishes`}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {days === 0
              ? `Live now in v${pred.estimatedVersion} Phase ${pred.estimatedPhase}.`
              : `Estimated v${pred.estimatedVersion} Phase ${pred.estimatedPhase} gives ~${days} days to save.`}
          </p>
        </div>
      </div>

      <div className="p-3 border-t border-border/60 bg-muted/20 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onInspect(pred)}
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
});
