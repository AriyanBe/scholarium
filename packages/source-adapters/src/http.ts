const queues = new Map<string, Promise<void>>();
export class ProviderHTTPError extends Error {
  constructor(readonly status: number) {
    super(`Provider HTTP ${status}`);
  }
}
export async function request(
  url: URL,
  options: RequestInit = {},
  spacing = 400,
): Promise<Response> {
  const host = url.hostname;
  const previous = queues.get(host) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  queues.set(host, gate);
  const deadline = AbortSignal.timeout(6500);
  const signal = options.signal
    ? AbortSignal.any([options.signal, deadline])
    : deadline;
  // An expired waiter must leave its successor behind the same gate.
  const expired = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });
  try {
    signal.throwIfAborted();
    await Promise.race([previous, expired]);
  } catch (error) {
    void previous.then(release);
    throw error;
  }
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch(url, {
        ...options,
        signal,
      });
      if (response.ok) return response;
      await response.body?.cancel().catch(() => {});
      if (response.status !== 429 && response.status < 500)
        throw new ProviderHTTPError(response.status);
      if (attempt === 1) throw new ProviderHTTPError(response.status);
      const header = response.headers.get("retry-after");
      const seconds = Number(header);
      const delay = header
        ? Number.isFinite(seconds)
          ? seconds * 1000
          : Date.parse(header) - Date.now()
        : 500 * 2 ** attempt;
      if (delay > 1000) throw new ProviderHTTPError(response.status);
      await Promise.race([
        expired,
        new Promise((r) => setTimeout(r, Math.max(500, delay || 500))),
      ]);
    }
    throw new Error("Provider unavailable");
  } finally {
    setTimeout(release, spacing);
  }
}
export async function json(url: URL) {
  return (await request(url)).json();
}
