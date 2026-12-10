// Globals that exist in Node workers and in Web Workers. plugin-api has neither DOM nor Node
// typings (it must run in both), so only what is actually used is declared here.

interface LumencartaWebCrypto {
  randomUUID(): string;
}

declare const crypto: LumencartaWebCrypto;
declare function setTimeout(handler: () => void, ms: number): unknown;
declare function clearTimeout(timer: unknown): void;
declare function structuredClone<T>(value: T): T;
