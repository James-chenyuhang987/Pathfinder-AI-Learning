import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { supabase, supabaseConfigurationError, authRedirectReady } from "@/api/supabaseClient";
import { recoveryUser, setRecoveryUser } from "@/lib/password-recovery";
import { queryClientInstance } from "@/lib/query-client";
import { isInvalidSessionError, isMissingSessionError, withAuthTimeout } from "@/lib/auth-errors";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [recovering, setRecovering] = useState(false);
  const authenticatedUserId = useRef(null);
  const sessionUserId = useRef(null);
  const requestVersion = useRef(0);
  const inFlight = useRef(null);
  const refreshTimer = useRef(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState(
    /** @type {{ type: string, message?: string } | null} */ (supabaseConfigurationError
      ? { type: "configuration", message: supabaseConfigurationError }
      : null),
  );

  const setAuthenticatedUser = useCallback((nextUser) => {
    const nextUserId = nextUser?.id ?? null;
    if (authenticatedUserId.current !== nextUserId) {
      queryClientInstance.clear();
      authenticatedUserId.current = nextUserId;
    }
    setRecovering(Boolean(nextUserId && recoveryUser() === nextUserId));
    setUser(nextUser);
  }, []);

  const invalidateRequests = useCallback(() => {
    requestVersion.current += 1;
    inFlight.current = null;
    clearTimeout(refreshTimer.current);
  }, []);

  const loadUser = useCallback((blocking = false) => {
    if (supabaseConfigurationError) {
      setIsLoadingAuth(false);
      return Promise.resolve(null);
    }
    if (blocking) setIsLoadingAuth(true);
    // Password completion and SIGNED_IN may request the same profile together.
    if (inFlight.current) return inFlight.current;
    const version = ++requestVersion.current;
    const request = (async () => {
      try {
        await authRedirectReady;
        if (version !== requestVersion.current) return null;
        const currentUser = await withAuthTimeout(base44.auth.me());
        if (version !== requestVersion.current) return null;
        if (recoveryUser() && recoveryUser() !== currentUser.id) setRecoveryUser(null);
        sessionUserId.current = currentUser.id;
        setAuthenticatedUser(currentUser);
        setAuthError(null);
        return currentUser;
      } catch (error) {
        if (version !== requestVersion.current) return null;
        if (isInvalidSessionError(error)) {
          if (!isMissingSessionError(error)) {
            // Clear only this session; other signed-in devices stay signed in.
            const { error: signOutError } = await withAuthTimeout(supabase.auth.signOut({ scope: "local" }));
            if (signOutError) throw signOutError;
          }
          if (version !== requestVersion.current) return null;
          sessionUserId.current = null;
          setRecoveryUser(null);
          setAuthenticatedUser(null);
          setAuthError(null);
          return null;
        }
        throw error;
      } finally {
        if (version === requestVersion.current) {
          inFlight.current = null;
          setIsLoadingAuth(false);
        }
      }
    })().catch((error) => {
      if (version === requestVersion.current) {
        setAuthError({ type: "authentication" });
      }
      throw error;
    });
    inFlight.current = request;
    return request;
  }, [setAuthenticatedUser]);

  const checkUserAuth = useCallback(() => loadUser(true).catch(() => null), [loadUser]);
  const refreshUser = useCallback(() => loadUser(), [loadUser]);

  useEffect(() => {
    if (supabaseConfigurationError) {
      setIsLoadingAuth(false);
      return;
    }
    let active = true;
    let subscription;
    const onAuthStateChange = (event, session) => {
      if (!active) return;
      if (event === "SIGNED_OUT") {
        invalidateRequests();
        sessionUserId.current = null;
        setRecoveryUser(null);
        setAuthenticatedUser(null);
        setAuthError(null);
        setIsLoadingAuth(false);
        return;
      }
      if (!session?.user || !["INITIAL_SESSION", "SIGNED_IN", "TOKEN_REFRESHED", "USER_UPDATED", "PASSWORD_RECOVERY"].includes(event)) return;
      if (event === "PASSWORD_RECOVERY") {
        setRecoveryUser(session.user.id);
        setRecovering(true);
      }

      // Supabase broadcasts USER_UPDATED after a successful password reset.
      // Clear the pending recovery on every tab, including the one that sent
      // the email. Only the tab that saved the password shows confirmation.
      if (event === "USER_UPDATED" && recoveryUser() === session.user.id) {
        setRecoveryUser(null);
        setRecovering(false);
      }

      const nextId = session.user.id;
      if (sessionUserId.current !== nextId) {
        invalidateRequests();
        sessionUserId.current = nextId;
        setAuthenticatedUser(null);
        setIsLoadingAuth(true);
      } else if (event !== "USER_UPDATED" && authenticatedUserId.current === nextId) {
        // Refocusing a tab and refreshing tokens do not change profile/setup state.
        return;
      }
      clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        void refreshUser().catch(() => {});
      }, 0);
    };
    // Wait for callback cleanup before a sign-out event can expose the login form.
    void authRedirectReady.then(() => {
      if (!active) return;
      const { data } = supabase.auth.onAuthStateChange(onAuthStateChange);
      subscription = data.subscription;
      void checkUserAuth();
    });
    return () => {
      active = false;
      subscription?.unsubscribe();
      invalidateRequests();
    };
  }, [checkUserAuth, refreshUser, setAuthenticatedUser, invalidateRequests]);

  const logout = async () => {
    try {
      await withAuthTimeout(base44.auth.logout());
      invalidateRequests();
      sessionUserId.current = null;
      setRecoveryUser(null);
      setAuthenticatedUser(null);
      setAuthError(null);
      setIsLoadingAuth(false);
    } catch {
      // Supabase can clear local storage even if server-side revocation failed.
      setAuthError(sessionUserId.current ? { type: "authentication" } : null);
    }
  };

  const signInWithPassword = async (email, password) => {
    setAuthError(null);
    await withAuthTimeout(base44.auth.signInWithPassword(email, password));
    return refreshUser();
  };

  const signUpWithPassword = async (email, password) => {
    setAuthError(null);
    const result = await withAuthTimeout(base44.auth.signUpWithPassword(email, password));
    if (result?.session === null) return { confirmationRequired: true };
    return refreshUser();
  };

  const resendSignupConfirmation = (email) => withAuthTimeout(base44.auth.resendSignupConfirmation(email));

  const signInWithGitHub = async () => {
    setAuthError(null);
    await base44.auth.signInWithGitHub();
  };

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated: Boolean(user),
      recovering,
      completeRecovery: () => { setRecoveryUser(null); setRecovering(false); },
      isLoadingAuth,
      isLoadingPublicSettings: false,
      authError,
      appPublicSettings: null,
      logout,
      signInWithGitHub,
      signInWithPassword,
      signUpWithPassword,
      resendSignupConfirmation,
      checkAppState: checkUserAuth,
      refreshUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
