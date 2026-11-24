/**
 * A small least-recently-used cache for GPU geometry. It keeps at least `min` entries and only evicts past that, oldest first,
 * never an entry in `keep` (the ones on screen or about to be). Evicted values are passed to `dispose` exactly once.
 */
export class GeoCache<V> {
  private map = new Map<string, V>();

  constructor(private min: number, private dispose: (v: V) => void) {}

  get size(): number { return this.map.size; }

  get(key: string): V | undefined {
    const v = this.map.get(key);
    if (v !== undefined) { this.map.delete(key); this.map.set(key, v); }
    return v;
  }

  set(key: string, v: V, keep: readonly string[]): void {
    const old = this.map.get(key);
    if (old !== undefined && old !== v) this.dispose(old);
    this.map.delete(key);
    this.map.set(key, v);
    for (const k of [...this.map.keys()]) {
      if (this.map.size <= this.min) break;
      if (k === key || keep.includes(k)) continue;
      this.dispose(this.map.get(k)!);
      this.map.delete(k);
    }
  }

  clear(): void {
    this.map.forEach((v) => this.dispose(v));
    this.map.clear();
  }
}
