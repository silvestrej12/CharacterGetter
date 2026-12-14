import {
  Auth,
  GoogleAuthProvider,
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from "firebase/auth";
import { app, isFirebaseConfigured } from "@/lib/firebase/client";
import {
  AuthProviderType,
  CharacterGetterLocalDB,
  GUEST_UID,
  LocalUserRecord,
  localDb,
} from "@/lib/db/indexed-db";

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string;
  photoURL: string | null;
  authProvider: AuthProviderType;
  isAnonymous: boolean;
  createdAt: string;
  lastActive: string;
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Too short" | "Weak" | "Fair" | "Good" | "Strong";
  valid: boolean;
  message?: string;
}

let firebaseAuthInstance: Auth | null = null;

if (isFirebaseConfigured && app) {
  try {
    firebaseAuthInstance = getAuth(app);
  } catch {
    firebaseAuthInstance = null;
  }
}

export const firebaseAuth = firebaseAuthInstance;
export const isFirebaseAuthAvailable = Boolean(firebaseAuthInstance);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/**
 * Evaluates password strength for client-side registration & password change forms.
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (password.length < 6) {
    return {
      score: 0,
      label: "Too short",
      valid: false,
      message: "Password must be at least 6 characters long.",
    };
  }

  let score = 1;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;

  const clamped = Math.min(4, score) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, PasswordStrengthResult["label"]> = {
    1: "Weak",
    2: "Fair",
    3: "Good",
    4: "Strong",
  };
  return {
    score: clamped,
    label: labels[clamped],
    valid: true,
  };
}

/**
 * Converts Firebase Auth error codes or thrown errors into user-friendly messages.
 */
export function mapAuthError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";

  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Invalid email or password. Please check your credentials and try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password is too weak. Use at least 6 characters with mixed letters and numbers.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network unavailable. You can continue offline using a Local Account or Local Guest.";
    case "auth/popup-closed-by-user":
      return "Google sign-in popup was closed before completing.";
    case "auth/requires-recent-login":
      return "For security, please sign out and sign back in before completing this action.";
    default:
      return message || "Authentication failed. Please try again.";
  }
}

/**
 * Hashes a local-fallback password using Web Crypto SHA-256 with a per-email salt.
 */
