"use client";

import * as React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { RegionalBackground } from "@/components/layout/regional-background";
import { AlertCircle } from "lucide-react";

export function AppShell({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    const saved = localStorage.getItem("cg_display_scale");
    if (saved) {
      document.documentElement.style.setProperty("--app-display-scale", saved);
    }
  }, []);

  return (
    <div className="cg-base-scaled min-h-screen w-full max-w-full bg-[#070d19] text-foreground flex relative overflow-x-clip selection:bg-amber-500/25 selection:text-amber-200">
      {/* Regional Landscape Artwork Background Layer */}
      <RegionalBackground />

      {/* Sidebar navigation */}
      <Sidebar />

      {/* Fixed Header */}
      <Header />

      {/* Main layout container (offset by fixed 56px header) */}
      <div className="flex-1 min-w-0 max-w-full lg:pl-64 pt-14 flex flex-col min-h-screen relative z-10">
        {/* Top Local Mode Notice Banner */}
        <div className="bg-[#0b1426]/90 border-b border-amber-500/20 px-3 sm:px-6 py-1.5 text-xs text-amber-200/90 flex items-center justify-between backdrop-blur-md">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-[11px] leading-tight truncate sm:whitespace-normal">
              <strong className="font-semibold text-amber-300">Local Mode:</strong>{" "}
              <span className="hidden sm:inline">Displaying locally set traveler data stored privately in your browser.</span>
              <span className="sm:hidden">Displaying locally set traveler data.</span>
            </span>
          </div>
          <span className="hidden md:inline font-mono text-[9px] uppercase tracking-wider text-amber-400/70 shrink-0 ml-2">
            Local-First IndexedDB Profile
          </span>
        </div>

        {/* Page Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:px-8 lg:py-6 max-w-[1600px] w-full mx-auto space-y-6">
          {children}
        </main>

        {/* Global Copyright, Credits & Fan-Site Disclaimer Footer */}
        <footer className="border-t border-border/50 bg-[#070d19]/80 backdrop-blur-sm px-4 sm:px-6 lg:px-8 py-4 mt-8">
          <div className="max-w-[1600px] mx-auto space-y-2 text-[11px] text-muted-foreground/80 leading-relaxed">
            <p>
              <strong className="text-foreground/85 font-semibold">Unofficial Fan-Made Tool:</strong>{" "}
              CharacterGetter is an independent, non-commercial companion application and is not affiliated with, endorsed, sponsored, or specifically approved by HoYoverse, COGNOSPHERE PTE. LTD., or miHoYo Co., Ltd.
            </p>
            <p>
              <strong className="text-foreground/85 font-semibold">Copyright &amp; Trademarks:</strong>{" "}
              <em>Genshin Impact</em>™, game content, character and weapon names, icons, 3D models, and artwork are registered trademarks and copyrights of COGNOSPHERE PTE. LTD. (HoYoverse). All rights belong to their respective owners.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-border/40 text-[10.5px]">
              <strong className="text-foreground/85 font-semibold">Credits &amp; Sources:</strong>
              <a
                href="https://github.com/theBowja/genshin-db"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold-400 underline underline-offset-2 transition-colors"
              >
                genshin-db
              </a>
              <span className="text-border">·</span>
              <a
                href="https://github.com/MadeBaruna/paimon-moe"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold-400 underline underline-offset-2 transition-colors"
              >
                Paimon.moe (Banner History)
              </a>
              <span className="text-border">·</span>
              <a
                href="https://github.com/UIGF-org/HoYoPlay-Launcher-Background"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold-400 underline underline-offset-2 transition-colors"
              >
                UIGF-org / HoYoPlay
              </a>
              <span className="text-border">·</span>
              <a
                href="https://github.com/Escartem/GIAssetLib"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold-400 underline underline-offset-2 transition-colors"
              >
                Escartem / GIAssetLib
              </a>
              <span className="text-border">·</span>
              <a
                href="https://github.com/Escartem/AnimeStudio"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold-400 underline underline-offset-2 transition-colors"
              >
                Escartem / AnimeStudio
              </a>
              <span className="text-border">·</span>
              <a
                href="https://threejs.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold-400 underline underline-offset-2 transition-colors"
              >
                Three.js
              </a>
              <span className="text-border">·</span>
              <a
                href="https://r3f.docs.pmnd.rs/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-gold-400 underline underline-offset-2 transition-colors"
              >
                React Three Fiber
              </a>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
