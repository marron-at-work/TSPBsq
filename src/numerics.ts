import {
  $format, $maxItems, $maxLength, $maxValue, $maxValueExclusive,
  $minItems, $minLength, $minValue, $minValueExclusive, $pattern,
  getMaxItemsAsNumeric, getMaxLengthAsNumeric, getMaxValueAsNumeric, getMaxValueExclusiveAsNumeric,
  getMinItemsAsNumeric, getMinLengthAsNumeric, getMinValueAsNumeric, getMinValueExclusiveAsNumeric,
  getFormat, getPattern,
} from "@typespec/compiler";
import type { DecoratorFunction, DiagnosticTarget, Model, ModelProperty, Program, Scalar } from "@typespec/compiler";

export interface IntegerRange {
  base: string;
  suffix: string;
  min: bigint;
  max: bigint;
}

export type PrimitiveRange = IntegerRange | { base: string; suffix?: never };
export type ReportUnsupported = (target: DiagnosticTarget, reason: string) => void;

const signed = (bits: number, base = "Int", suffix = "i"): IntegerRange => {
  const limit = 1n << (BigInt(bits) - 1n);
  return { base, suffix, min: -limit, max: limit - 1n };
};
const unsigned = (bits: number, base = "Nat", suffix = "n"): IntegerRange => ({
  base, suffix, min: 0n, max: (1n << BigInt(bits)) - 1n,
});

export const primitives = new Map<string, PrimitiveRange>(Object.entries({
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

export const isInteger = (range: PrimitiveRange | undefined): range is IntegerRange => range?.suffix !== undefined;
export const literal = (value: bigint, range: IntegerRange): string => `${value}${range.suffix}`;

const otherConstraints = [
  ["minLength", getMinLengthAsNumeric, $minLength], ["maxLength", getMaxLengthAsNumeric, $maxLength],
  ["pattern", getPattern, $pattern], ["minItems", getMinItemsAsNumeric, $minItems],
  ["maxItems", getMaxItemsAsNumeric, $maxItems], ["format", getFormat, $format],
] as const;
const numericBounds = [
  ["minValue", getMinValueAsNumeric, $minValue, "min", 0n],
  ["maxValue", getMaxValueAsNumeric, $maxValue, "max", 0n],
  ["minValueExclusive", getMinValueExclusiveAsNumeric, $minValueExclusive, "min", 1n],
  ["maxValueExclusive", getMaxValueExclusiveAsNumeric, $maxValueExclusive, "max", -1n],
] as const;

export function constrain(program: Program, target: Scalar | ModelProperty | Model, range: PrimitiveRange, fail: ReportUnsupported): PrimitiveRange;
export function constrain(program: Program, target: Scalar | ModelProperty | Model, range: PrimitiveRange | undefined, fail: ReportUnsupported): PrimitiveRange | undefined;
export function constrain(program: Program, target: Scalar | ModelProperty | Model, range: PrimitiveRange | undefined, fail: ReportUnsupported): PrimitiveRange | undefined {
  const annotationFor = (decorator: DecoratorFunction): DiagnosticTarget =>
    target.decorators.find((application) => application.decorator === decorator)?.node ?? target;
  for (const [name, get, decorator] of otherConstraints) {
    if (get(program, target) !== undefined) {
      fail(annotationFor(decorator), `@${name} is not supported on '${target.name}'.`);
    }
  }

  let result = range;
  let lastBound: DiagnosticTarget | undefined;
  for (const [name, get, decorator, side, offset] of numericBounds) {
    const value = get(program, target);
    if (value === undefined) continue;
    const annotation = annotationFor(decorator);
    const integer = value.asBigInt();
    if (!isInteger(result) || integer === null) {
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

export function rangeSyntax(range: PrimitiveRange): string {
  return isInteger(range) ? `{${literal(range.min, range)}, ${literal(range.max, range)}}` : "";
}
