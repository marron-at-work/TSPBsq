// The pinned Bosque parser resolves Core names before local names or imports.
export const coreNames = new Set(`
  Core APIResult Option Result JSON Bool Byte ByteBuffer CChar ChkInt ChkNat Complex CRegex CString
  Decimal DecimalDegree Denied Dropped Error EventList Fail Float Glob Int LatLongCoordinate List
  Map MapEntry Nat None Ok Path PathFragment Queue Rational Regex Rejected Set SHAContentHash Some
  Stack String Success UnicodeChar UUIDv4 UUIDv7 Algorithm CStringOps Interpolate KeyComparator
  ListOps MapOps NumericOps SetOps StringOps XCore
`.trim().split(/\s+/));

const keywords = new Set(`
  recursive api agent as action configs _debug do abort assert concept dispatch const declare debug
  elif else enum env entity ensures fail false field fn function if invariant let match method
  namespace none slice of ok operator struct parallel sequential pred provides ref out inout release
  return requires self some safety spec switch task test this true type datatype using validate var
  when yield continue _ event status resource softcheck errtest chktest example success astype asvalue
`.trim().split(/\s+/));

export const typeName = (name: string) => /^[A-Z][_a-zA-Z0-9]+$/.test(name);
export const variableName = (name: string) => /^[_a-z][_a-zA-Z0-9]*$/.test(name) && !keywords.has(name);
export const memberName = (name: string) => /^[_a-zA-Z][_a-zA-Z0-9]*$/.test(name) && !keywords.has(name);
export const title = (name: string) => name[0].toUpperCase() + name.slice(1);
export const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function reserve(names: Set<string>, wanted: string): string {
  let result = wanted;
  for (let suffix = 2; names.has(result); suffix++) result = `${wanted}_${suffix}`;
  names.add(result);
  return result;
}
