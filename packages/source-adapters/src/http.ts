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
  await previous;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(15000),
      });
      if (response.ok) return response;
      await response.body?.cancel().catch(() => {});
      if (response.status !== 429 && response.status < 500)
        throw new ProviderHTTPError(response.status);
      if (attempt === 2) throw new ProviderHTTPError(response.status);
      const header = response.headers.get("retry-after");
      const seconds = Number(header);
      const delay = header
        ? Number.isFinite(seconds)
          ? seconds * 1000
          : Date.parse(header) - Date.now()
        : 500 * 2 ** attempt;
      await new Promise((r) =>
        setTimeout(r, Math.min(30000, Math.max(500, delay || 500))),
      );
    }
    throw new Error("Provider unavailable");
  } finally {
    setTimeout(release, spacing);
  }
}
export async function json(url: URL) {
  return (await request(url)).json();
}
