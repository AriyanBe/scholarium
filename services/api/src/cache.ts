/** Bounded, short-lived metadata cache. Never stores user tokens or private records. */
export class MetadataCache<T> {
  private entries = new Map<string, { expires: number; promise: Promise<T> }>();
  constructor(
    private ttl = 300000,
    private maxEntries = 100,
    private cacheable: (value: T) => boolean = () => true,
  ) {}
  get(key: string, load: () => Promise<T>): Promise<T> {
    const entry = this.entries.get(key);
    if (entry && entry.expires > Date.now()) return entry.promise;
    this.entries.delete(key);
    while (this.entries.size >= this.maxEntries)
      this.entries.delete(this.entries.keys().next().value!);
    const promise = load()
      .then((value) => {
        if (
          !this.cacheable(value) &&
          this.entries.get(key)?.promise === promise
        )
          this.entries.delete(key);
        return value;
      })
      .catch((error) => {
        if (this.entries.get(key)?.promise === promise)
          this.entries.delete(key);
        throw error;
      });
    this.entries.set(key, { expires: Date.now() + this.ttl, promise });
    return promise;
  }
}
