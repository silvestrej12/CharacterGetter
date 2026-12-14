"use client";

import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Users,
  Sparkles,
  CalendarHeart,
  Package,
  TrendingUp,
  UserRoundCog,
  Settings,
  Compass,
  Menu,
  X,
  Star,
  Sword,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatEmojiImg } from "@/components/theme/chat-emoji-context";
import { preloadRoute } from "@/App";

export const NAV_ITEMS = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard, group: "Overview", slot: "sidebar_dashboard" as const },
  { title: "Characters", href: "/characters", icon: Users, group: "Collection", slot: "sidebar_character" as const },
  { title: "Weapons", href: "/weapons", icon: Sword, group: "Collection", slot: "sidebar_resources" as const },
  { title: "Resources", href: "/resources", icon: Package, group: "Collection", slot: "sidebar_resources" as const },
  { title: "Teams", href: "/teams", icon: UserRoundCog, group: "Collection", slot: "sidebar_teams" as const },
  { title: "Pull Planner", href: "/pull-planner", icon: Sparkles, group: "Planning", slot: "sidebar_pull" as const },
  { title: "Banner Radar", href: "/banner-radar", icon: CalendarHeart, group: "Planning", slot: "sidebar_banner" as const },
  { title: "Progression", href: "/progression", icon: TrendingUp, group: "Planning", slot: "sidebar_progression" as const },
  { title: "Settings", href: "/settings", icon: Settings, group: "Planning", slot: "sidebar_settings" as const },
];

const NAV_GROUPS = ["Overview", "Collection", "Planning"] as const;

export interface SidebarProps {
  className?: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenDisclaimer?: () => void;
  disclaimerAcknowledged?: boolean;
}

