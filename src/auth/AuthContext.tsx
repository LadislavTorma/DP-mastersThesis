import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../api/http";

type Role = "STUDENT" | "PROFESSOR";

type AuthUser = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
};

type AuthContextValue = {
  user: AuthUser | null;
  role: Role | null;
  token: string | null;
  isLoading: boolean;
  error: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  reloadMe: () => Promise<void>;
};

type AuthResponse = {
  accessToken: string;
  user: AuthUser;
};

const TOKEN_KEY = "dp_auth_token";

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const persistToken = useCallback((nextToken: string | null) => {
    if (nextToken) {
      localStorage.setItem(TOKEN_KEY, nextToken);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
    setToken(nextToken);
  }, []);

  const reloadMe = useCallback(async () => {
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const data = await apiRequest<{ user: AuthUser }>("/me", { token });
      setUser(data.user);
    } catch (err) {
      persistToken(null);
      setUser(null);
      setError(err instanceof Error ? err.message : "Failed to load profile");
    } finally {
      setIsLoading(false);
    }
  }, [persistToken, token]);

  useEffect(() => {
    void reloadMe();
  }, [reloadMe]);

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await apiRequest<AuthResponse>("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      persistToken(data.accessToken);
      setUser(data.user);
    } catch (err) {
      setUser(null);
      persistToken(null);
      setError(err instanceof Error ? err.message : "Login failed");
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [persistToken]);

  const logout = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      if (token) {
        await apiRequest<{ ok: boolean }>("/auth/logout", { method: "POST", token });
      }
    } catch {
      // ignore logout transport errors
    } finally {
      persistToken(null);
      setUser(null);
      setIsLoading(false);
    }
  }, [persistToken, token]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role: user?.role ?? null,
      token,
      isLoading,
      error,
      isAuthenticated: Boolean(user && token),
      login,
      logout,
      reloadMe,
    }),
    [error, isLoading, login, logout, reloadMe, token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
