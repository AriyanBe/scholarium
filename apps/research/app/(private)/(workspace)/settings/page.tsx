"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, allRows, database, download } from "../../../../lib/client";
import { useOwnProfile } from "../../../../components/session";
import {
  accountUsername,
  displayNameSchema,
  interestsSchema,
} from "../../../../../../packages/shared-types/src/onboarding";
import { Heading, useAction } from "../../../../components/common";
import { LibraryBackup } from "../../../../components/library-backup";
import { AvatarPicker } from "../../../../components/avatar-picker";
import { Appearance } from "../../../../components/appearance";
type Profile = {
  id: string;
  display_name: string;
  bio: string;
  institution: string | null;
  position: string | null;
  website: string | null;
  orcid: string | null;
  visibility: string;
};
export default function Page() {
  const {
      user,
      profile: profileStatus,
      setProfile: setProfileStatus,
    } = useOwnProfile(),
    action = useAction();
  const [profile, setProfile] = useState<Profile>({
      id: user.id,
      display_name: "",
      bio: "",
      institution: "",
      position: "",
      website: "",
      orcid: "",
      visibility: "private",
    }),
    [interests, setInterests] = useState(""),
    [journals, setJournals] = useState(""),
    [history, setHistory] = useState(false),
    [profileLoaded, setProfileLoaded] = useState(false),
    [key, setKey] = useState(""),
    [zotero, setZotero] = useState<{ key: string; data: { name: string } }[]>(
      [],
    ),
    [name, setName] = useState(""),
    [accountForm, setAccountForm] = useState<"password" | "delete" | null>(
      null,
    ),
    [typedUser, setTypedUser] = useState(""),
    [deleteText, setDeleteText] = useState(""),
    [blocks, setBlocks] = useState<{ id: string; blocked_id: string }[]>([]);
  const username = profileStatus.username || accountUsername(user.id);
  const [newUsername, setNewUsername] = useState("");
  function loadProfile() {
    return action.run(async () => {
      const [p, prefs, b] = await Promise.all([
        database().from("profiles").select("*").eq("id", user.id).single(),
        database()
          .from("user_preferences")
          .select("*")
          .eq("user_id", user.id)
          .single(),
        allRows<{ id: string; blocked_id: string }>("blocks"),
      ]);
      if (p.error) throw p.error;
      if (prefs.error) throw prefs.error;
      setProfile(p.data);
      setInterests(prefs.data.interests.join(", "));
      setJournals(prefs.data.journals.join(", "));
      setHistory(prefs.data.history_enabled);
      setBlocks(b);
      setProfileLoaded(true);
    });
  }
  useEffect(() => {
    void loadProfile();
  }, [user.id]);
  function field(name: keyof Profile, value: string) {
    setProfile((p) => ({ ...p, [name]: value }));
  }
  async function zoteroCollections() {
    setZotero(await api("/v1/zotero/collections"));
  }
  return (
    <>
      <Heading
        eyebrow="MAKE YOURSELF AT HOME"
        title="Your research, your choices."
      >
        A permanent personal identity. Private preferences. Connections you
        control.
      </Heading>
      {action.status}
      {!profileLoaded && !action.busy && action.message && (
        <button type="button" onClick={() => void loadProfile()}>
          Retry loading profile settings
        </button>
      )}
      <Appearance />
      <AvatarPicker />
      {process.env.NEXT_PUBLIC_AUTH_ORCID === "true" && (
        <section className="form-section">
          <h2>ORCID identity</h2>
          {user.identities?.some((i) => i.provider === "custom:orcid") ? (
            <p>Verified ORCID sign-in linked.</p>
          ) : (
            <a href="/auth/provider?provider=orcid&link=1">
              Link your ORCID identity
            </a>
          )}
        </section>
      )}
      <form
        className="form-section"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            const result = await api<{ username: string }>(
              "/v1/account/username",
              {
                method: "POST",
                body: JSON.stringify({ username: newUsername.trim() }),
              },
            );
            setProfileStatus({ ...profileStatus, username: result.username });
            setNewUsername("");
          }, "Username updated.");
        }}
      >
        <label>
          Change username
          <input
            value={newUsername}
            placeholder={username}
            required
            minLength={3}
            maxLength={30}
            pattern="[A-Za-z0-9_\-]{3,30}"
            onChange={(e) => setNewUsername(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={action.busy || !newUsername.trim()}
          onClick={() =>
            void action.run(async () => {
              const { available } = await api<{ available: boolean }>(
                "/v1/account/username/check",
                {
                  method: "POST",
                  body: JSON.stringify({ username: newUsername.trim() }),
                },
              );
              if (!available) throw Error("That username is already taken.");
            }, "That username is available.")
          }
        >
          Check availability
        </button>
        <button disabled={action.busy || !newUsername.trim()}>
          Save username
        </button>
      </form>
      <form
        className="form-section"
        onSubmit={(e) => {
          e.preventDefault();
          if (!profileLoaded || action.busy) return;
          void action.run(async () => {
            if (profile.website && !/^https:\/\//i.test(profile.website))
              throw Error("Use an HTTPS website URL.");
            const name = displayNameSchema.safeParse(
              profile.display_name.trim() || username,
            );
            if (!name.success) throw Error(name.error.issues[0]?.message);
            const { data, error } = await database()
              .from("profiles")
              .update({
                display_name: name.data,
                bio: profile.bio,
                institution: profile.institution,
                position: profile.position,
                website: profile.website,
                orcid: profile.orcid,
                visibility: profile.visibility,
              })
              .eq("id", user.id)
              .select("display_name")
              .single();
            if (error) throw error;
            setProfile((current) => ({
              ...current,
              display_name: data.display_name,
            }));
            setProfileStatus({
              ...profileStatus,
              displayName: data.display_name,
            });
          }, "Profile saved.");
        }}
      >
        <h2 id="profile">Personal profile</h2>
        <p>
          Username: <code>{username}</code>
        </p>
        <fieldset
          className="settings-fields"
          disabled={!profileLoaded || action.busy}
        >
          <div className="form-grid">
            <label>
              Display name
              <input
                value={profile.display_name}
                onChange={(e) => field("display_name", e.target.value)}
                maxLength={120}
                placeholder={username}
              />
            </label>
            <label>
              Profile visibility
              <select
                value={profile.visibility}
                onChange={(e) => field("visibility", e.target.value)}
              >
                <option value="private">Private</option>
                <option value="connections">Connections only</option>
                <option value="discoverable">
                  Discoverable to signed-in researchers
                </option>
              </select>
            </label>
          </div>
          <label>
            Biography
            <textarea
              value={profile.bio}
              onChange={(e) => field("bio", e.target.value)}
              maxLength={4000}
            />
          </label>
          <div className="form-grid">
            <label>
              Institution — self-reported
              <input
                value={profile.institution ?? ""}
                onChange={(e) => field("institution", e.target.value)}
                maxLength={500}
              />
            </label>
            <label>
              Position
              <input
                value={profile.position ?? ""}
                onChange={(e) => field("position", e.target.value)}
                maxLength={200}
              />
            </label>
            <label>
              Website
              <input
                type="url"
                value={profile.website ?? ""}
                onChange={(e) => field("website", e.target.value)}
              />
            </label>
            <label>
              ORCID — unverified
              <input
                value={profile.orcid ?? ""}
                placeholder="0000-0000-0000-0000"
                pattern="[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9X]{4}"
                onChange={(e) => field("orcid", e.target.value)}
              />
            </label>
          </div>
          <p className="muted">
            <small>
              Institution and ORCID entries are self-reported. They do not
              verify affiliation, authorship, or publication access.
            </small>
          </p>
          <button className="primary" disabled={action.busy}>
            Save profile
          </button>
        </fieldset>
      </form>
      <form
        className="form-section"
        onSubmit={(e) => {
          e.preventDefault();
          if (!profileLoaded || action.busy) return;
          void action.run(async () => {
            const split = (text: string) =>
              Array.from(
                new Set(
                  text
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                ),
              ).slice(0, 50);
            const topics = interestsSchema.safeParse(interests.split(/[,\n]/));
            if (!topics.success) throw Error(topics.error.issues[0]?.message);
            const { data, error } = await database()
              .from("user_preferences")
              .update({
                interests: topics.data,
                journals: split(journals),
                history_enabled: history,
                behavioral: false,
              })
              .eq("user_id", user.id)
              .select("interests")
              .single();
            if (error) throw error;
            setInterests(data.interests.join(", "));
            setProfileStatus({ ...profileStatus, interests: data.interests });
          }, "Preferences saved. Refresh Discover to update your feed.");
        }}
      >
        <h2>Interests & privacy</h2>
        <fieldset
          className="settings-fields"
          disabled={!profileLoaded || action.busy}
        >
          <label>
            Research interests, separated by commas
            <textarea
              value={interests}
              onChange={(e) => setInterests(e.target.value)}
              placeholder="Genomics, Evolutionary Biology, Bioinformatics"
              maxLength={5000}
            />
          </label>
          <label>
            Additional journal preferences
            <input
              value={journals}
              onChange={(e) => setJournals(e.target.value)}
              maxLength={5000}
            />
          </label>
          <p>
            <Link href="/following" className="inline-link">
              Follow identified journals and authors in the directory ↗
            </Link>
          </p>
          <label className="inline">
            <input
              type="checkbox"
              checked={history}
              onChange={(e) => setHistory(e.target.checked)}
            />{" "}
            Allow optional reading-history personalization when available
          </label>
          <p className="muted">
            <small>
              No behavioral recommendation or analytics collector is active. The
              feed uses explicit interests, followed sources, and publication
              recency. Reader progress is saved only for your own reading
              continuity.
            </small>
          </p>
          <div className="button-row">
            <button className="primary" disabled={action.busy}>
              Save preferences
            </button>
            <button
              type="button"
              disabled={action.busy}
              onClick={() => {
                if (
                  confirm(
                    "Reset journal preferences, followed sources and optional personalization?",
                  )
                )
                  void action.run(async () => {
                    const { error } = await database()
                      .from("user_preferences")
                      .update({
                        journals: [],
                        behavioral: false,
                        history_enabled: false,
                      })
                      .eq("user_id", user.id);
                    if (error) throw error;
                    const removed = await database()
                      .from("research_follows")
                      .delete()
                      .eq("user_id", user.id);
                    if (removed.error) throw removed.error;
                    setJournals("");
                    setHistory(false);
                  }, "Recommendations reset.");
              }}
            >
              Reset recommendations
            </button>
          </div>
        </fieldset>
      </form>
      <section className="form-section">
        <h2>Zotero</h2>
        <p className="muted">
          Use a scoped personal-library read/write key. It is encrypted on the
          server. PDFs and group libraries are not transferred.
        </p>
        <p>
          <a
            className="inline-link"
            href="https://www.zotero.org/settings/keys"
            rel="noreferrer"
            target="_blank"
          >
            Manage keys in Zotero ↗
          </a>
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(async () => {
              await api("/v1/zotero/connect", {
                method: "POST",
                body: JSON.stringify({ apiKey: key }),
              });
              setKey("");
              await zoteroCollections();
            }, "Zotero connected.");
          }}
        >
          <label>
            Zotero API key
            <input
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              minLength={16}
              maxLength={256}
              required
            />
          </label>
          <button disabled={action.busy}>Connect Zotero</button>
        </form>
        <div className="button-row">
          <button
            disabled={action.busy}
            onClick={() => void action.run(zoteroCollections)}
          >
            Load collections
          </button>
          <button
            disabled={action.busy}
            onClick={() => {
              if (
                confirm(
                  "Disconnect Zotero? Your Zotero library will remain unchanged.",
                )
              )
                void action.run(async () => {
                  await api("/v1/zotero", { method: "DELETE" });
                  setZotero([]);
                }, "Zotero disconnected.");
            }}
          >
            Disconnect
          </button>
        </div>
        {zotero.map((c) => (
          <p className="tag" key={c.key}>
            {c.data.name}
          </p>
        ))}
        {zotero.length === 100 && (
          <p className="muted">
            Showing the first 100 collections. Additional collection pagination
            is not yet available.
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(async () => {
              await api("/v1/zotero/collections", {
                method: "POST",
                body: JSON.stringify({
                  name,
                  writeToken: crypto.randomUUID().replaceAll("-", ""),
                }),
              });
              setName("");
              await zoteroCollections();
            }, "Collection created in Zotero.");
          }}
        >
          <label>
            New Zotero collection
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
              required
            />
          </label>
          <button disabled={action.busy || !name.trim()}>
            Create in Zotero
          </button>
        </form>
        <p>
          <small>
            Save a reference from its reader. Mendeley and verified ORCID
            linking are not enabled in this release.
          </small>
        </p>
      </section>
      <section className="form-section">
        <h2>Institutional access</h2>
        <p>
          Approved library destinations are configured by your administrator.
          Your personal account is independent of an institutional login.
        </p>
        <Link className="inline-link" href="/institutions">
          Find your institution ↗
        </Link>
      </section>
      <section className="form-section">
        <h2>Blocked accounts</h2>
        {!blocks.length && <p className="muted">No blocked accounts.</p>}
        {blocks.map((b) => (
          <div key={b.id} className="button-row">
            <span>{b.blocked_id.slice(0, 8)}</span>
            <button
              disabled={action.busy}
              onClick={() => {
                if (
                  confirm(
                    "Unblock this account and allow the existing connection to communicate again?",
                  )
                )
                  void action.run(async () => {
                    const { error } = await database()
                      .from("blocks")
                      .delete()
                      .eq("id", b.id);
                    if (error) throw error;
                    setBlocks((rows) => rows.filter((r) => r.id !== b.id));
                  }, "Account unblocked.");
              }}
            >
              Unblock
            </button>
          </div>
        ))}
      </section>
      <section className="form-section">
        <section id="data-privacy">
          <h2>Data &amp; Privacy</h2>
          <LibraryBackup
            refreshed={async () => {
              await loadProfile();
            }}
          />
        </section>
        <h2 id="account-data">Account & data</h2>
        <p>{user.email}</p>
        <button
          disabled={action.busy}
          onClick={() =>
            void action.run(
              async () =>
                download(
                  "scholarium-export.json",
                  JSON.stringify(await api("/v1/account/export"), null, 2),
                  "application/json",
                ),
              "Your data export is ready.",
            )
          }
        >
          Export my data
        </button>
        <button
          type="button"
          disabled={action.busy}
          aria-expanded={accountForm === "password"}
          onClick={() =>
            setAccountForm(accountForm === "password" ? null : "password")
          }
        >
          Change password
        </button>
        {accountForm === "password" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              void action.run(async () => {
                const password = String(fields.get("new"));
                const current = String(fields.get("current"));
                if (password !== fields.get("confirm"))
                  throw Error("The new passwords must match.");
                if (!user.email) throw Error("An email sign-in is required.");
                const auth = database().auth;
                const verified = await auth.signInWithPassword({
                  email: user.email,
                  password: current,
                });
                if (verified.error || verified.data.user?.id !== user.id)
                  throw Error("Could not verify your current password.");
                const { error } = await auth.updateUser({
                  password,
                  current_password: current,
                });
                if (error) throw error;
                setAccountForm(null);
              }, "Password updated.");
            }}
          >
            <label>
              Current password
              <input
                name="current"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              New password
              <input
                name="new"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
              />
            </label>
            <label>
              Confirm new password
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
              />
            </label>
            <button disabled={action.busy}>Save password</button>
          </form>
        )}
        <button
          type="button"
          className="danger"
          disabled={action.busy}
          aria-expanded={accountForm === "delete"}
          onClick={() => {
            setDeleteText("");
            setTypedUser("");
            setAccountForm(accountForm === "delete" ? null : "delete");
          }}
        >
          Delete account
        </button>
        {accountForm === "delete" && (
          <div className="notice">
            <h3>Are you sure you want to delete your account?</h3>
            <p>
              Account deletion permanently removes your Scholarium account and
              server data. References already created in Zotero remain there.
              Sign out and sign in immediately before deleting to satisfy the
              recent-login requirement.
            </p>
            <label>
              Type DELETE to confirm
              <input
                value={deleteText}
                onChange={(e) => setDeleteText(e.target.value)}
                autoComplete="off"
              />
            </label>
            <label>
              Type your username ({username})
              <input
                value={typedUser}
                onChange={(e) => setTypedUser(e.target.value)}
                autoComplete="off"
              />
            </label>
            <button
              type="button"
              disabled={action.busy}
              onClick={() => setAccountForm(null)}
            >
              Cancel
            </button>
            <button
              className="danger"
              disabled={
                action.busy || deleteText !== "DELETE" || typedUser !== username
              }
              onClick={() =>
                void action.run(async () => {
                  await api("/v1/account", {
                    method: "DELETE",
                    body: JSON.stringify({
                      confirmation: deleteText,
                      username: typedUser,
                    }),
                  });
                  sessionStorage.clear();
                  await database().auth.signOut({ scope: "local" });
                  location.assign("/auth");
                })
              }
            >
              Permanently delete my account
            </button>
          </div>
        )}
      </section>
    </>
  );
}
