namespace Bounds;

@minValue(1)
@maxValue(5)
scalar Rating extends uint8;

@minValueExclusive(-9223372036854775808)
@maxValue(9223372036854775806)
scalar Window extends int64;

model Sample {
  @maxValueExclusive(5)
  capped: Rating;
  other: Rating;
  raw: uint8;
}

model Wide {
  wide: uint64;
}
