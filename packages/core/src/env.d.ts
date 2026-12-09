// Globals that exist both in Node (>= 19) and in browsers. `core` has neither DOM nor Node
// typings (it must run in both), so only what is actually used is declared here.

interface LumencartaWebCrypto {
  randomUUID(): string;
}

declare const crypto: LumencartaWebCrypto;
