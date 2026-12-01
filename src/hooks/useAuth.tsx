import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { ensureFirestoreUserProfile } from '../services/firestoreService';
import {
  analysisService,
  type AccountMeResponse,
  type ServerPlanConfig,
  type ServerSubscriptionRecord,
  type ServerUserAccount,
} from '../services/analysisService';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  account: ServerUserAccount | null;
  subscription: ServerSubscriptionRecord | null;
  activePlan: ServerPlanConfig | null;
  projectCount: number;
  isAdmin: boolean;
  refreshAccount: () => Promise<AccountMeResponse | null>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [account, setAccount] = useState<ServerUserAccount | null>(null);
  const [subscription, setSubscription] = useState<ServerSubscriptionRecord | null>(null);
  const [activePlan, setActivePlan] = useState<ServerPlanConfig | null>(null);
  const [projectCount, setProjectCount] = useState(0);

  const refreshAccount = useCallback(async (): Promise<AccountMeResponse | null> => {
    if (!auth.currentUser) {
      setAccount(null);
      setSubscription(null);
      setActivePlan(null);
      setProjectCount(0);
      return null;
    }
    try {
      const me = await analysisService.getAccountMe();
      setAccount(me.account);
      setSubscription(me.subscription);
      setActivePlan(me.plan);
      setProjectCount(me.projectCount);
      return me;
    } catch (err) {
      console.warn('[PixelForge Auth] Failed to hydrate server account:', err);
      return null;
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const me = await analysisService.getAccountMe();
          setAccount(me.account);
          setSubscription(me.subscription);
          setActivePlan(me.plan);
          setProjectCount(me.projectCount);

          // Mirror user profile & subscription into Firestore (obeying firestore.rules)
          void ensureFirestoreUserProfile({
            uid: user.uid,
            email: user.email || me.account.email,
            displayName: user.displayName || me.account.displayName,
            photoUrl: user.photoURL || me.account.photoUrl,
            isAdmin: me.account.role === 'ADMIN',
          });
        } catch {
          setAccount(null);
          setSubscription(null);
          setActivePlan(null);
        }
      } else {
        setAccount(null);
        setSubscription(null);
        setActivePlan(null);
        setProjectCount(0);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signUpWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (displayName.trim()) {
        await updateProfile(credential.user, { displayName: displayName.trim() });
      }
      try {
        await sendEmailVerification(credential.user);
      } catch {
        // Verification email is best-effort
      }
    },
    []
  );

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setAccount(null);
    setSubscription(null);
    setActivePlan(null);
    setProjectCount(0);
  }, []);

  const isAdmin = account?.role === 'ADMIN';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        authReady,
        account,
        subscription,
        activePlan,
        projectCount,
        isAdmin,
        refreshAccount,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return ctx;
}
