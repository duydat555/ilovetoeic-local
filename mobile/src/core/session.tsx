import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import * as SecureStore from "expo-secure-store";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "../../../packages/shared/src/types";
import { ApiError } from "../../../packages/shared/src/http";
import { api, getApiToken, setApiToken } from "./api";
import { onAppActive } from "./app-focus";
const key = "ilovetoeic.local.session.v1";
interface Session {
  user: User | null;
  ready: boolean;
  /**
   * A saved sign-in exists but could not be checked (no connection or the
   * server failed). The token is kept; call `retry` to check again.
   */
  connectionError: unknown;
  login(email: string, password: string): Promise<void>;
  /** Creates the account; the server returns a ready session, so the user is signed in at once. */
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
  refresh(): Promise<void>;
  retry(): Promise<void>;
}
export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  targetScore: number;
}
const Context = createContext<Session | null>(null);
const statusOf = (error: unknown) =>
  error instanceof ApiError
    ? error.status
    : (error as { status?: unknown } | null)?.status;
const sameUser = (a: User | null, b: User) =>
  !!a && JSON.stringify(a) === JSON.stringify(b);

export function SessionProvider({ children }: React.PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [connectionError, setConnectionError] = useState<unknown>(null);
  const client = useQueryClient();
  const checking = useRef<Promise<void> | null>(null);

  const clearLocal = useCallback(async () => {
    setApiToken("");
    setUser(null);
    setConnectionError(null);
    client.clear();
    await SecureStore.deleteItemAsync(key).catch(() => undefined);
  }, [client]);

  /**
   * Revalidates the saved sign-in (web `AuthContext.refreshSession`): only a
   * 401 removes the token; network/server errors keep it for a retry.
   */
  const check = useCallback(() => {
    if (checking.current) return checking.current;
    const run = (async () => {
      const token = getApiToken();
      if (!token) return;
      try {
        const result = await api<{ user: User }>("/auth/me");
        if (getApiToken() !== token) return; // signed out/in meanwhile
        setUser((current) =>
          sameUser(current, result.user) ? current : result.user,
        );
        setConnectionError(null);
      } catch (error) {
        if (getApiToken() !== token) return;
        if (statusOf(error) === 401) await clearLocal();
        else setConnectionError(error);
      }
    })().finally(() => {
      checking.current = null;
    });
    checking.current = run;
    return run;
  }, [clearLocal]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const token = await SecureStore.getItemAsync(key);
        if (token && alive) {
          setApiToken(token);
          await check();
        }
      } catch {
        /* Unreadable secure storage behaves like a signed-out device. */
      } finally {
        if (alive) setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [check]);

  // Returning to the app re-checks access (frozen/expired accounts, web parity).
  useEffect(() => onAppActive(() => void check()), [check]);

  const adopt = async (result: { token: string; user: User }) => {
    await SecureStore.setItemAsync(key, result.token);
    setApiToken(result.token);
    client.clear();
    setConnectionError(null);
    setUser(result.user);
  };
  const login = async (email: string, password: string) => {
    await adopt(
      await api<{ token: string; user: User }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password, remember: true }),
      }),
    );
  };
  const register = async (input: RegisterInput) => {
    await adopt(
      await api<{ token: string; user: User }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: input.name.trim(),
          email: input.email.trim(),
          password: input.password,
          target_score: input.targetScore,
          remember: true,
        }),
      }),
    );
  };
  const logout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      await clearLocal();
    }
  };
  const refresh = async () => {
    const token = getApiToken();
    try {
      const result = await api<{ user: User }>("/auth/me");
      setUser(result.user);
      setConnectionError(null);
    } catch (error) {
      if (statusOf(error) === 401 && token && getApiToken() === token)
        await clearLocal();
      throw error;
    }
  };
  return (
    <Context.Provider
      value={{
        user,
        ready,
        connectionError,
        login,
        register,
        logout,
        refresh,
        retry: check,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error("SessionProvider missing");
  return value;
}
