"use client";

import { useState } from "react";
import { PositionField } from "../../../components/position-field";
import { Brand } from "../../../components/brand";
import { useAction } from "../../../components/common";
import { signOutOfWorkspace, useOwnProfile } from "../../../components/session";
import { api } from "../../../lib/client";
import {
  accountUsername,
  onboardingInput,
  type OnboardingStatus,
} from "../../../../../packages/shared-types/src/onboarding";

export default function Onboarding() {
  const { profile, setProfile, user } = useOwnProfile();
  const [displayName, setName] = useState(profile.displayName);
  const [position, setPosition] = useState(profile.position ?? "");
  const [interests, setInterests] = useState(profile.interests.join(", "));
  const [acknowledged, setAcknowledged] = useState(false);
  const action = useAction();
  return (
    <main className="onboarding">
      <Brand />
      <p className="eyebrow">YOUR RESEARCH SPACE</p>
      <h1>Complete your profile</h1>
      <p className="muted">
        Add a display name and the topics you want to follow. You can add an
        affiliation or other profile details later in Settings.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void action.run(async () => {
            const input = onboardingInput.safeParse({
              displayName: displayName.trim() || accountUsername(user.id),
              interests: interests.split(/[,\n]/),
              position,
              acknowledged,
            });
            if (!input.success) throw Error(input.error.issues[0]?.message);
            const status = await api<OnboardingStatus>("/v1/onboarding", {
              method: "POST",
              body: JSON.stringify(input.data),
            });
            if (!status.complete)
              throw Error("Your profile could not be confirmed. Please retry.");
            setProfile(status);
          });
        }}
      >
        <label>
          Display name
          <input
            autoComplete="name"
            placeholder={accountUsername(user.id)}
            maxLength={120}
            value={displayName}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <PositionField value={position} onChange={setPosition} required />
        <label>
          Research interests
          <textarea
            required
            maxLength={5000}
            rows={3}
            value={interests}
            onChange={(event) => setInterests(event.target.value)}
            aria-describedby="interest-help"
          />
        </label>
        <p id="interest-help" className="muted">
          Enter at least one interest. Separate topics with commas or new lines.
        </p>
        <label className="inline">
          <input
            type="checkbox"
            required
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
          />
          <span>
            I acknowledge the{" "}
            <a href="/terms" target="_blank" rel="noreferrer">
              Terms of Use
            </a>{" "}
            and{" "}
            <a href="/privacy" target="_blank" rel="noreferrer">
              Privacy Notice
            </a>
            .
          </span>
        </label>
        {action.status}
        <div className="button-row">
          <button className="primary" disabled={action.busy}>
            Save profile and continue
          </button>
          <button
            type="button"
            disabled={action.busy}
            onClick={() => void action.run(signOutOfWorkspace)}
          >
            Sign out
          </button>
        </div>
      </form>
    </main>
  );
}
