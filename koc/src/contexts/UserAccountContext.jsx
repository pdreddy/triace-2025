import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { onValue, ref, update } from 'firebase/database';

import { auth, db } from '../firebase';
import { ACCOUNT_PATHS } from '../firebasePaths';
import * as UserAccountService from '../services/UserAccountService';
import { getClaimedRosterForUid, getLatestClaimRequest } from '../services/ClaimService';

const UserAccountContext = createContext(null);

/**
 * Tracks the end-user (Email/Password) Firebase account and its master record.
 * Deliberately separate from the existing captain/admin AuthContext so this is
 * fully additive: anonymous guests and captain/admin sessions are untouched.
 */
export function UserAccountProvider({ children }) {
  const [account, setAccount] = useState(null);      // Firebase user (non-anonymous) or null
  const [masterUser, setMasterUser] = useState(null); // masterPprcUsers/{uid}
  const [authReady, setAuthReady] = useState(false);
  const masterUnsubRef = useRef(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      // Only real email/password accounts count as "logged in" here; anonymous
      // guest sessions used purely for DB access are ignored.
      const realUser = user && !user.isAnonymous ? user : null;
      setAccount(realUser);
      setAuthReady(true);

      if (masterUnsubRef.current) { masterUnsubRef.current(); masterUnsubRef.current = null; }
      if (realUser) {
        const mref = ref(db, `${ACCOUNT_PATHS.masterUsers}/${realUser.uid}`);
        masterUnsubRef.current = onValue(mref, (snap) => setMasterUser(snap.exists() ? snap.val() : null));
      } else {
        setMasterUser(null);
      }
    });
    return () => {
      unsub();
      if (masterUnsubRef.current) { masterUnsubRef.current(); masterUnsubRef.current = null; }
    };
  }, []);

  // Finalize existing-player links for both flows:
  // 1) the direct self-service claim writes claimedRosters immediately, and
  // 2) the admin-approved path exposes an approved claim request later.
  // In both cases the signed-in user self-heals their owner-scoped master record.
  useEffect(() => {
    if (!account?.uid || !masterUser || masterUser.playerId) return;
    let cancelled = false;
    (async () => {
      const claimedRoster = await getClaimedRosterForUid(account.uid);
      if (!cancelled && claimedRoster?.playerId) {
        await update(ref(db), {
          [`${ACCOUNT_PATHS.masterUsers}/${account.uid}/playerId`]: claimedRoster.playerId,
          [`${ACCOUNT_PATHS.masterUsers}/${account.uid}/profileCompleted`]: true,
          [`${ACCOUNT_PATHS.masterUsers}/${account.uid}/updatedAt`]: Date.now()
        }).catch(() => {});
        return;
      }
      const req = await getLatestClaimRequest(account.uid);
      if (cancelled || !req || req.status !== 'approved' || !req.assignedPlayerId) return;
      await update(ref(db), {
        [`${ACCOUNT_PATHS.masterUsers}/${account.uid}/playerId`]: req.assignedPlayerId,
        [`${ACCOUNT_PATHS.masterUsers}/${account.uid}/profileCompleted`]: true,
        [`${ACCOUNT_PATHS.masterUsers}/${account.uid}/seedRating`]: Number(req.target?.rating) || 0,
        [`${ACCOUNT_PATHS.masterUsers}/${account.uid}/updatedAt`]: Date.now()
      }).catch(() => {});
    })();
    return () => { cancelled = true; };
  }, [account, masterUser]);

  const signUp = useCallback((payload) => UserAccountService.signUp(payload), []);
  const login = useCallback((payload) => UserAccountService.loginWithEmail(payload), []);
  const logout = useCallback(async () => {
    setMasterUser(null);
    setAccount(null);
    await UserAccountService.logoutUser();
  }, []);
  const resendVerification = useCallback(() => UserAccountService.resendVerificationEmail(), []);
  const refreshVerification = useCallback(async () => {
    const verified = await UserAccountService.refreshEmailVerified();
    setAccount((prev) => (prev ? { ...prev, emailVerified: verified } : prev));
    return verified;
  }, []);

  const value = useMemo(() => ({
    account,
    masterUser,
    authReady,
    isSignedIn: !!account,
    emailVerified: !!account?.emailVerified,
    needsOnboarding: !!account && !!masterUser && !masterUser.playerId && masterUser.role === 'user',
    signUp,
    login,
    logout,
    resendVerification,
    refreshVerification
  }), [account, masterUser, authReady, signUp, login, logout, resendVerification, refreshVerification]);

  return <UserAccountContext.Provider value={value}>{children}</UserAccountContext.Provider>;
}

export function useUserAccount() {
  const ctx = useContext(UserAccountContext);
  if (!ctx) throw new Error('useUserAccount must be used within UserAccountProvider');
  return ctx;
}
