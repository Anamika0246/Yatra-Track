import React, { createContext, useContext, useMemo, useState } from 'react';

export type AuthUser = {
  id: string;
  name: string;
  role: 'passenger' | 'driver' | 'admin';
  phone?: string;
};

type AuthState = {
  token: string | null;
  user: AuthUser | null;
  setAuth: (next: { token: string; user: AuthUser } | null) => void;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const value = useMemo<AuthState>(
    () => ({
      token,
      user,
      setAuth(next) {
        if (!next) {
          setToken(null);
          setUser(null);
          return;
        }
        setToken(next.token);
        setUser(next.user);
      },
    }),
    [token, user]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
