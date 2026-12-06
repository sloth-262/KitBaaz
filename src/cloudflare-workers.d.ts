// The parts of the Cloudflare Workers runtime this site uses (src/lib/site-data.ts,
// src/lib/payment-attempts.ts, src/lib/kits.ts, src/lib/photos.ts).
// Written by hand: the full file from `wrangler types` clashes with the browser
// types used by the pages' scripts.
declare module 'cloudflare:workers' {
  interface KV {
    get<T>(key: string, type: 'json'): Promise<T | null>;
    get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
    get(key: string, options: { type: 'stream'; cacheTtl?: number }): Promise<ReadableStream | null>;
    put(key: string, value: string | ArrayBuffer, options?: { expirationTtl?: number; metadata?: unknown }): Promise<void>;
    delete(key: string): Promise<void>;
    list<M>(options: { prefix: string }): Promise<{ keys: { name: string; metadata?: M }[] }>;
  }
  interface D1Statement {
    bind(...values: (string | number | null)[]): D1Statement;
    all<T>(): Promise<{ results: T[] }>;
    first<T>(): Promise<T | null>;
    run(): Promise<{ meta: { changes: number } }>;
  }
  interface D1 {
    prepare(sql: string): D1Statement;
  }
  export const env: { SITE_CACHE: KV; KIT_PHOTOS: KV; DB: D1 }; // bindings in wrangler.jsonc
  export function waitUntil(promise: Promise<unknown>): void;
}
