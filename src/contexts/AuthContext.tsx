import * as React from "react";
import {
  AppUser,
  changePasswordService,
  deleteAccountService,
  isFirebaseAuthAvailable,
  loginWithEmailService,
  loginWithGoogleService,
  logoutService,
  mapLocalRecordToAppUser,
  registerWithEmailService,
  resetPasswordService,
  subscribeToFirebaseAuth,
  updateUserProfileService,
  upsertLocalUserRecord,
} from "@/lib/auth/firebase";
import {
  CharacterGetterLocalDB,
  GUEST_UID,
  localDb,
} from "@/lib/db/indexed-db";
import {
  MergeGuestResult,
  ensureGuestUser,
  hasGuestDataToMerge,
  mergeGuestDataIntoAccount,
  switchActiveAccountWorkspace,
} from "@/lib/db/account-migration";

const ACTIVE_UID_STORAGE_KEY = "cg_active_user_uid_v1";

export type AuthModalTab = "signin" | "register" | "forgot";

export interface AuthContextValue {
  user: AppUser | null;
  accounts: AppUser[];
  loading: boolean;
  isGuest: boolean;
  authMode: "firebase" | "local";
  error: string | null;
  hasGuestData: boolean;
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  login: (email: string, password: string) => Promise<AppUser>;
  register: (email: string, password: string, displayName: string) => Promise<AppUser>;
  loginWithGoogle: () => Promise<AppUser>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<string>;
  switchToGuest: () => Promise<void>;
  switchAccount: (uid: string) => Promise<void>;
  mergeGuestData: () => Promise<MergeGuestResult>;
  updateUserProfile: (updates: { displayName?: string; photoURL?: string | null }) => Promise<AppUser>;
  changePassword: (newPassword: string) => Promise<void>;
  deleteAccount: () => Promise<void>;
  openAuthModal: (tab?: AuthModalTab) => void;
  closeAuthModal: () => void;
  clearError: () => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

function makeDefaultGuestUser(): AppUser {
  const now = new Date().toISOString();
  return {
    uid: GUEST_UID,
    email: null,
    displayName: "Local Guest",
    photoURL: null,
    authProvider: "guest",
    isAnonymous: true,
    createdAt: now,
    lastActive: now,
  };
}

export function AuthProvider({
  children,
  db = localDb,
}: {
  children: React.ReactNode;
  db?: CharacterGetterLocalDB;
}) {
  const [user, setUser] = React.useState<AppUser | null>(makeDefaultGuestUser);
  const [accounts, setAccounts] = React.useState<AppUser[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [hasGuestData, setHasGuestData] = React.useState(false);
  const [authModalOpen, setAuthModalOpen] = React.useState(false);
  const [authModalTab, setAuthModalTab] = React.useState<AuthModalTab>("signin");

  const activeUidRef = React.useRef<string>(GUEST_UID);

  const refreshAccountsAndGuestState = React.useCallback(async () => {
    if (!db) return;
    try {
      await ensureGuestUser(db);
      const recs = await db.users.toArray();
      setAccounts(recs.map(mapLocalRecordToAppUser));
      const guestPending = await hasGuestDataToMerge(db);
      setHasGuestData(guestPending);
    } catch {
      // Ignore IndexedDB unavailability (e.g., jsdom tests without fake-indexeddb)
    }
  }, [db]);

  const persistActiveUid = React.useCallback(
    async (uid: string) => {
      activeUidRef.current = uid;
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(ACTIVE_UID_STORAGE_KEY, uid);
        }
        if (db) {
          await db.settings.put({
            key: "active_user_uid",
            value: uid,
            updatedAt: new Date().toISOString(),
          });
        }
      } catch {
        // ignore storage errors
      }
    },
    [db]
  );

