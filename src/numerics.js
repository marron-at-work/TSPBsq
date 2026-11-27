import {
  $format, $maxItems, $maxLength, $maxValue, $maxValueExclusive,
  $minItems, $minLength, $minValue, $minValueExclusive, $pattern,
  getMaxItemsAsNumeric, getMaxLengthAsNumeric, getMaxValueAsNumeric, getMaxValueExclusiveAsNumeric,
  getMinItemsAsNumeric, getMinLengthAsNumeric, getMinValueAsNumeric, getMinValueExclusiveAsNumeric,
  getFormat, getPattern,
} from "@typespec/compiler";

const signed = (bits, base = "Int", suffix = "i") => {
  const limit = 1n << (BigInt(bits) - 1n);
  return { base, suffix, min: -limit, max: limit - 1n };
};
const unsigned = (bits, base = "Nat", suffix = "n") => ({
  base, suffix, min: 0n, max: (1n << BigInt(bits)) - 1n,
});

export const primitives = new Map(Object.entries({
  boolean: { base: "Bool" },
  string: { base: "String" },
  int8: signed(8),
  int16: signed(16),
  int32: signed(32),
  int64: signed(64, "ChkInt", "I"),
  uint8: unsigned(8),
  uint16: unsigned(16),
  uint32: unsigned(32),
  uint64: unsigned(64, "ChkNat", "N"),
  safeint: { base: "Int", suffix: "i", min: -9007199254740991n, max: 9007199254740991n },
}));

export const isInteger = (range) => range?.suffix !== undefined;
export const literal = (value, range) => `${value}${range.suffix}`;

const otherConstraints = [
  ["minLength", getMinLengthAsNumeric, $minLength], ["maxLength", getMaxLengthAsNumeric, $maxLength],
  ["pattern", getPattern, $pattern], ["minItems", getMinItemsAsNumeric, $minItems],
  ["maxItems", getMaxItemsAsNumeric, $maxItems], ["format", getFormat, $format],
];
const numericBounds = [
  ["minValue", getMinValueAsNumeric, $minValue, "min", 0n],
  ["maxValue", getMaxValueAsNumeric, $maxValue, "max", 0n],
  ["minValueExclusive", getMinValueExclusiveAsNumeric, $minValueExclusive, "min", 1n],
  ["maxValueExclusive", getMaxValueExclusiveAsNumeric, $maxValueExclusive, "max", -1n],
];

export function constrain(program, target, range, fail) {
  const annotationFor = (decorator) => target.decorators.find((application) => application.decorator === decorator)?.node ?? target;
  for (const [name, get, decorator] of otherConstraints) {
    if (get(program, target) !== undefined) {
      fail(annotationFor(decorator), `@${name} is not supported on '${target.name}'.`);
    }
  }

  let result = range;
  let lastBound;
  for (const [name, get, decorator, side, offset] of numericBounds) {
    const value = get(program, target);
    if (value === undefined) continue;
    const annotation = annotationFor(decorator);
    const integer = value.asBigInt();
    if (!isInteger(range) || integer === null) {
      fail(annotation, `@${name} on '${target.name}' requires a supported integer type and an exact integer bound.`);
      continue;
    }

    // On integers, moving an exclusive endpoint by one preserves the set exactly.
    const bound = integer + offset;
    if (side === "min" ? bound > result.min : bound < result.max) {
      result = { ...result, [side]: bound };
      lastBound = annotation;
    }
  }
  if (isInteger(result) && result.min > result.max && result !== range) {
    fail(lastBound ?? target, `Numeric constraints on '${target.name}' leave no representable values.`);
  }
  return result;
}

export function rangeSyntax(range) {
  return isInteger(range) ? `{${literal(range.min, range)}, ${literal(range.max, range)}}` : "";
}
