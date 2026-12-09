// Globals that exist both in Node and in browsers. `ddpack` has neither DOM nor Node typings
// (it must run in both), so only what is actually used is declared here.

declare class TextDecoder {
  constructor(label?: string, options?: { fatal?: boolean });
  decode(input?: Uint8Array): string;
}

declare class TextEncoder {
  encode(input?: string): Uint8Array;
}
