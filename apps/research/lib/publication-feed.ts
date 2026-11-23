import { within } from "../../../packages/shared-types/src/deadline";
import { api, ResearchApiError } from "./client";

export async function publicationFeed<T>(
  path: string,
  read = api<T>,
  timeoutMs = 18000,
) {
  const controller = new AbortController();
  try {
    return await within(
      read(path, { signal: controller.signal }),
      timeoutMs,
      "The publication request timed out. Please try again.",
    );
  } catch (error) {
    if (error instanceof ResearchApiError && error.status === 429)
      throw Error(
        "Too many publication requests. Wait a minute and try again.",
      );
    if (error instanceof ResearchApiError && error.status >= 500)
      throw Error(
        "Publication data is temporarily unavailable. Please try again shortly.",
      );
    throw error;
  } finally {
    controller.abort();
  }
}
