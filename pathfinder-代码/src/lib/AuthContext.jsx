import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { supabase, supabaseConfigurationError } from "@/api/supabaseClient";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState(
    supabaseConfigurationError
      ? { type: "configuration", message: supabaseConfigurationError }
      : null,
  );

  const checkUserAuth = useCallback(async () => {
    if (supabaseConfigurationError) {
      setIsLoadingAuth(false);
      return null;
    }

    setIsLoadingAuth(true);
    try {
      const currentUser = await base44.auth.me();
      setUser(currentUser);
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
      setUser(null);
      return null;
    } finally {
      setIsLoadingAuth(false);
    }
  }, []);

  useEffect(() => {
    void checkUserAuth();
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setUser(null);
        setIsLoadingAuth(false);
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        setTimeout(() => void checkUserAuth(), 0);
      }
    });
    return () => listener.subscription.unsubscribe();
  }, [checkUserAuth]);

  const logout = async () => {
    await base44.auth.logout();
    setUser(null);
  };

  const signInWithMagicLink = async (email) => {
    setAuthError(null);
    await base44.auth.signInWithOtp(email);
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
      signInWithMagicLink,
      checkAppState: checkUserAuth,
      refreshUser: checkUserAuth,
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