export async function hashLocalPassword(email: string, password: string): Promise<string> {
  const input = `cg_local_v1:${email.trim().toLowerCase()}:${password}`;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Fallback deterministic hash for environments without Web Crypto subtle
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a_${(h >>> 0).toString(16)}`;
}

export function mapFirebaseUserToAppUser(fbUser: FirebaseUser): AppUser {
  const now = new Date().toISOString();
  const providerId = fbUser.providerData?.[0]?.providerId ?? "";
  const authProvider: AuthProviderType = fbUser.isAnonymous
    ? "guest"
    : providerId === "google.com"
      ? "google"
      : "email";

  return {
    uid: fbUser.uid,
    email: fbUser.email,
    displayName:
      fbUser.displayName ||
      (fbUser.email ? fbUser.email.split("@")[0] : fbUser.isAnonymous ? "Local Guest" : "Traveler"),
    photoURL: fbUser.photoURL,
    authProvider,
    isAnonymous: fbUser.isAnonymous,
    createdAt: fbUser.metadata?.creationTime
      ? new Date(fbUser.metadata.creationTime).toISOString()
      : now,
    lastActive: now,
  };
}

export function mapLocalRecordToAppUser(rec: LocalUserRecord): AppUser {
  return {
    uid: rec.uid,
    email: rec.email ?? null,
    displayName: rec.displayName,
    photoURL: rec.photoURL ?? null,
    authProvider: rec.authProvider,
    isAnonymous: rec.isAnonymous,
    createdAt: rec.createdAt,
    lastActive: rec.lastActive,
  };
}

/**
 * Upserts a user record in the local Dexie `users` store so account switching works offline.
 */
export async function upsertLocalUserRecord(
  user: AppUser,
  extra?: { passwordHash?: string },
  db: CharacterGetterLocalDB = localDb
): Promise<void> {
  if (!db) return;
  const existing = await db.users.where("uid").equals(user.uid).first();
  if (existing && existing.id !== undefined) {
    await db.users.update(existing.id, {
      email: user.email ?? existing.email,
      displayName: user.displayName,
      photoURL: user.photoURL ?? existing.photoURL,
      authProvider: user.authProvider,
      lastActive: new Date().toISOString(),
      isAnonymous: user.isAnonymous,
      ...(extra?.passwordHash ? { passwordHash: extra.passwordHash } : {}),
    });
  } else {
    await db.users.add({
      uid: user.uid,
      email: user.email ?? undefined,
      displayName: user.displayName,
      photoURL: user.photoURL ?? undefined,
      authProvider: user.authProvider,
      passwordHash: extra?.passwordHash,
      createdAt: user.createdAt,
      lastActive: user.lastActive,
      isAnonymous: user.isAnonymous,
    });
  }
}

function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine !== false;
}

export async function registerWithEmailService(
  email: string,
  password: string,
  displayName: string,
  db: CharacterGetterLocalDB = localDb
): Promise<AppUser> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim() || cleanEmail.split("@")[0] || "Traveler";

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  const strength = evaluatePasswordStrength(password);
  if (!strength.valid) {
    throw new Error(strength.message ?? "Password is too weak.");
  }

  // Prefer Firebase Auth when configured & online
  if (firebaseAuth && isOnline()) {
    try {
      const cred = await createUserWithEmailAndPassword(firebaseAuth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: cleanName });
      const appUser = {
        ...mapFirebaseUserToAppUser(cred.user),
        displayName: cleanName,
      };
      await upsertLocalUserRecord(appUser, undefined, db);
      return appUser;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      // Only fall back to local account on network failure or auth-disabled-in-project
      if (
        code !== "auth/network-request-failed" &&
        code !== "auth/operation-not-allowed" &&
        code !== "auth/configuration-not-found"
      ) {
        throw new Error(mapAuthError(err));
      }
    }
  }

  // Local multi-profile fallback (offline or Firebase Auth unconfigured)
  if (db) {
    const existing = await db.users.where("email").equals(cleanEmail).first();
    if (existing) {
      throw new Error("An account with this email already exists. Try signing in instead.");
    }
  }

  const now = new Date().toISOString();
  const passwordHash = await hashLocalPassword(cleanEmail, password);
  const uid = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const appUser: AppUser = {
    uid,
    email: cleanEmail,
    displayName: cleanName,
    photoURL: null,
    authProvider: "local",
    isAnonymous: false,
    createdAt: now,
    lastActive: now,
  };
  await upsertLocalUserRecord(appUser, { passwordHash }, db);
  return appUser;
}

export async function loginWithEmailService(
  email: string,
  password: string,
  db: CharacterGetterLocalDB = localDb
): Promise<AppUser> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error("Please enter both your email and password.");
  }

  // 1. Check if this is an offline/local account stored in Dexie first
  if (db) {
    const localRec = await db.users.where("email").equals(cleanEmail).first();
    if (localRec && localRec.authProvider === "local" && localRec.passwordHash) {
      const hash = await hashLocalPassword(cleanEmail, password);
      if (hash !== localRec.passwordHash) {
        throw new Error("Invalid email or password. Please check your credentials and try again.");
      }
      const user = mapLocalRecordToAppUser({
        ...localRec,
        lastActive: new Date().toISOString(),
      });
      await upsertLocalUserRecord(user, undefined, db);
      return user;
    }
  }

  // 2. Try Firebase Auth if configured & online
  if (firebaseAuth && isOnline()) {
    try {
      const cred = await signInWithEmailAndPassword(firebaseAuth, cleanEmail, password);
      const user = mapFirebaseUserToAppUser(cred.user);
      await upsertLocalUserRecord(user, undefined, db);
      return user;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }

  throw new Error(
    "Invalid email or password, or you are currently offline. You can continue as a Local Guest or create a Local Account."
  );
}

export async function loginWithGoogleService(
  db: CharacterGetterLocalDB = localDb
): Promise<AppUser> {
  if (!firebaseAuth) {
    throw new Error(
      "Google Sign-In requires Firebase Auth configuration (VITE_FIREBASE_API_KEY). You can still use Email or Local Guest accounts."
    );
  }
  if (!isOnline()) {
    throw new Error("Google Sign-In requires an internet connection.");
  }
  try {
    const cred = await signInWithPopup(firebaseAuth, googleProvider);
    const user = mapFirebaseUserToAppUser(cred.user);
    await upsertLocalUserRecord(user, undefined, db);
    return user;
  } catch (err) {
    throw new Error(mapAuthError(err));
  }
}

export async function signInGuestService(
  db: CharacterGetterLocalDB = localDb
): Promise<AppUser> {
  if (firebaseAuth && isOnline()) {
    try {
      const cred = await signInAnonymously(firebaseAuth);
      const user = {
        ...mapFirebaseUserToAppUser(cred.user),
        uid: GUEST_UID, // Always bind anonymous guest to the canonical local guest workspace
        displayName: "Local Guest",
        isAnonymous: true,
        authProvider: "guest" as const,
      };
      await upsertLocalUserRecord(user, undefined, db);
      return user;
    } catch {
      // Fall back silently to local guest
    }
  }

  const now = new Date().toISOString();
  const guest: AppUser = {
    uid: GUEST_UID,
    email: null,
    displayName: "Local Guest",
    photoURL: null,
    authProvider: "guest",
    isAnonymous: true,
    createdAt: now,
    lastActive: now,
  };
  await upsertLocalUserRecord(guest, undefined, db);
  return guest;
}

export async function logoutService(): Promise<void> {
  if (firebaseAuth && firebaseAuth.currentUser) {
    try {
      await signOut(firebaseAuth);
    } catch {
      // Continue local logout even if offline
    }
  }
}

export async function resetPasswordService(email: string): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  if (firebaseAuth && isOnline()) {
    try {
      await sendPasswordResetEmail(firebaseAuth, cleanEmail);
      return `Password reset email sent to ${cleanEmail}. Check your inbox.`;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }
  throw new Error(
    "Password recovery emails require an online Firebase Auth connection. Local-only accounts can change their password directly in Account Settings."
  );
}

export async function updateUserProfileService(
  currentUser: AppUser,
  updates: { displayName?: string; photoURL?: string | null },
  db: CharacterGetterLocalDB = localDb
): Promise<AppUser> {
  const nextName = updates.displayName?.trim() || currentUser.displayName;
  const nextPhoto = updates.photoURL !== undefined ? updates.photoURL : currentUser.photoURL;

  if (firebaseAuth && firebaseAuth.currentUser && firebaseAuth.currentUser.uid === currentUser.uid) {
    try {
      await updateProfile(firebaseAuth.currentUser, {
        displayName: nextName,
        photoURL: nextPhoto ?? null,
      });
    } catch {
      // Still persist locally if offline
    }
  }

  const updated: AppUser = {
    ...currentUser,
    displayName: nextName,
    photoURL: nextPhoto ?? null,
    lastActive: new Date().toISOString(),
  };
  await upsertLocalUserRecord(updated, undefined, db);
  return updated;
}

export async function changePasswordService(
  currentUser: AppUser,
  newPassword: string,
  db: CharacterGetterLocalDB = localDb
): Promise<void> {
  const strength = evaluatePasswordStrength(newPassword);
  if (!strength.valid) {
    throw new Error(strength.message ?? "Password is too weak.");
  }

  if (
    currentUser.authProvider === "email" &&
    firebaseAuth &&
    firebaseAuth.currentUser &&
    firebaseAuth.currentUser.uid === currentUser.uid
  ) {
    try {
      await updatePassword(firebaseAuth.currentUser, newPassword);
      return;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }

  if (currentUser.authProvider === "local" && currentUser.email && db) {
    const hash = await hashLocalPassword(currentUser.email, newPassword);
    await upsertLocalUserRecord(currentUser, { passwordHash: hash }, db);
    return;
  }

  throw new Error("Password changes are only supported for Email and Local accounts.");
}

export async function deleteAccountService(
  currentUser: AppUser,
  db: CharacterGetterLocalDB = localDb
): Promise<void> {
  if (currentUser.uid === GUEST_UID) {
    throw new Error("The default Local Guest profile cannot be deleted.");
  }

  if (firebaseAuth && firebaseAuth.currentUser && firebaseAuth.currentUser.uid === currentUser.uid) {
    try {
      await deleteUser(firebaseAuth.currentUser);
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }

  if (db) {
    await db.users.where("uid").equals(currentUser.uid).delete();
    await db.accountSnapshots.delete(currentUser.uid);
  }
}

export function subscribeToFirebaseAuth(
  callback: (user: AppUser | null) => void
): () => void {
  if (!firebaseAuth) return () => {};
  return onAuthStateChanged(firebaseAuth, (fbUser) => {
    if (!fbUser) {
      callback(null);
      return;
    }
    callback(mapFirebaseUserToAppUser(fbUser));
  });
}
