"use client";

import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  ChevronDown,
  Download,
  GitMerge,
  LogIn,
  LogOut,
  Settings,
  Shield,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { GUEST_UID } from "@/lib/db/indexed-db";
import { exportAccountBackupJson } from "@/lib/db/account-migration";
import { Button } from "@/components/ui/button";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "T";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function UserMenu() {
  const navigate = useNavigate();
  const {
    user,
    accounts,
    isGuest,
    hasGuestData,
    openAuthModal,
    switchAccount,
    mergeGuestData,
    logout,
  } = useAuth();

  const [open, setOpen] = React.useState(false);
  const [statusToast, setStatusToast] = React.useState<string | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function flashStatus(msg: string) {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 3500);
  }

  async function handleMergeGuest() {
    const res = await mergeGuestData();
    setOpen(false);
    flashStatus(
      res.merged
        ? "Local guest data merged into your account."
        : "No unmerged guest records found."
    );
  }

  async function handleExportBackup() {
    if (!user) return;
    const json = await exportAccountBackupJson(user.uid);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `character-getter-${user.uid}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setOpen(false);
    flashStatus("Backup exported.");
  }

  const displayName = user?.displayName || "Local Guest";
  const statusLabel = isGuest
    ? "Guest"
    : user?.authProvider === "local"
      ? "Local Account"
      : "Synced Account";

  const otherAccounts = accounts.filter((a) => a.uid !== user?.uid);

  return (
    <div ref={menuRef} className="relative flex items-center gap-2 shrink-0">
      {statusToast && (
        <span className="hidden xl:inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-medium">
          {statusToast}
        </span>
      )}

      {isGuest && (
        <Button
          type="button"
          size="sm"
          onClick={() => openAuthModal("signin")}
          className="h-9 px-3.5 text-sm gap-1.5 bg-[#D7B66D] hover:bg-[#F2D38A] text-[#101B35] font-semibold"
        >
          <LogIn className="w-4 h-4" />
          <span className="hidden sm:inline">Sign In</span>
        </Button>
      )}

      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#111c33]/90 border border-[#D7B66D]/30 hover:border-[#F2D38A]/60 transition-colors text-left"
      >
        {user?.photoURL ? (
          <img
            src={user.photoURL}
            alt={displayName}
            className="w-8 h-8 rounded-full object-cover border border-[#D7B66D]/50 shrink-0"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#D7B66D] to-[#F2D38A] text-[#101B35] flex items-center justify-center font-bold text-sm shrink-0">
            {getInitials(displayName)}
          </div>
        )}

        <div className="hidden md:block min-w-0 max-w-[150px]">
          <p className="text-sm font-bold text-[#F4F6FB] leading-tight truncate">{displayName}</p>
          <p className="text-xs font-mono text-[#AEBBD0] leading-tight flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                isGuest ? "bg-amber-400" : "bg-emerald-400"
              }`}
            />
            {statusLabel}
          </p>
        </div>

        <ChevronDown
          className={`w-4 h-4 text-[#AEBBD0] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          style={{ backgroundColor: "#0d1830" }}
          className="absolute right-0 top-full mt-2 w-80 rounded-xl border border-[#D7B66D]/50 bg-[#0d1830] shadow-[0_20px_50px_rgba(0,0,0,0.85)] ring-1 ring-black/60 p-2.5 space-y-1.5 z-[60] animate-in fade-in slide-in-from-top-1 duration-150"
        >
          {/* Current Account Summary */}
          <div className="px-3.5 py-3 rounded-lg bg-[#162647] border border-[#D7B66D]/25">
            <div className="flex items-center justify-between gap-2">
              <p className="text-base font-bold text-[#F4F6FB] truncate">{displayName}</p>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                  isGuest
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                    : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                }`}
              >
                {statusLabel}
              </span>
            </div>
            <p className="text-sm text-[#AEBBD0] truncate mt-1">
              {user?.email || "Stored privately in local IndexedDB"}
            </p>
          </div>

          {/* Primary Actions */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate("/settings/account");
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[15px] font-medium text-[#E5ECF6] hover:bg-[#1C3154] transition-colors"
          >
            <Settings className="w-4 h-4 text-[#F2D38A] shrink-0" />
            <span>Profile &amp; Account Settings</span>
          </button>

          {!isGuest && hasGuestData && (
            <button
              type="button"
              role="menuitem"
              onClick={handleMergeGuest}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[15px] font-medium text-emerald-300 hover:bg-emerald-500/15 transition-colors"
            >
              <GitMerge className="w-4 h-4 shrink-0" />
              <span>Merge Local Guest Data</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={handleExportBackup}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[15px] font-medium text-[#E5ECF6] hover:bg-[#1C3154] transition-colors"
          >
            <Download className="w-4 h-4 text-sky-400 shrink-0" />
            <span>Export Local Backup</span>
          </button>

          {/* Switch Account Section */}
          <div className="pt-2 mt-1 border-t border-[#D7B66D]/20 space-y-1">
            <p className="px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-[#9BB0CD] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Switch Account
            </p>

            {otherAccounts.map((acc) => (
              <button
                key={acc.uid}
                type="button"
                role="menuitem"
                onClick={async () => {
                  await switchAccount(acc.uid);
                  setOpen(false);
                  flashStatus(`Switched to ${acc.displayName}`);
                }}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg text-sm text-[#C5D2E4] hover:bg-[#1C3154] hover:text-[#F4F6FB] transition-colors"
              >
                <span className="truncate font-medium">{acc.displayName}</span>
                <span className="text-xs font-mono text-[#9BB0CD] shrink-0">
                  {acc.uid === GUEST_UID ? "Guest" : acc.authProvider}
                </span>
              </button>
            ))}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                openAuthModal(isGuest ? "register" : "signin");
              }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-sm font-semibold text-[#F2D38A] hover:bg-[#D7B66D]/15 transition-colors"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>{isGuest ? "Create Account / Sign In" : "Add / Switch Account"}</span>
            </button>
          </div>

          {/* Sign Out */}
          {!isGuest && (
            <div className="pt-2 mt-1 border-t border-[#D7B66D]/20">
              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  await logout();
                  setOpen(false);
                  flashStatus("Signed out to Local Guest.");
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[15px] font-medium text-rose-300 hover:bg-rose-500/15 transition-colors"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          )}

          {/* Local Privacy Footnote */}
          <div className="px-3.5 py-2 text-xs text-[#9BB0CD] flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Player data stays local in IndexedDB</span>
            <Check className="w-3.5 h-3.5 text-emerald-400 ml-auto shrink-0" />
          </div>
        </div>
      )}
    </div>
  );
}
