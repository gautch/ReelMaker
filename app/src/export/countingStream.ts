export interface WritableLike { write(chunk: unknown): Promise<void>; close(): Promise<void>; abort(reason?: unknown): Promise<void> }

function lengthOf(data: unknown): number {
  if (data && typeof data === 'object') {
    const d = data as { byteLength?: unknown; size?: unknown };
    if (typeof d.byteLength === 'number') return d.byteLength;
    if (typeof d.size === 'number') return d.size;
  }
  return 0;
}

// Wraps a writable stream and tracks the output size so far. Every call is forwarded unchanged to the inner stream.
// `bytes` is the largest (position + data length) seen over positioned write chunks, or the running sum for plain chunks.
export function countingStream<T extends WritableLike>(inner: T): T & { readonly bytes: number } {
  let bytes = 0;
  const write = (chunk: unknown): Promise<void> => {
    const c = chunk as { type?: unknown; data?: unknown; position?: unknown } | null;
    if (c && typeof c === 'object' && c.type === 'write' && 'data' in c) {
      const end = (typeof c.position === 'number' ? c.position : bytes) + lengthOf(c.data);
      if (end > bytes) bytes = end;
    } else {
      bytes += lengthOf(chunk);
    }
    return inner.write(chunk);
  };
  return new Proxy(inner, {
    get(target, prop) {
      if (prop === 'bytes') return bytes;
      if (prop === 'write') return write;
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  }) as T & { readonly bytes: number };
}
