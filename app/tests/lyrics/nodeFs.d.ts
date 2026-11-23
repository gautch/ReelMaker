// The project has no @types/node; this is the one fs call the geometry test needs.
declare module 'node:fs' {
  export function readFileSync(path: string): { buffer: ArrayBuffer; byteOffset: number; byteLength: number };
}
