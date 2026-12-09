import { describe, expect, it } from 'vitest';
import { parsePoolVector2Array, parseVector2 } from '../src/index';

describe('Godot values', () => {
  it('parses Vector2', () => {
    expect(parseVector2('Vector2( 1152, 256.5 )')).toEqual({ x: 1152, y: 256.5 });
    expect(parseVector2('Vector2(-1,1e2)')).toEqual({ x: -1, y: 100 });
    expect(parseVector2('Vector3( 1, 2, 3 )')).toBeUndefined();
    expect(parseVector2(42)).toBeUndefined();
  });

  it('parses PoolVector2Array', () => {
    expect(parsePoolVector2Array('PoolVector2Array( 256, 256, 1792, 256 )')).toEqual([
      { x: 256, y: 256 },
      { x: 1792, y: 256 },
    ]);
    expect(parsePoolVector2Array('PoolVector2Array(  )')).toEqual([]);
    expect(parsePoolVector2Array('PoolVector2Array( 1, 2, 3 )')).toBeUndefined();
    expect(parsePoolVector2Array('PoolVector2Array( 1, x )')).toBeUndefined();
    expect(parsePoolVector2Array('[1, 2]')).toBeUndefined();
    expect(parsePoolVector2Array(null)).toBeUndefined();
  });
});
