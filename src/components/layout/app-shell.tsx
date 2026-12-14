"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { RegionalBackground } from "@/components/layout/regional-background";
import { Button } from "@/components/ui/button";
import { localDb } from "@/lib/db/indexed-db";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { AlertCircle, CheckCircle2, ExternalLink, Scale, UserPlus, X } from "lucide-react";

const VALID_SCALES = new Set(["1", "1.1", "1.25", "1.35", "1.5"]);
const COPYRIGHT_ACK_KEY = "cg_copyright_ack_v1";
const SIDEBAR_COLLAPSED_KEY = "cg_sidebar_collapsed_v1";
const GUEST_BANNER_DISMISSED_KEY = "cg_guest_banner_dismissed_v1";

const CREDIT_LINKS = [
  { label: "genshin-db", href: "https://github.com/theBowja/genshin-db" },
  { label: "muakasan / genshin-portraits", href: "https://github.com/muakasan/genshin-portraits" },
  { label: "Project Amber / Yatta UI", href: "https://gi.yatta.moe/" },
  { label: "Enka.Network", href: "https://github.com/EnkaNetwork/API-docs" },
  { label: "Paimon.moe (Banner History)", href: "https://github.com/MadeBaruna/paimon-moe" },
  { label: "UIGF-org / HoYoPlay", href: "https://github.com/UIGF-org/HoYoPlay-Launcher-Background" },
  { label: "Escartem / GIAssetLib", href: "https://github.com/Escartem/GIAssetLib" },
  { label: "Escartem / AnimeStudio", href: "https://github.com/Escartem/AnimeStudio" },
  { label: "Three.js", href: "https://threejs.org/" },
  { label: "React Three Fiber", href: "https://r3f.docs.pmnd.rs/" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const auth = useOptionalAuth();
  const [guestBannerDismissed, setGuestBannerDismissed] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.sessionStorage.getItem(GUEST_BANNER_DISMISSED_KEY) === "true";
  });

  const dismissGuestBanner = React.useCallback(() => {
    setGuestBannerDismissed(true);
    try {
      window.sessionStorage.setItem(GUEST_BANNER_DISMISSED_KEY, "true");
    } catch {
      // ignore storage errors
    }
  }, []);

  const [disclaimerOpen, setDisclaimerOpen] = React.useState(false);
  const [acknowledged, setAcknowledged] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(COPYRIGHT_ACK_KEY) === "true";
  });
  const [checkedInModal, setCheckedInModal] = React.useState(acknowledged);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  });

  React.useEffect(() => {
    document.documentElement.style.setProperty(
      "--cg-sidebar-width",
      sidebarCollapsed ? "4.5rem" : "16rem"
    );
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? "true" : "false");
    } catch {
      // ignore storage errors
    }
  }, [sidebarCollapsed]);

  const toggleSidebarCollapsed = React.useCallback(() => {
    setSidebarCollapsed((v) => !v);
  }, []);

  React.useEffect(() => {
    const saved = localStorage.getItem("cg_display_scale");
    if (saved && VALID_SCALES.has(saved)) {
      document.documentElement.style.setProperty("--app-display-scale", saved);
    } else {
      // Restore from Dexie local settings if available
      localDb.settings
        .get("display_scale")
        .then((rec) => {
          const val = typeof rec?.value === "string" ? rec.value : "1.25";
          const safe = VALID_SCALES.has(val) ? val : "1.25";
          localStorage.setItem("cg_display_scale", safe);
          document.documentElement.style.setProperty("--app-display-scale", safe);
        })
        .catch(() => {
          document.documentElement.style.setProperty("--app-display-scale", "1.25");
        });
    }
  }, []);

  React.useEffect(() => {
    if (!disclaimerOpen) return;
    setCheckedInModal(acknowledged);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDisclaimerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [disclaimerOpen, acknowledged]);

  function handleSaveAcknowledgment() {
    setAcknowledged(checkedInModal);
    if (typeof window !== "undefined") {
      if (checkedInModal) {
        window.localStorage.setItem(COPYRIGHT_ACK_KEY, "true");
      } else {
        window.localStorage.removeItem(COPYRIGHT_ACK_KEY);
      }
    }
    setDisclaimerOpen(false);
  }

  return (
    <div className="cg-base-scaled min-h-screen w-full max-w-full bg-[#070d19] text-foreground flex relative overflow-x-clip selection:bg-amber-500/25 selection:text-amber-200">
      {/* Regional Landscape Artwork Background Layer */}
      <RegionalBackground />

      {/* Sidebar navigation */}
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
        onOpenDisclaimer={() => setDisclaimerOpen(true)}
        disclaimerAcknowledged={acknowledged}
      />

      {/* Fixed Header */}
      <Header sidebarCollapsed={sidebarCollapsed} />

      {/* Main layout container (offset by fixed 56px header and collapsible sidebar) */}
      <div
        className={`flex-1 min-w-0 max-w-full pt-14 flex flex-col min-h-screen relative z-10 transition-all duration-200 ${
          sidebarCollapsed ? "lg:pl-[4.5rem]" : "lg:pl-64"
        }`}
      >
        {/* Top Copyright, Fan-Site Notice & Local Mode Bar (auto-collapses into sidebar footer once acknowledged) */}
        {!acknowledged && (
          <div className="bg-[#0b1426]/92 border-b border-amber-500/25 px-3 sm:px-6 py-2 text-xs text-amber-100/90 flex flex-wrap items-center justify-between gap-2 backdrop-blur-md">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs leading-snug">
                <strong className="font-semibold text-amber-300">Unofficial Fan Tool · Local Mode:</strong>{" "}
                <span className="text-muted-foreground">
                  <em>Genshin Impact</em>™ &amp; all game assets © COGNOSPHERE PTE. LTD. (HoYoverse). Player data is stored privately in your browser.
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDisclaimerOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-gold-500/45 bg-gold-500/15 hover:bg-gold-500/25 text-gold-300 font-semibold text-xs transition-colors"
              >
                <Scale className="w-3.5 h-3.5 shrink-0" />
                <span>Copyright &amp; Disclaimer</span>
              </button>
            </div>
          </div>
        )}

        {/* Subtle Dismissible Guest Prompt Banner */}
        {auth && auth.isGuest && !guestBannerDismissed && (
          <div className="bg-[#172746]/85 border-b border-[#D7B66D]/25 px-3 sm:px-6 py-2 text-xs text-[#E5ECF6] flex flex-wrap items-center justify-between gap-2 backdrop-blur-md">
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus className="w-3.5 h-3.5 text-[#F2D38A] shrink-0" />
              <span>
                Playing as <strong className="text-[#F2D38A]">Guest</strong>. Create an account to organize profiles &amp; secure your wishes.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => auth.openAuthModal("register")}
                className="px-2.5 py-1 rounded-md bg-[#D7B66D] hover:bg-[#F2D38A] text-[#101B35] font-semibold text-xs transition-colors"
              >
                Sign Up
              </button>
              <button
                type="button"
                onClick={dismissGuestBanner}
                aria-label="Dismiss guest notice"
                className="p-1 rounded hover:bg-white/10 text-[#AEBBD0] hover:text-white transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:px-8 lg:py-6 max-w-[1600px] w-full mx-auto space-y-6">
          {children}
        </main>
      </div>

      {/* Interactive Copyright & Fan-Site Disclaimer Modal */}
      {disclaimerOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="cg-modal-backdrop z-[100] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-150"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDisclaimerOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Copyright Notice and Fan-Site Disclaimer"
              className="genshin-modal w-full max-w-3xl max-h-full flex flex-col rounded-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="shrink-0 flex items-center justify-between gap-3 px-6 sm:px-7 py-5 border-b border-border/70 bg-muted/20">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gold-500/15 border border-gold-500/40 flex items-center justify-center text-gold-300 shrink-0">
                    <Scale className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xl sm:text-2xl font-bold text-foreground leading-tight">
                      Copyright &amp; Fan-Site Disclaimer
                    </h3>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      Ownership, attribution, and local data privacy notice
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setDisclaimerOpen(false)}
                  aria-label="Close"
                  className="h-10 w-10 shrink-0"
                >
                  <X className="w-5 h-5" />
                </Button>
              </div>

              {/* Body */}
              <div className="flex-1 min-h-0 overflow-y-auto p-6 sm:p-7 space-y-5 text-base leading-relaxed">
                <div className="p-4 sm:p-5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <h4 className="font-bold text-lg text-amber-200">Unofficial Fan-Made Tool</h4>
                  <p className="text-foreground/95">
                    CharacterGetter is an independent, non-commercial companion application and is{" "}
                    <strong>not affiliated with, endorsed, sponsored, or specifically approved</strong> by
                    HoYoverse, COGNOSPHERE PTE. LTD., or miHoYo Co., Ltd.
                  </p>
                </div>

                <div className="p-4 sm:p-5 rounded-xl bg-muted/25 border border-border/70 space-y-2">
                  <h4 className="font-bold text-lg text-foreground">Copyright &amp; Trademarks</h4>
                  <p className="text-muted-foreground">
                    <em>Genshin Impact</em>™, all game content, character and weapon names, icons,
                    portraits, 3D models, and artwork are registered trademarks and copyrights of{" "}
                    <strong className="text-foreground">COGNOSPHERE PTE. LTD. (HoYoverse)</strong>.
                    All rights belong strictly to their respective owners and are used here solely for
                    non-commercial fan reference.
                  </p>
                </div>

                <div className="p-4 sm:p-5 rounded-xl bg-muted/25 border border-border/70 space-y-2">
                  <h4 className="font-bold text-lg text-foreground">Local-First Player Data</h4>
                  <p className="text-muted-foreground">
                    Your traveler profile, character roster, owned weapons, resource inventory, wish
                    history, and settings are stored privately in your browser&apos;s IndexedDB and are
                    never uploaded to Firebase or any third-party server.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <h4 className="font-bold text-base uppercase tracking-wider text-muted-foreground">
                    Credits &amp; Open Data Sources
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {CREDIT_LINKS.map((credit) => (
                      <a
                        key={credit.href}
                        href={credit.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-muted/35 border border-border/70 text-sm text-foreground hover:border-gold-400/60 hover:text-gold-300 transition-colors"
                      >
                        <span>{credit.label}</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                      </a>
                    ))}
                  </div>
                </div>

                {/* User Disclaimer Check */}
                <label className="flex items-start gap-3 p-4 rounded-xl border border-gold-500/40 bg-gold-500/10 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={checkedInModal}
                    onChange={(e) => setCheckedInModal(e.target.checked)}
                    className="mt-1 h-5 w-5 rounded border-gold-400 accent-[#D7B66D] shrink-0 cursor-pointer"
                  />
                  <span className="text-sm sm:text-base text-foreground leading-snug">
                    I understand and acknowledge that CharacterGetter is an unofficial, non-commercial
                    fan companion tool and that all <em>Genshin Impact</em>™ trademarks and game assets
                    belong to COGNOSPHERE PTE. LTD. (HoYoverse).
                  </span>
                </label>
              </div>

              {/* Footer */}
              <div className="shrink-0 px-6 sm:px-7 py-4 border-t border-border/70 bg-muted/25 flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">
                  {acknowledged ? "Status: Acknowledged" : "Status: Not yet acknowledged"}
                </span>
                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDisclaimerOpen(false)}
                    className="h-10 px-5 text-sm sm:text-base"
                  >
                    Close
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveAcknowledgment}
                    className="h-10 px-5 text-sm sm:text-base bg-[#D7B66D] text-[#101B35] hover:bg-[#F2D38A] font-semibold"
                  >
                    {checkedInModal ? "Acknowledge & Close" : "Save & Close"}
                  </Button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
