/** Random access to the bytes of a pack file, wherever it lives (file, IPC, memory). */
export interface ByteSource {
  /** Total size in bytes. */
  readonly size: number;
  /** Reads `length` bytes from `offset`. Must return exactly that many bytes, or reject. */
  read(offset: number, length: number): Promise<Uint8Array>;
}

/** A byte source over bytes in memory (tests, the browser build). */
export function memorySource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    read(offset, length) {
      if (offset < 0 || length < 0 || offset + length > bytes.length) {
        return Promise.reject(
          new RangeError(
            `Read of ${length} bytes at ${offset} is outside the ${bytes.length}-byte source`,
          ),
        );
      }
      return Promise.resolve(bytes.subarray(offset, offset + length));
    },
  };
}
