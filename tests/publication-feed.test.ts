import assert from "node:assert/strict";
import { test } from "node:test";
import { publicationFeed } from "../apps/research/lib/publication-feed.js";
import {
  accountUsername,
  accountDisplayName,
} from "../packages/shared-types/src/onboarding.js";

test("feed and trending settle for populated, empty, failed and stalled requests", async () => {
  for (const path of ["/v1/feed", "/v1/trending?discipline=11&days=30"]) {
    for (const papers of [[], ["fixture"]]) {
      assert.deepEqual(await publicationFeed(path, async () => ({ papers })), {
        papers,
      });
    }
    await assert.rejects(
      publicationFeed(path, async () => {
        throw Error("Unavailable");
      }),
      /Unavailable/,
    );
    let signal: AbortSignal | null | undefined;
    await assert.rejects(
      publicationFeed(
        path,
        async (_, options) => {
          signal = options?.signal;
          return new Promise<never>(() => {});
        },
        20,
      ),
      /timed out/,
    );
    assert.ok(signal?.aborted);
  }
});

test("accounts with the same display name have distinct stable usernames", () => {
  const username = accountUsername("680F5EDA-E7EE-45A9-B909-DB8729FC9161");
  assert.equal(
    username,
    accountUsername("680f5eda-e7ee-45a9-b909-db8729fc9161"),
  );
  assert.notEqual(
    username,
    accountUsername("680f5eda-e7ee-45a9-b909-db8729fc9162"),
  );
  assert.equal(accountDisplayName("", username), username);
  assert.equal(accountDisplayName("Ada", username), "Ada");
});
