import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { supabase, supabaseConfigurationError } from "@/api/supabaseClient";
import { queryClientInstance } from "@/lib/query-client";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const authenticatedUserId = useRef(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState(
    supabaseConfigurationError
      ? { type: "configuration", message: supabaseConfigurationError }
      : null,
  );

  const setAuthenticatedUser = useCallback((nextUser) => {
    const nextUserId = nextUser?.id ?? null;
    if (authenticatedUserId.current !== nextUserId) {
      queryClientInstance.clear();
      authenticatedUserId.current = nextUserId;
    }
    setUser(nextUser);
  }, []);

  const checkUserAuth = useCallback(async () => {
    if (supabaseConfigurationError) {
      setIsLoadingAuth(false);
      return null;
    }

    setIsLoadingAuth(true);
    try {
      const currentUser = await base44.auth.me();
      setAuthenticatedUser(currentUser);
      setAuthError(null);
      return currentUser;
    } catch (error) {
      if (
        error?.name !== "AuthSessionMissingError" &&
        !String(error?.message).toLowerCase().includes("auth session missing")
      ) {
        console.error("User authentication check failed:", error);
        setAuthError({ type: "authentication", message: error.message });
      }
      setAuthenticatedUser(null);
      return null;
    } finally {
      setIsLoadingAuth(false);
    }
  }, [setAuthenticatedUser]);

  const refreshUser = useCallback(async () => {
    if (supabaseConfigurationError) {
      throw new Error(supabaseConfigurationError);
    }

    const currentUser = await base44.auth.me();
    setAuthenticatedUser(currentUser);
    setAuthError(null);
    return currentUser;
  }, [setAuthenticatedUser]);

  useEffect(() => {
    void checkUserAuth();
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setAuthenticatedUser(null);
        setIsLoadingAuth(false);
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        setTimeout(() => {
          void refreshUser().catch((error) => {
            console.error("User profile refresh failed:", error);
          });
        }, 0);
      }
    });
    return () => listener.subscription.unsubscribe();
  }, [checkUserAuth, refreshUser, setAuthenticatedUser]);

  const logout = async () => {
    await base44.auth.logout();
    setAuthenticatedUser(null);
  };

  const signInWithPassword = async (email, password) => {
    setAuthError(null);
    await base44.auth.signInWithPassword(email, password);
    return refreshUser();
  };

  const signUpWithPassword = async (email, password) => {
    setAuthError(null);
    await base44.auth.signUpWithPassword(email, password);
    return refreshUser();
  };

  const resendSignupConfirmation = async (email) => {
    setAuthError(null);
    return base44.auth.resendSignupConfirmation(email);
  };

  const signInWithGitHub = async () => {
    setAuthError(null);
    await base44.auth.signInWithGitHub();
  };

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated: Boolean(user),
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
