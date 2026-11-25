"use client";
import { useState } from "react";
import { Check, Pencil } from "lucide-react";
import {
  portraits,
  isAvatarId,
  type AvatarId,
} from "../../../packages/shared-types/src/avatars";
import { accountUsername } from "../../../packages/shared-types/src/onboarding";
import { useOwnProfile } from "./session";
import { Portrait } from "./portrait";
import { api, database } from "../lib/client";
import { useAction } from "./common";

export function AvatarPicker({children}: {children?: React.ReactNode}) {
  const { user, profile } = useOwnProfile();
  const stored = user.app_metadata?.scientist_avatar;
  const saved = isAvatarId(stored) ? stored : null;
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<AvatarId | null>(saved);
  const action = useAction();
  const name = profile.displayName || accountUsername(user.id);
  return (
    <section className="form-section">

      <div className="portrait-summary">

        <button
          type="button" className="portrait-edit" aria-label="Edit profile portrait" title="Edit profile portrait"
          aria-expanded={editing}
          disabled={action.busy}
          onClick={() => {
            setChoice(saved);
            setEditing(!editing);
            action.setMessage("");
          }}
        >
          <Portrait value={saved} name={name} size={48}/><Pencil size={14} aria-hidden/>
        </button>
        {children}
      </div>
      {editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(async () => {
              await api("/v1/account/avatar", {
                method: "POST",
                body: JSON.stringify({ avatar: choice }),
              });
              const { error } = await database().auth.refreshSession();
              if (error)
                throw Error("Portrait saved. Refresh this page to see it.");
              setEditing(false);
            }, "Portrait saved.");
          }}
        >
          <fieldset disabled={action.busy} className="portrait-field">
            <legend>Select a portrait</legend>
            <div className="portrait-grid">
              {([[null, "Default initials", ""], ...portraits] as const).map(
                ([id, label, discipline]) => (
                  <label className="portrait-choice" key={id ?? "default"}>
                    <input
                      type="radio"
                      name="scientist-avatar"
                      checked={choice === id}
                      onChange={() => setChoice(id)}
                    />
                    <Portrait value={id} name={name} size={64} />
                    <span>{label}</span>
                    <small>{discipline}</small>
                    {choice === id && (
                      <Check className="portrait-check" size={16} aria-hidden />
                    )}
                  </label>
                ),
              )}
            </div>
          </fieldset>
          <p className="muted">
            Original illustrations. Portraits of Avicenna, Al-Biruni and Ibn
            al-Haytham are artistic interpretations.
          </p>
          <div className="button-row">
            <button
              className="primary"
              disabled={action.busy || choice === saved}
            >
              Save portrait
            </button>
            <button
              type="button"
              disabled={action.busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {action.status}
    </section>
  );
}
