"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { api, configured, database, ResearchApiError } from "../lib/client";
import {
  workspaceRedirect,
  type OnboardingStatus,
} from "../../../packages/shared-types/src/onboarding";
import { Brand } from "./brand";

const Context = createContext<{
  user: User;
  profile: OnboardingStatus;
  setProfile(status: OnboardingStatus): void;
} | null>(null);
export const useUser = () => {
  return useOwnProfile().user;
};
export function useOwnProfile() {
  const context = useContext(Context);
  if (!context) throw Error("Authenticated session required");
  return context;
}

export async function signOutOfWorkspace() {
  const { error } = await database().auth.signOut();
  if (error) throw error;
  try {
    sessionStorage.clear();
  } catch {
    /* Storage may be blocked by browser settings. */
  }
  location.replace("/auth");
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true);
  const path = usePathname(),
    router = useRouter();
  const publicPage = workspaceRedirect(path, "guest") === null;
  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }
    let active = true;
    const db = database();
    // The initial event and later changes are delivered by the same subscription.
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
        <Brand mark />
        <p>
          {configured
            ? "Opening your research space…"
            : "Authentication setup required"}
        </p>
      </div>
    );
  return (
    <ProfileGate key={user.id} user={user}>
      {children}
    </ProfileGate>
  );
}

function ProfileGate({
  user,
  children,
}: {
  user: User;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<OnboardingStatus | null>(null);
  const [attempt, retry] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void api<OnboardingStatus>("/v1/onboarding", { signal: controller.signal })
      .then((status) => {
        if (!controller.signal.aborted) setProfile(status);
        if (!controller.signal.aborted) void database().from("profiles").select("username").eq("id",user.id).abortSignal(controller.signal).maybeSingle().then(({data})=>{
          if(data?.username && !controller.signal.aborted) setProfile(current=>current?{...current,username:current.username??data.username}:current);
        });
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure instanceof ResearchApiError) {
          if (failure.status === 401) {
            setError("Your session expired. Sign out and sign in again.");
            return;
          }
          if (failure.status === 503 && failure.code) {
            setError(failure.message);
            return;
          }
        }
        setError("We couldn’t check your profile. Please try again.");
      });
    return () => controller.abort();
  }, [attempt]);
  const destination =
    profile &&
    workspaceRedirect(path, profile.complete ? "complete" : "pending");
  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);
  if (!profile || destination)
    return (
      <main className="session-loading">
        <Brand />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <div className="button-row">
              <button
                type="button"
                onClick={() => {
                  setError("");
                  retry((number) => number + 1);
                }}
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() =>
                  void signOutOfWorkspace().catch(() =>
                    setError("Sign-out failed. Please try again."),
                  )
                }
              >
                Sign out
              </button>
            </div>
          </>
        ) : (
          <p role="status">Opening your research space…</p>
        )}
      </main>
    );
  return (
    <Context.Provider value={{ user, profile, setProfile }}>
      {children}
    </Context.Provider>
  );
}
