/**
 * @lumencarta/ddpack
 *
 * Reader for .dungeondraft_pack files (Godot PCK) and the asset catalog.
 * Must run in Node and in the browser without a window: no PixiJS, no DOM, no Node APIs
 * (Node file access lives in `@lumencarta/ddpack/node`).
 */
export const PACKAGE_NAME = '@lumencarta/ddpack';

export { memorySource, type ByteSource } from './pck/byte-source';
export { PackError, type PackErrorCode } from './pck/errors';
export { readEntry, readPckIndex, type PckEntry, type PckIndex } from './pck/reader';
