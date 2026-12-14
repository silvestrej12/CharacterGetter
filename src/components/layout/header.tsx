"use client";

import * as React from "react";
import { User, Settings2 } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { DEMO_PLAYER_PROFILE } from "@/lib/data/demo-provider";
import { usePlayerProfile } from "@/lib/hooks/use-local-player";
import { ChatEmojiImg } from "@/components/theme/chat-emoji-context";
import { PrimogemIcon, IntertwinedFateIcon } from "@/components/ui/primogem-icon";
import { UserMenu } from "@/components/auth/UserMenu";
import { useOptionalAuth } from "@/contexts/AuthContext";

const ROUTE_TITLES: Record<string, string> = {
  "/dashboard": "Overview",
  "/characters": "Characters",
  "/pull-planner": "Pull Planner",
  "/banner-radar": "Banner Radar",
  "/resources": "Resources",
  "/progression": "Progression",
  "/weapons": "Weapons",
  "/teams": "Teams",
  "/settings": "Settings",
};

export const Header = React.memo(function Header({
  sidebarCollapsed = false,
}: {
  sidebarCollapsed?: boolean;
}) {
  const { pathname } = useLocation();
  const { profile: localProfile } = usePlayerProfile();
  const profile = localProfile ?? DEMO_PLAYER_PROFILE;
  const ROUTE_TITLES_EXT: Record<string, string> = {
    ...ROUTE_TITLES,
    "/settings/account": "Account",
  };
  const auth = useOptionalAuth();
  const sectionTitle = ROUTE_TITLES_EXT[pathname] ?? "Overview";

  // Hide redundant header quick stats on Overview (Dashboard) and Settings
  const hideHeaderDetails =
    pathname === "/" || pathname === "/dashboard" || pathname === "/settings";

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 flex h-14 items-center justify-between border-b border-[#D7B66D]/25 bg-[#101B35]/95 backdrop-blur-xl px-3 sm:px-6 lg:px-8 transition-all duration-200 ${
        sidebarCollapsed ? "lg:left-[4.5rem]" : "lg:left-64"
      }`}
    >
      {/* Left side: Dynamic current section indicator with chat emoji decoration */}
      <div className="flex items-center gap-4 sm:gap-6 pl-10 lg:pl-0 min-w-0">
        <div className="relative flex items-center gap-2 pb-1 pt-2 group">
          <span className="text-sm font-bold tracking-widest uppercase text-[#F2D38A]">
            {sectionTitle}
          </span>
          <div className="absolute -bottom-1 left-0 right-0 h-0.5 bg-gradient-to-r from-[#D7B66D] to-[#F2D38A] shadow-[0_0_8px_rgba(242,211,138,0.75)]" />

          {/* Chat emoji next to section tab */}
          <div className="hidden sm:block absolute -top-4 right-[-22px] pointer-events-none">
            <ChatEmojiImg slot="header_tab" size={28} />
          </div>
        </div>
      </div>

      {/* Right side: Player quick stats + Account UserMenu */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {!hideHeaderDetails && (
          <>
            {/* Primogems Pill */}
            <div className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#111c33]/85 border border-sky-400/35 shadow-inner text-sm font-medium">
              <PrimogemIcon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span className="font-mono font-bold text-amber-200 text-xs sm:text-sm">
                {profile.primogems.toLocaleString()}
              </span>
            </div>

            {/* Intertwined Fates Pill */}
            <div className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#111c33]/85 border border-purple-500/35 shadow-inner text-sm font-medium">
              <IntertwinedFateIcon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span className="font-mono font-bold text-purple-200 text-xs sm:text-sm">
                {profile.intertwinedFates}
              </span>
              <span className="hidden md:inline text-xs text-purple-200/80">
                Fates
              </span>
            </div>

            {/* Traveler AR/WL Quick Link */}
            <Link
              to="/settings"
              className="hidden xl:flex items-center gap-2 px-3 py-1 rounded-xl bg-[#111c33]/85 border border-amber-500/25 text-sm shadow-sm hover:border-amber-500/50 transition-colors"
            >
              <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-amber-500 to-yellow-300 p-0.5 shadow-sm">
                <div className="w-full h-full rounded-full bg-[#0d1627] flex items-center justify-center font-bold text-amber-300 text-xs">
                  <User className="w-3 h-3 text-amber-300" />
                </div>
              </div>
              <div className="text-left">
                <p className="font-bold text-foreground leading-tight text-xs">
                  {profile.travelerName}
                </p>
                <p className="text-[10px] text-muted-foreground font-mono">
                  AR {profile.adventureRank} • WL {profile.worldLevel}
                </p>
              </div>
              <Settings2 className="w-3.5 h-3.5 text-muted-foreground/80" />
            </Link>
          </>
        )}

        {auth && <UserMenu />}
      </div>
    </header>
  );
});
