"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserCircle2,
  X,
} from "lucide-react";
import { useAuth, AuthModalTab } from "@/contexts/AuthContext";
import { evaluatePasswordStrength, isFirebaseAuthAvailable } from "@/lib/auth/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function GoogleIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.86-3c-.98.66-2.23 1.06-3.42 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
    </svg>
  );
}

const STRENGTH_COLORS = [
  "bg-muted",
  "bg-rose-500",
  "bg-amber-500",
  "bg-sky-400",
  "bg-emerald-500",
];

export function AuthModal() {
  const {
    authModalOpen,
    authModalTab,
    closeAuthModal,
    login,
    register,
    loginWithGoogle,
    resetPassword,
    switchToGuest,
    error,
    clearError,
  } = useAuth();

  const [tab, setTab] = React.useState<AuthModalTab>(authModalTab);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [displayName, setDisplayName] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(null);
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (authModalOpen) {
      setTab(authModalTab);
      setLocalError(null);
      setInfoMessage(null);
      setPassword("");
      setConfirmPassword("");
    }
  }, [authModalOpen, authModalTab]);

  // Lock background scroll & close on Escape
  React.useEffect(() => {
    if (!authModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) closeAuthModal();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [authModalOpen, submitting, closeAuthModal]);

  if (!authModalOpen || typeof document === "undefined") return null;

  const strength = evaluatePasswordStrength(password);
  const activeError = localError || error;

  function switchTab(next: AuthModalTab) {
    setTab(next);
    setLocalError(null);
    setInfoMessage(null);
    clearError();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    clearError();

    if (tab === "forgot") {
      setSubmitting(true);
      try {
        const msg = await resetPassword(email);
        setInfoMessage(msg);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : "Failed to send reset email.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (tab === "register") {
      if (!strength.valid) {
        setLocalError(strength.message ?? "Password must be at least 6 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setLocalError("Passwords do not match.");
        return;
      }
      setSubmitting(true);
      try {
        await register(email, password, displayName);
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : "Registration failed.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Sign in
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    setLocalError(null);
    setInfoMessage(null);
    clearError();
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Google Sign-In failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGuest() {
    setSubmitting(true);
    try {
      await switchToGuest();
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="cg-modal-backdrop z-[110] flex items-center justify-center p-4 sm:p-6 overscroll-contain animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) closeAuthModal();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Traveler Account Sign In"
        className="genshin-modal w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-6 py-5 border-b border-[#D7B66D]/25 bg-[#101B35]/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F2D38A] to-[#A68B61] flex items-center justify-center text-[#101B35] shrink-0">
              <UserCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-2xl font-bold text-[#F4F6FB] leading-tight">
                {tab === "register"
                  ? "Create Traveler Account"
                  : tab === "forgot"
                    ? "Reset Password"
                    : "Sign In to Character Getter"}
              </h2>
              <p className="text-sm text-[#AEBBD0] mt-0.5">
                Local-first privacy · Your player data stays in your browser
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={submitting}
            onClick={closeAuthModal}
            aria-label="Close authentication modal"
            className="h-9 w-9 shrink-0"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
          {/* Tabs (Sign In / Create Account) */}
          {tab !== "forgot" && (
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0c152a]/80 border border-[#D7B66D]/25"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === "signin"}
                onClick={() => switchTab("signin")}
                className={`py-2.5 rounded-lg text-base font-semibold transition-all ${
                  tab === "signin"
                    ? "bg-[#D7B66D]/25 text-[#F2D38A] border border-[#D7B66D]/50"
                    : "text-[#AEBBD0] hover:text-[#F4F6FB] border border-transparent"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "register"}
                onClick={() => switchTab("register")}
                className={`py-2.5 rounded-lg text-base font-semibold transition-all ${
                  tab === "register"
                    ? "bg-[#D7B66D]/25 text-[#F2D38A] border border-[#D7B66D]/50"
                    : "text-[#AEBBD0] hover:text-[#F4F6FB] border border-transparent"
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Error & Info Banners */}
          {activeError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-sm text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{activeError}</span>
            </div>
          )}

          {infoMessage && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-sm text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === "register" && (
              <div className="space-y-1.5">
                <label htmlFor="auth-display-name" className="text-sm font-semibold text-[#C5D2E4]">
                  Display Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="auth-display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g., Lumine or Cymieus"
                    className="pl-10 h-12 text-base"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="text-sm font-semibold text-[#C5D2E4]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="traveler@teyvat.archive"
                  className="pl-10 h-12 text-base"
                />
              </div>
            </div>

            {tab !== "forgot" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="text-sm font-semibold text-[#C5D2E4]">
                    Password
                  </label>
                  {tab === "signin" && (
                    <button
                      type="button"
                      onClick={() => switchTab("forgot")}
                      className="text-sm text-[#F2D38A] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete={tab === "register" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="pl-10 pr-10 h-12 text-base"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Password Strength Meter (Create Account) */}
                {tab === "register" && password.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-2 rounded-full transition-colors ${
                            strength.score >= step ? STRENGTH_COLORS[strength.score] : "bg-muted/50"
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-sm text-[#AEBBD0] flex justify-between">
                      <span>Password strength:</span>
                      <span className="font-semibold text-[#F4F6FB]">{strength.label}</span>
                    </p>
                  </div>
                )}
              </div>
            )}

            {tab === "register" && (
              <div className="space-y-1.5">
                <label htmlFor="auth-confirm-password" className="text-sm font-semibold text-[#C5D2E4]">
                  Confirm Password
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="auth-confirm-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="pl-10 h-12 text-base"
                  />
                </div>
                {confirmPassword.length > 0 && confirmPassword !== password && (
                  <p className="text-sm text-rose-400">Passwords do not match.</p>
                )}
              </div>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className="w-full h-12 bg-[#D7B66D] hover:bg-[#F2D38A] text-[#101B35] font-bold text-base gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {tab === "register"
                ? "Create Account & Keep Local Data"
                : tab === "forgot"
                  ? "Send Password Reset Email"
                  : "Sign In"}
            </Button>

            {tab === "forgot" && (
              <button
                type="button"
                onClick={() => switchTab("signin")}
                className="w-full text-center text-sm text-[#AEBBD0] hover:text-[#F2D38A]"
              >
                ← Back to Sign In
              </button>
            )}
          </form>

          {/* Divider & Alternative Sign-In Options */}
          {tab !== "forgot" && (
            <>
              <div className="relative flex items-center justify-center">
                <div className="border-t border-[#D7B66D]/20 w-full" />
                <span className="px-3 text-sm text-[#AEBBD0] bg-[#132240] shrink-0">or</span>
                <div className="border-t border-[#D7B66D]/20 w-full" />
              </div>

              <div className="space-y-2.5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={handleGoogle}
                  className="w-full h-12 gap-2.5 text-base border-[#D7B66D]/35 bg-[#172746]/80 hover:bg-[#1C3154] text-[#F4F6FB]"
                >
                  <GoogleIcon className="w-5 h-5" />
                  <span>Continue with Google</span>
                  {!isFirebaseAuthAvailable && (
                    <span className="text-xs font-mono text-[#AEBBD0]">(Requires Firebase)</span>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  disabled={submitting}
                  onClick={handleGuest}
                  className="w-full h-11 text-base text-[#C5D2E4] hover:text-[#F2D38A] border border-border/50"
                >
                  Continue as Local Guest
                </Button>
              </div>

              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#101B35]/70 border border-[#D7B66D]/20 text-sm text-[#AEBBD0]">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Local-First Guarantee:</strong> Your pity, wish history, inventory, and characters remain privately stored in IndexedDB on this device. Creating an account automatically preserves and links your existing guest data.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