  // Initialize active user from Dexie / localStorage on mount
  React.useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        if (db) {
          await ensureGuestUser(db);
          const storedUid =
            (typeof window !== "undefined"
              ? window.localStorage.getItem(ACTIVE_UID_STORAGE_KEY)
              : null) || GUEST_UID;

          const matched = await db.users.where("uid").equals(storedUid).first();
          const initialUser = matched ? mapLocalRecordToAppUser(matched) : makeDefaultGuestUser();

          if (!cancelled) {
            activeUidRef.current = initialUser.uid;
            setUser(initialUser);
          }
          await refreshAccountsAndGuestState();
        }
      } catch {
        if (!cancelled) {
          setUser(makeDefaultGuestUser());
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    init();

    // Listen to Firebase Auth state changes if Firebase Auth is active
    const unsubscribe = subscribeToFirebaseAuth(async (fbUser) => {
      if (cancelled || !fbUser) return;
      if (fbUser.isAnonymous) return;
      try {
        await upsertLocalUserRecord(fbUser, undefined, db);
        const prevUid = activeUidRef.current;
        if (prevUid !== fbUser.uid) {
          await switchActiveAccountWorkspace(prevUid, fbUser.uid, db);
        }
        await persistActiveUid(fbUser.uid);
        if (!cancelled) {
          setUser(fbUser);
        }
        await refreshAccountsAndGuestState();
      } catch {
        // ignore sync errors
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [db, persistActiveUid, refreshAccountsAndGuestState]);

  const activateUser = React.useCallback(
    async (nextUser: AppUser, autoMergeGuest = false) => {
      const prevUid = activeUidRef.current;
      try {
        if (db) {
          await switchActiveAccountWorkspace(prevUid, nextUser.uid, db);
          if (autoMergeGuest && nextUser.uid !== GUEST_UID) {
            await mergeGuestDataIntoAccount(nextUser.uid, db);
          }
        }
      } catch {
        // Preserve auth state even if workspace snapshot fails
      }
      await persistActiveUid(nextUser.uid);
      setUser(nextUser);
      await refreshAccountsAndGuestState();
    },
    [db, persistActiveUid, refreshAccountsAndGuestState]
  );

  const login = React.useCallback(
    async (email: string, password: string): Promise<AppUser> => {
      setError(null);
      try {
        const loggedIn = await loginWithEmailService(email, password, db);
        await activateUser(loggedIn, false);
        setAuthModalOpen(false);
        return loggedIn;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Sign in failed.";
        setError(msg);
        throw err;
      }
    },
    [activateUser, db]
  );

  const register = React.useCallback(
    async (email: string, password: string, displayName: string): Promise<AppUser> => {
      setError(null);
      try {
        const created = await registerWithEmailService(email, password, displayName, db);
        // Seamlessly merge existing local guest data into the brand-new account on first sign-up
        await activateUser(created, true);
        setAuthModalOpen(false);
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Registration failed.";
        setError(msg);
        throw err;
      }
    },
    [activateUser, db]
  );

  const loginWithGoogle = React.useCallback(async (): Promise<AppUser> => {
    setError(null);
    try {
      const loggedIn = await loginWithGoogleService(db);
      await activateUser(loggedIn, false);
      setAuthModalOpen(false);
      return loggedIn;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Google Sign-In failed.";
      setError(msg);
      throw err;
    }
  }, [activateUser, db]);

  const switchToGuest = React.useCallback(async (): Promise<void> => {
    setError(null);
    const guestRec = db ? await ensureGuestUser(db) : null;
    const guestUser = guestRec ? mapLocalRecordToAppUser(guestRec) : makeDefaultGuestUser();
    await activateUser(guestUser, false);
    setAuthModalOpen(false);
  }, [activateUser, db]);

  const logout = React.useCallback(async (): Promise<void> => {
    setError(null);
    await logoutService();
    await switchToGuest();
  }, [switchToGuest]);

  const switchAccount = React.useCallback(
    async (uid: string): Promise<void> => {
      setError(null);
      if (uid === GUEST_UID) {
        await switchToGuest();
        return;
      }
      if (!db) return;
      const rec = await db.users.where("uid").equals(uid).first();
      if (!rec) {
        setError("Selected account was not found locally.");
        return;
      }
      await activateUser(mapLocalRecordToAppUser(rec), false);
    },
    [activateUser, db, switchToGuest]
  );

  const mergeGuestData = React.useCallback(async (): Promise<MergeGuestResult> => {
    if (!user || user.uid === GUEST_UID) {
      return {
        merged: false,
        targetUid: GUEST_UID,
        counts: {
          profiles: 0,
          resources: 0,
          characters: 0,
          weapons: 0,
          wishHistory: 0,
          bannerTracking: 0,
          characterTargets: 0,
        },
      };
    }
    const result = await mergeGuestDataIntoAccount(user.uid, db);
    await refreshAccountsAndGuestState();
    return result;
  }, [db, refreshAccountsAndGuestState, user]);

  const resetPassword = React.useCallback(async (email: string): Promise<string> => {
    setError(null);
    try {
      return await resetPasswordService(email);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Password reset failed.";
      setError(msg);
      throw err;
    }
  }, []);

  const updateUserProfile = React.useCallback(
    async (updates: { displayName?: string; photoURL?: string | null }): Promise<AppUser> => {
      if (!user) throw new Error("No active user.");
      setError(null);
      const updated = await updateUserProfileService(user, updates, db);
      setUser(updated);
      await refreshAccountsAndGuestState();
      return updated;
    },
    [db, refreshAccountsAndGuestState, user]
  );

  const changePassword = React.useCallback(
    async (newPassword: string): Promise<void> => {
      if (!user) throw new Error("No active user.");
      setError(null);
      try {
        await changePasswordService(user, newPassword, db);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to change password.";
        setError(msg);
        throw err;
      }
    },
    [db, user]
  );

  const deleteAccount = React.useCallback(async (): Promise<void> => {
    if (!user) return;
    setError(null);
    try {
      await deleteAccountService(user, db);
      await switchToGuest();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete account.";
      setError(msg);
      throw err;
    }
  }, [db, switchToGuest, user]);

  const openAuthModal = React.useCallback((tab: AuthModalTab = "signin") => {
    setError(null);
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = React.useCallback(() => {
    setError(null);
    setAuthModalOpen(false);
  }, []);

  const clearError = React.useCallback(() => setError(null), []);

  const isGuest = !user || user.isAnonymous || user.uid === GUEST_UID;

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      accounts,
      loading,
      isGuest,
      authMode: isFirebaseAuthAvailable ? "firebase" : "local",
      error,
      hasGuestData,
      authModalOpen,
      authModalTab,
      login,
      register,
      loginWithGoogle,
      logout,
      resetPassword,
      switchToGuest,
      switchAccount,
      mergeGuestData,
      updateUserProfile,
      changePassword,
      deleteAccount,
      openAuthModal,
      closeAuthModal,
      clearError,
    }),
    [
      user,
      accounts,
      loading,
      isGuest,
      error,
      hasGuestData,
      authModalOpen,
      authModalTab,
      login,
      register,
      loginWithGoogle,
      logout,
      resetPassword,
      switchToGuest,
      switchAccount,
      mergeGuestData,
      updateUserProfile,
      changePassword,
      deleteAccount,
      openAuthModal,
      closeAuthModal,
      clearError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}

export function useOptionalAuth(): AuthContextValue | null {
  return React.useContext(AuthContext);
}
