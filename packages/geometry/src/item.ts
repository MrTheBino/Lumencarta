/**
 * Element `index` of `list`; throws if it does not exist. For index arithmetic that is correct by
 * construction (e.g. `i % n`), where `noUncheckedIndexedAccess` cannot see that.
 */
export function item<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined)
    throw new RangeError(`Index ${index} out of range (length ${list.length})`);
  return value;
}
