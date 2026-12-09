export type PackErrorCode = 'not_a_pack' | 'unsupported_version' | 'truncated' | 'corrupt' | 'io';

/** A problem with one pack file. The message names the file and says what is wrong. */
export class PackError extends Error {
  override readonly name = 'PackError';

  constructor(
    readonly code: PackErrorCode,
    readonly packName: string,
    detail: string,
  ) {
    super(`${packName}: ${detail}`);
  }
}
