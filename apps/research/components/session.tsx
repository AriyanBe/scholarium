"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { configured, database } from "../lib/client";
const Context = createContext<User | null>(null);
export const useUser = () => {
  const user = useContext(Context);
  if (!user) throw Error("Authenticated session required");
  return user;
};
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true);
  const path = usePathname(),
    router = useRouter();
  const publicPage = path.startsWith("/auth");
  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }
    let active = true;
    const db = database();
    db.auth.getSession().then(({ data, error }) => {
      if (active) {
        setUser(error ? null : (data.session?.user ?? null));
        setLoading(false);
      }
    });
    const { data } = db.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setUser(session?.user ?? null);
        setLoading(false);
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (!loading && !user && !publicPage) router.replace("/auth");
  }, [loading, user, publicPage, router]);
  if (publicPage) return <>{children}</>;
  if (loading || !user)
    return (
      <div className="session-loading" role="status">
        <span className="brand-letter">r</span>
        <p>
          {configured
            ? "Opening your research space…"
            : "Authentication setup required"}
        </p>
      </div>
    );
  return <Context.Provider value={user}>{children}</Context.Provider>;
}