export const Sidebar = React.memo(function Sidebar({
  className,
  collapsed = false,
  onToggleCollapse,
  onOpenDisclaimer,
  disclaimerAcknowledged = false,
}: SidebarProps) {
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <>
      {/* Mobile Menu Button */}
      <div className="lg:hidden fixed top-3 left-4 z-50">
        <Button
          variant="outline"
          size="icon"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="bg-[#0b1426]/90 border-amber-500/30 text-amber-300 backdrop-blur shadow-md"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </Button>
      </div>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={cn(
          "fixed top-0 bottom-0 left-0 z-40 flex flex-col bg-[#101B35]/95 backdrop-blur-2xl border-r border-[#D7B66D]/25 shadow-2xl transition-all duration-200",
          collapsed ? "w-64 lg:w-[4.5rem]" : "w-64",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          "lg:translate-x-0",
          className
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            "py-3.5 border-b border-[#D7B66D]/20 flex items-center gap-2",
            collapsed ? "px-4 lg:px-0 lg:justify-center" : "px-4 justify-between"
          )}
        >
          <div className={cn("flex items-center gap-2.5 min-w-0", collapsed && "lg:hidden")}>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F2D38A] via-[#D7B66D] to-[#A98326] flex items-center justify-center text-[#101B35] shadow-[0_0_12px_rgba(242,211,138,0.4)] shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-[17px] leading-tight tracking-tight text-[#F4F6FB] flex items-center gap-1 whitespace-nowrap">
                Character Getter
                <Star className="w-3.5 h-3.5 text-[#F2D38A] fill-[#F2D38A] shrink-0" />
              </h1>
              <p className="text-[12px] text-[#C5D2E4] font-serif italic truncate">Teyvat Companion</p>
            </div>
          </div>

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar to icon rail"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#D7B66D]/25 bg-[#172746]/70 text-[#C5D2E4] hover:text-[#F2D38A] hover:border-[#D7B66D]/55 transition-colors shrink-0"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Grouped Navigation Links */}
        <div className={cn("flex-1 py-3 overflow-y-auto relative space-y-4", collapsed ? "px-2.5 lg:px-2" : "px-3")}>
          {NAV_GROUPS.map((group) => {
            const items = NAV_ITEMS.filter((i) => i.group === group);
            return (
              <div key={group} className="space-y-1">
                <p
                  className={cn(
                    "px-3 text-[11px] font-semibold uppercase tracking-widest text-[#8FA3BF]/80",
                    collapsed && "lg:hidden"
                  )}
                >
                  {group}
                </p>
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <div key={item.href} className="relative group">
                      <Link
                        to={item.href}
                        title={collapsed ? item.title : undefined}
                        onMouseEnter={() => preloadRoute(item.href)}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "flex items-center min-h-[42px] py-2 rounded-xl text-[15px] font-medium transition-all relative z-10 whitespace-nowrap",
                          collapsed ? "px-3 lg:px-0 lg:justify-center" : "px-3 gap-3",
                          isActive
                            ? "bg-gradient-to-r from-[#D7B66D]/28 via-[#D7B66D]/14 to-transparent text-[#F5DC9B] font-semibold border border-[#D7B66D]/55 shadow-[inset_0_0_14px_rgba(215,182,109,0.22)]"
                            : "text-[#C5D2E4] hover:bg-[#1C3154]/85 hover:text-[#F4F6FB]"
                        )}
                      >
                        <Icon
                          className={cn(
                            "w-5 h-5 shrink-0 transition-colors",
                            isActive ? "text-[#F2D38A]" : "text-[#B8C7DC] group-hover:text-[#F4F6FB]"
                          )}
                        />
                        <span className={cn("truncate", collapsed && "lg:hidden")}>
                          {item.title}
                        </span>
                      </Link>

                      {/* Chat emoji decoration on active nav items (expanded mode only) */}
                      {"slot" in item && item.slot && isActive && !collapsed && (
                        <div className="absolute -top-2 right-1 z-20 pointer-events-none animate-genshin-float">
                          <ChatEmojiImg slot={item.slot} size={28} animate={false} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div
          className={cn(
            "border-t border-[#D7B66D]/20 bg-[#0c152a]/70 text-[12px] text-[#AEBBD0] relative",
            collapsed ? "p-3 lg:p-2.5 flex justify-center" : "p-3.5 space-y-2"
          )}
        >
          {!collapsed ? (
            <>
              <div className="flex items-end justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#D7B66D]/15 text-[#F2D38A] border border-[#D7B66D]/30">
                      Local-First
                    </span>
                    <span className="text-[#F2D38A] font-semibold text-[12px]">Teyvat Archive</span>
                  </div>
                  <p className="text-[11px] text-[#AEBBD0]/75 truncate">Independent Companion</p>
                </div>
                <ChatEmojiImg slot="sidebar_footer" size={30} animate={false} />
              </div>
              {onOpenDisclaimer && (
                <button
                  type="button"
                  onClick={onOpenDisclaimer}
                  className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D7B66D]/25 bg-[#172746]/55 hover:bg-[#1C3154]/80 text-[11px] text-[#C5D2E4] hover:text-[#F2D38A] transition-colors"
                >
                  <Scale className="w-3.5 h-3.5 shrink-0" />
                  <span>{disclaimerAcknowledged ? "Copyright & Disclaimer ✓" : "Copyright & Disclaimer"}</span>
                </button>
              )}
            </>
          ) : (
            onOpenDisclaimer && (
              <button
                type="button"
                onClick={onOpenDisclaimer}
                title="Copyright & Fan-Site Disclaimer"
                aria-label="Copyright & Fan-Site Disclaimer"
                className="w-10 h-10 rounded-lg border border-[#D7B66D]/25 bg-[#172746]/60 hover:bg-[#1C3154] text-[#C5D2E4] hover:text-[#F2D38A] flex items-center justify-center transition-colors"
              >
                <Scale className="w-4 h-4" />
              </button>
            )
          )}
        </div>
      </aside>
    </>
  );
});
