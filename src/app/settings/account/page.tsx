"use client";

import * as React from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  GitMerge,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserCircle2,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { evaluatePasswordStrength } from "@/lib/auth/firebase";
import { GUEST_UID } from "@/lib/db/indexed-db";
import { exportAccountBackupJson } from "@/lib/db/account-migration";

export default function AccountSettingsPage() {
  const {
    user,
    accounts,
    isGuest,
    hasGuestData,
    openAuthModal,
    switchAccount,
    mergeGuestData,
    updateUserProfile,
    changePassword,
    deleteAccount,
    logout,
  } = useAuth();

  const [displayName, setDisplayName] = React.useState(user?.displayName ?? "Local Guest");
  const [photoURL, setPhotoURL] = React.useState(user?.photoURL ?? "");
  const [profileSaving, setProfileSaving] = React.useState(false);
  const [profileMessage, setProfileMessage] = React.useState<string | null>(null);

  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [passwordSaving, setPasswordSaving] = React.useState(false);
  const [passwordMessage, setPasswordMessage] = React.useState<string | null>(null);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);

  const [actionMessage, setActionMessage] = React.useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = React.useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    setDisplayName(user?.displayName ?? "Local Guest");
    setPhotoURL(user?.photoURL ?? "");
  }, [user?.uid, user?.displayName, user?.photoURL]);

  const strength = evaluatePasswordStrength(newPassword);
  const canChangePassword =
    !isGuest && (user?.authProvider === "email" || user?.authProvider === "local");

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMessage(null);
    try {
      await updateUserProfile({
        displayName: displayName.trim() || "Traveler",
        photoURL: photoURL.trim() || null,
      });
      setProfileMessage("Account profile updated.");
      setTimeout(() => setProfileMessage(null), 3500);
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);

    if (!strength.valid) {
      setPasswordError(strength.message ?? "Password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }

    setPasswordSaving(true);
    try {
      await changePassword(newPassword);
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Password updated successfully.");
      setTimeout(() => setPasswordMessage(null), 3500);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Failed to update password.");
    } finally {
      setPasswordSaving(false);
    }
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
    setActionMessage("Backup exported as JSON.");
    setTimeout(() => setActionMessage(null), 3500);
  }

  function handleClearCatalogCache() {
    try {
      const preserveKeys = new Set([
        "cg_active_user_uid_v1",
        "cg_display_scale",
        "cg_copyright_ack_v1",
        "cg_sidebar_collapsed_v1",
        "cg-theme",
      ]);
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && !preserveKeys.has(k)) keysToRemove.push(k);
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
      setActionMessage(`Cleared ${keysToRemove.length} cached catalog entries. Your account and IndexedDB player data were untouched.`);
    } catch {
      setActionMessage("Cache cleared.");
    }
    setTimeout(() => setActionMessage(null), 4000);
  }

  async function handleMergeGuest() {
    const res = await mergeGuestData();
    setActionMessage(
      res.merged
        ? "Merged local guest data (pity, wishes, inventory, targets) into this account."
        : "No unmerged guest records were found."
    );
    setTimeout(() => setActionMessage(null), 4000);
  }

  async function handleConfirmDelete() {
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") return;
    setDeleting(true);
    try {
      await deleteAccount();
      setShowDeleteConfirm(false);
      setDeleteConfirmText("");
      setActionMessage("Account removed. Switched back to Local Guest.");
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : "Failed to delete account.");
    } finally {
      setDeleting(false);
    }
  }

  const providerBadge =
    user?.authProvider === "google"
      ? "Google Account"
      : user?.authProvider === "email"
        ? "Email Account"
        : user?.authProvider === "local"
          ? "Local Account"
          : "Local Guest";

  return (
    <AppShell>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div>
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-gold-400 hover:underline mb-1"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Settings
          </Link>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Account &amp; Profile
          </h2>
          <p className="text-base text-muted-foreground mt-1">
            Manage your Traveler account, local multi-profile switching, and backup exports.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isGuest ? (
            <Button
              type="button"
              onClick={() => openAuthModal("register")}
              className="gap-2 bg-[#D7B66D] hover:bg-[#F2D38A] text-[#101B35] font-semibold"
            >
              <LogIn className="w-4 h-4" />
              Sign In / Create Account
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={() => logout()} className="gap-2">
              <LogOut className="w-4 h-4" />
              Sign Out
            </Button>
          )}
        </div>
      </div>

      {actionMessage && (
        <div className="flex items-center gap-2.5 p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-sm text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{actionMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Account Overview + Local Profiles */}
        <div className="space-y-5">
          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-4">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName}
                  className="w-16 h-16 rounded-2xl object-cover border border-[#D7B66D]/50 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#F2D38A] to-[#A68B61] flex items-center justify-center text-[#101B35] shrink-0">
                  <UserCircle2 className="w-9 h-9" />
                </div>
              )}
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-foreground truncate">
                  {user?.displayName || "Local Guest"}
                </h3>
                <p className="text-sm text-muted-foreground truncate">
                  {user?.email || "No email linked"}
                </p>
                <Badge
                  variant="outline"
                  className={`mt-1.5 text-xs ${
                    isGuest
                      ? "border-amber-500/40 text-amber-300 bg-amber-500/10"
                      : "border-emerald-500/40 text-emerald-300 bg-emerald-500/10"
                  }`}
                >
                  {providerBadge}
                </Badge>
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-border/60 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Account ID</span>
                <span className="font-mono text-foreground truncate max-w-[170px]">{user?.uid}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Created</span>
                <span className="font-mono text-foreground">
                  {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Storage Mode</span>
                <span className="text-emerald-400 font-semibold flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Local-First IndexedDB
                </span>
              </div>
            </div>
          </Card>

          {/* Multi-Profile Switcher */}
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Users className="w-4 h-4 text-gold-400" />
                Saved Profiles ({accounts.length})
              </h4>
              <button
                type="button"
                onClick={() => openAuthModal("register")}
                className="text-xs font-semibold text-gold-400 hover:underline"
              >
                + Add
              </button>
            </div>
            <div className="space-y-2">
              {accounts.map((acc) => {
                const isCurrent = acc.uid === user?.uid;
                return (
                  <button
                    key={acc.uid}
                    type="button"
                    disabled={isCurrent}
                    onClick={() => switchAccount(acc.uid)}
                    className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-lg border text-left transition-colors ${
                      isCurrent
                        ? "border-[#D7B66D]/55 bg-[#D7B66D]/15"
                        : "border-border/60 bg-background/40 hover:border-[#D7B66D]/35"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-foreground truncate">{acc.displayName}</p>
                      <p className="text-sm text-muted-foreground truncate">
                        {acc.email || (acc.uid === GUEST_UID ? "Default local guest" : acc.authProvider)}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-xs shrink-0">
                      {isCurrent ? "Active" : "Switch"}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Right 2 Columns: Edit Profile, Password, Data Management */}
        <div className="lg:col-span-2 space-y-6">
          {/* Edit Display Name / Avatar */}
          <Card className="p-6 space-y-4">
            <h3 className="text-lg font-bold text-foreground">Profile Details</h3>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="acc-display-name" className="text-sm font-semibold text-muted-foreground">
                    Display Name
                  </label>
                  <Input
                    id="acc-display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Traveler name"
                    className="h-11 text-base"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="acc-photo-url" className="text-sm font-semibold text-muted-foreground">
                    Avatar Image URL (Optional)
                  </label>
                  <Input
                    id="acc-photo-url"
                    type="url"
                    value={photoURL}
                    onChange={(e) => setPhotoURL(e.target.value)}
                    placeholder="https://..."
                    className="h-11 text-base"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                {profileMessage ? (
                  <span className="text-sm text-emerald-400">{profileMessage}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Changes save immediately to your local profile.
                  </span>
                )}
                <Button type="submit" disabled={profileSaving} className="gap-1.5">
                  <Save className="w-4 h-4" />
                  {profileSaving ? "Saving…" : "Save Profile"}
                </Button>
              </div>
            </form>
          </Card>

          {/* Change Password (Email / Local accounts only) */}
          {canChangePassword && (
            <Card className="p-6 space-y-4">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-gold-400" />
                Change Password
              </h3>
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="acc-new-pass" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      New Password
                    </label>
                    <Input
                      id="acc-new-pass"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="acc-confirm-pass" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Confirm Password
                    </label>
                    <Input
                      id="acc-confirm-pass"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                    />
                  </div>
                </div>
                {passwordError && <p className="text-sm text-rose-400">{passwordError}</p>}
                {passwordMessage && <p className="text-sm text-emerald-400">{passwordMessage}</p>}
                <div className="flex justify-end">
                  <Button type="submit" variant="outline" disabled={passwordSaving}>
                    {passwordSaving ? "Updating…" : "Update Password"}
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Data Management & Danger Zone */}
          <Card className="p-6 space-y-4">
            <h3 className="text-lg font-bold text-foreground">Data Management</h3>
            <p className="text-sm text-muted-foreground">
              Firebase Firestore is strictly used for shared game catalogs. All private player data (wishes, pity, inventory, characters, weapons) remains local-first in IndexedDB.
            </p>

            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={handleExportBackup} className="gap-2">
                <Download className="w-4 h-4 text-sky-400" />
                Export JSON Backup
              </Button>

              {!isGuest && hasGuestData && (
                <Button type="button" variant="outline" onClick={handleMergeGuest} className="gap-2">
                  <GitMerge className="w-4 h-4 text-emerald-400" />
                  Merge Local Guest Data
                </Button>
              )}

              <Button type="button" variant="outline" onClick={handleClearCatalogCache} className="gap-2">
                <RefreshCw className="w-4 h-4 text-gold-400" />
                Clear Local Cache (Keeps Account)
              </Button>
            </div>

            {!isGuest && (
              <div className="pt-4 mt-2 border-t border-rose-500/25 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      Delete Account
                    </h4>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Removes this account profile and returns you to Local Guest mode.
                    </p>
                  </div>
                  {!showDeleteConfirm && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowDeleteConfirm(true)}
                      className="border-rose-500/40 text-rose-300 hover:bg-rose-500/15 gap-1.5"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete Account
                    </Button>
                  )}
                </div>

                {showDeleteConfirm && (
                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 space-y-3">
                    <p className="text-sm text-rose-200">
                      Type <strong className="font-mono">DELETE</strong> below to confirm removing{" "}
                      <strong>{user?.displayName}</strong>.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder="Type DELETE"
                        className="max-w-xs h-10"
                      />
                      <Button
                        type="button"
                        disabled={deleting || deleteConfirmText.trim().toUpperCase() !== "DELETE"}
                        onClick={handleConfirmDelete}
                        className="bg-rose-600 hover:bg-rose-500 text-white"
                      >
                        {deleting ? "Deleting…" : "Confirm Delete"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setShowDeleteConfirm(false);
                          setDeleteConfirmText("");
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
