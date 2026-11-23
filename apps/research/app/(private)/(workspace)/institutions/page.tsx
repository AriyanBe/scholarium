"use client";
import { useEffect, useState } from "react";
import { allRows } from "../../../../lib/client";
import { safeExternalURL } from "../../../../../../packages/shared-types/src/web";
import { Heading, Empty, useAction } from "../../../../components/common";
type Institution = {
  id: string;
  name: string;
  method: string;
  access_url: string;
  enabled: boolean;
  domains: string[];
};
export default function Page() {
  const [items, setItems] = useState<Institution[]>([]),
    [query, setQuery] = useState("");
  const action = useAction();
  useEffect(() => {
    void action.run(async () =>
      setItems(
        (await allRows<Institution>("institutions")).filter((i) => i.enabled),
      ),
    );
  }, []);
  return (
    <>
      <Heading
        eyebrow="YOUR ACCOUNT STAYS WITH YOU"
        title="Your institution. Your access."
      >
        Use your institution’s approved library authentication route. Your
        personal Researcher account remains separate.
      </Heading>
      <div className="notice">
        Researcher never collects university passwords. Verifying an email or
        opening a library route does not establish an entitlement. OpenAthens,
        Shibboleth, SAML and OIDC are handled by your institution’s approved
        destination when configured.
      </div>
      <label>
        Find your institution
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Institution name"
        />
      </label>
      {action.status}
      {items
        .filter((i) => i.name.toLowerCase().includes(query.toLowerCase()))
        .map((i) => (
          <article className="paper-row" key={i.id}>
            <h2>{i.name}</h2>
            <p className="muted">Approved {i.method} route</p>
            {safeExternalURL(i.access_url) && (
              <a
                className="primary"
                href={i.access_url}
                target="_blank"
                rel="noreferrer"
              >
                Continue to institution ↗
              </a>
            )}
          </article>
        ))}
      {!items.length && !action.busy && (
        <Empty title="No approved institutions configured.">
          An administrator must configure an authorized library route. This
          build does not claim an institutional connection or entitlement.
        </Empty>
      )}
    </>
  );
}
