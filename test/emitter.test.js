import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const tsp = join(root, "node_modules/@typespec/compiler/cmd/tsp.js");
const fixture = (...paths) => join(root, "test/fixtures", ...paths);

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  if (result.error) throw result.error;
  return { status: result.status, log: result.stdout + result.stderr };
}

const node = (args, cwd) => run(process.execPath, args, cwd);

function setup(t, files) {
  const dir = mkdtempSync(join(tmpdir(), "typespec-bosque-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(root, join(dir, "node_modules/typespec-bosque"), "junction");
  for (const [name, text] of Object.entries(files)) {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    if (text === undefined) copyFileSync(fixture(name), path);
    else writeFileSync(path, text);
  }
  return dir;
}

function compile(dir, input, out = "out") {
  const output = join(dir, out);
  const result = node([tsp, "compile", input, "--emit", "typespec-bosque", "--output-dir", output, "--pretty=false"], dir);
  const emitted = join(output, "typespec-bosque");
  const paths = existsSync(emitted) ? readdirSync(emitted).sort().map((name) => join(emitted, name)) : [];
  return { ...result, paths, files: Object.fromEntries(paths.map((path) => [basename(path), readFileSync(path, "utf8")])) };
}

function check(...paths) {
  return node([join(root, "scripts/bosque.mjs"), ...paths]);
}

test("the hand-written baseline and the TypeSpec example pass the pinned Bosque compiler", (t) => {
  const baseline = check(fixture("baseline.bsq"));
  assert.equal(baseline.status, 0, baseline.log);

  const dir = setup(t, { "catalog.tsp": undefined });
  const { status, log, paths, files } = compile(dir, "catalog.tsp", "custom-output");
  assert.equal(status, 0, log);
  assert.deepEqual(Object.keys(files), ["Catalog.bsq"]);
  const expected = readFileSync(fixture("baseline.bsq"), "utf8").split("\ntype Rating")[0].trimEnd() + "\n";
  assert.equal(files["Catalog.bsq"], expected);
  const bosque = check(...paths);
  assert.equal(bosque.status, 0, bosque.log);
});

test("resolves declarations and constraints deterministically", (t) => {
  const dir = setup(t, { "shapes.tsp": undefined, "tspconfig.yaml": undefined });
  const first = compile(dir, "shapes.tsp");
  assert.equal(first.status, 0, first.log);
  const second = compile(dir, "shapes.tsp", "again");
  assert.equal(second.status, 0, second.log);
  assert.deepEqual(second.files, first.files);
  assert.deepEqual(Object.keys(first.files), ["Catalog.bsq", "Other.bsq", "TypeSpecGlobal.bsq", "TypeSpecPrimitives.bsq"]);

  const catalog = first.files["Catalog.bsq"];
  assert.match(catalog, /AnswerText \{ field value: String; }\n    AnswerOtherText \{ field value: String; }/);
  assert.match(catalog, /enum State \{ newItem, Waiting, Z }/);
  assert.match(catalog, /entity Recursive \{\n    field child: Recursive;\n}/);
  assert.match(catalog, /entity Order \{\n    field score: Rating;\n    field unrestricted: TypeSpecPrimitives::Uint8;\n    field another: Rating;\n    field later: Later;\n    field shipTo: OrderShipTo_2;\n    invariant \$score\.value <= 4n;\n    invariant \$unrestricted\.value <= 255n;\n    invariant \$later\.flag;\n}/);
  assert.match(catalog, /entity OrderShipTo_2 \{\n    field city: String;\n    invariant \$city !== "";\n}/);
  assert.match(catalog, /type Rating = Nat\{1n, 5n} & \{\n    invariant \$value !== 3n;\n}/);
  assert.match(catalog, /type RefinedRating = Nat\{2n, 5n} & \{\n    invariant \$value !== 3n;\n    invariant \$value !== 4n;\n}/);
  assert.match(catalog, /function find\(word: String, enabled: Bool, score: Catalog::Rating\): TypeSpecGlobal::GlobalItem\n        requires score\.value >= 2n;\n        requires word !== "";\n        requires  enabled ;\n        ensures \$return\.flag;\n        ensures !\$return\.flag \|\n          enabled;/);
  assert.match(catalog, /function capture\(value: CaptureValue\): CaptureResult/);
  assert.match(catalog, /namespace Nested \{[\s\S]*field extra: Other::External;/);

  const result = check(...first.paths);
  assert.equal(result.status, 0, result.log);
});

test("the forecast example preserves its data and contracts as valid Bosque", (t) => {
  const dir = setup(t, { "forecast.tsp": undefined });
  const emitted = compile(dir, "forecast.tsp");
  assert.equal(emitted.status, 0, emitted.log);
  assert.deepEqual(Object.keys(emitted.files), ["Weather.bsq"]);
  const weather = emitted.files["Weather.bsq"];
  assert.equal(weather, readFileSync(fixture("forecast.bsq"), "utf8"));
  assert.match(weather, /field hourly: List<Percentage>;/);
  assert.match(weather, /type Percentage = Int\{0i, 100i};/);
  assert.match(weather, /invariant Regex::accepts\(\/\[0-9\]\{5}\/, \$value\);/);
  assert.match(weather, /invariant \$low\.value <= \$high\.value;/);
  assert.match(weather, /invariant \$min\.value <= \$max\.value;/);
  assert.match(weather, /invariant \$hourly\.empty\(\) \| \$hourly\.size\(\) == 12n;/);
  assert.match(weather, /public function getForecast\(location: String\): Forecast/);
  assert.match(weather, /requires Regex::accepts/);
  assert.match(weather, /ensures .*location\.startsWith<String>\(\$return\.location\.value\);/);
  const bosque = check(...emitted.paths);
  assert.equal(bosque.status, 0, bosque.log);
});

test("the rental example compiles with its imported forecast", (t) => {
  const dir = setup(t, { "rental.tsp": undefined, "forecast.tsp": undefined });
  const emitted = compile(dir, "rental.tsp");
  assert.equal(emitted.status, 0, emitted.log);
  assert.equal(emitted.files["TypeSpecGlobal.bsq"], readFileSync(fixture("rental.bsq"), "utf8"));
  assert.equal(emitted.files["Weather.bsq"], readFileSync(fixture("forecast.bsq"), "utf8"));
  const bosque = check(...emitted.paths);
  assert.equal(bosque.status, 0, bosque.log);
});

test("emits nested arrays with qualified, anonymous, and recursive element types", (t) => {
  const dir = setup(t, {
    "main.tsp": `
namespace Other { model Entry { flag: boolean; } }
namespace Example {
  model Batch {
    entries: Other.Entry[][];
    inline: Array<{ flag: boolean; }>;
    children: Batch[];
    counts: uint8[];
  }
  union Answer { entries: Other.Entry[] }
  op collect(values: Array<Other.Entry>): Other.Entry[];
}
`,
  });
  const emitted = compile(dir, "main.tsp");
  assert.equal(emitted.status, 0, emitted.log);
  const example = emitted.files["Example.bsq"];
  assert.match(example, /using Other;/);
  assert.match(example, /field entries: List<List<Other::Entry>>;/);
  assert.match(example, /field inline: List<BatchInlineItem>;/);
  assert.match(example, /entity BatchInlineItem \{\n    field flag: Bool;/);
  assert.match(example, /field children: List<Batch>;/);
  assert.match(example, /field counts: List<TypeSpecPrimitives::Uint8>;/);
  assert.match(example, /AnswerEntries \{ field value: List<Other::Entry>; }/);
  assert.match(example, /function collect\(values: List<Other::Entry>\): List<Other::Entry>/);
  const bosque = check(...emitted.paths);
  assert.equal(bosque.status, 0, bosque.log);
});

test("copies ill-typed expressions unchanged for Bosque to reject", (t) => {
  const dir = setup(t, { "ill-typed.tsp": undefined });
  const { status, log, paths, files } = compile(dir, "ill-typed.tsp");
  assert.equal(status, 0, log);
  assert.match(files["Example.bsq"], /requires word;/);
  const result = check(...paths);
  assert.equal(result.status, 1, result.log);
  assert.match(result.log, /Requires expression does not have a boolean type -- got String/);
});

test("excludes imported library declarations even in a merged application namespace", (t) => {
  const dir = setup(t, {
    "node_modules/supporting-models/package.json": '{"name":"supporting-models","tspMain":"main.tsp"}',
    "node_modules/supporting-models/main.tsp": "namespace Shared; model LibraryItem { amount: float64; }",
    "valid.tsp": 'import "supporting-models"; namespace Shared; model AppItem { flag: boolean; }',
    "invalid.tsp": 'import "supporting-models"; namespace Shared; model AppItem { item: LibraryItem; }',
  });
  const valid = compile(dir, "valid.tsp");
  assert.equal(valid.status, 0, valid.log);
  assert.deepEqual(Object.keys(valid.files), ["Shared.bsq"]);
  assert.match(valid.files["Shared.bsq"], /entity AppItem/);
  assert.doesNotMatch(valid.files["Shared.bsq"], /LibraryItem/);

  const invalid = compile(dir, "invalid.tsp", "invalid-out");
  assert.equal(invalid.status, 1, invalid.log);
  assert.match(invalid.log, /invalid\.tsp:1:\d+.*Type 'Shared\.LibraryItem' is not supported/);
  assert.deepEqual(invalid.paths, []);
});

test("qualifies references without shadowing explicit or Core names", (t) => {
  const dir = setup(t, {
    "main.tsp": `
alias ExternalItem = Other.External;
namespace Other { model External {} }
namespace Catalog {
  model Other {}
  model String { text: string; }
  model Item { local: String; outside: ExternalItem; }
}
namespace String {
  model Entry {}
  namespace Details { model Link { entry: Entry; } }
}
`,
  });
  const emitted = compile(dir, "main.tsp");
  assert.equal(emitted.status, 0, emitted.log);
  assert.match(emitted.files["Catalog.bsq"], /using Other as RefOther;/);
  assert.match(emitted.files["Catalog.bsq"], /field local: Catalog::String;/);
  assert.match(emitted.files["Catalog.bsq"], /field outside: RefOther::External;/);
  const bosque = check(...emitted.paths);
  assert.equal(bosque.status, 0, bosque.log);
});

test("uses checked augmented constraints on built-in scalars", (t) => {
  const dir = setup(t, {
    "main.tsp": `
import "typespec-bosque";
using Bosque;
namespace Example;
@@minValue(uint8, 2);
@@invariant(boolean, "$value");
model Item { count: uint8; enabled: boolean; }
`,
  });
  const emitted = compile(dir, "main.tsp");
  assert.equal(emitted.status, 0, emitted.log);
  assert.match(emitted.files["TypeSpecPrimitives.bsq"], /type Uint8 = Nat\{2n, 255n};/);
  assert.match(emitted.files["TypeSpecPrimitives.bsq"], /type Boolean = Bool & \{\n    invariant \$value;\n}/);
  const bosque = check(...emitted.paths);
  assert.equal(bosque.status, 0, bosque.log);
});

test("the Bosque checker enforces precise integer endpoints", (t) => {
  const dir = setup(t, { "boundaries.tsp": undefined });
  const emitted = compile(dir, "boundaries.tsp");
  assert.equal(emitted.status, 0, emitted.log);

  const data = (body) => {
    const file = join(dir, "data.bsq");
    writeFileSync(file, `namespace Bounds;\n${body}\n`);
    return check(...emitted.paths, file);
  };
  const correct = data(`
    const low: Rating = 1n<Rating>;
    const high: Rating = 5n<Rating>;
    const start: Window = -9223372036854775807I<Window>;
    const end: Window = 9223372036854775806I<Window>;
    const unsignedHigh: TypeSpecPrimitives::Uint64 = 18446744073709551615N<TypeSpecPrimitives::Uint64>;
  `);
  assert.equal(correct.status, 0, correct.log);

  const incorrect = data(`
    const low: Rating = 0n<Rating>;
    const high: Rating = 6n<Rating>;
    const start: Window = -9223372036854775808I<Window>;
    const end: Window = 9223372036854775807I<Window>;
    const unsignedHigh: TypeSpecPrimitives::Uint64 = 18446744073709551616N<TypeSpecPrimitives::Uint64>;
  `);
  assert.equal(incorrect.status, 1, incorrect.log);
  assert.match(incorrect.log, /Value 0n is below range minimum 1n/);
  assert.match(incorrect.log, /Value 6n is above range maximum 5n/);
  assert.match(incorrect.log, /Value -9223372036854775808I is below range minimum -9223372036854775807I/);
  assert.match(incorrect.log, /Value 9223372036854775807I is above range maximum 9223372036854775806I/);
  assert.match(incorrect.log, /Value 18446744073709551616N is above range maximum 18446744073709551615N/);
});

test("enforces runtime numeric boundaries on constructed data", { skip: process.env.BOSQUE_RUNTIME !== "1" }, (t) => {
  const dir = setup(t, { "boundaries.tsp": undefined });
  const emitted = compile(dir, "boundaries.tsp");
  assert.equal(emitted.status, 0, emitted.log);
  const out = join(dir, "cppout");
  const generated = node([join(root, ".bosque-core/bin/src/cmd/bosque.js"), "--namespace", "BoundaryChecks",
    "--output", out, ...emitted.paths, fixture("boundaries.bsq")]);
  assert.equal(generated.status, 0, generated.log);
  const built = run("make", ["-f", join(out, "Makefile"), "CPPFLAGS_OPT.testing=-O0"]);
  assert.equal(built.status, 0, built.log);

  for (const [mode, input] of [[0, 1], [0, 5], [1, 4], [2, 5], [3, 0], [3, 255]]) {
    const result = run(join(out, "app"), [`${mode}i`, `${input}n`], dir);
    assert.equal(result.status, 0, result.log);
    assert.equal(result.log.trim(), "true");
  }
  for (const [mode, input, diagnostic] of [
    [0, 0, /range minimum 1n/], [0, 6, /range maximum 5n/],
    [1, 5, /Failed Invariant/], [3, 256, /range maximum 255n/],
  ]) {
    const result = run(join(out, "app"), [`${mode}i`, `${input}n`], dir);
    assert.notEqual(result.status, 0, result.log);
    assert.match(result.log, diagnostic);
  }
});

const unsupported = [
  ["model inheritance", "model Base {} model Derived extends Base {}", /Model inheritance/],
  ["the wrong decorator target", '@pre("true") model Item {}', /decorator-wrong-target/],
  ["a non-string condition", "@post(true) op bad(): boolean;", /invalid-argument/],
  ["a blank condition", '@post(" \\t") op bad(): boolean;', /blank-contract/],
  ["optional properties", "model Item { missing?: string; }", /Optional field 'missing'/],
  ["optional parameters", "op bad(missing?: string): boolean;", /Optional parameter 'missing'/],
  ["valued enums", 'enum Choice { first: "different" }', /Explicit value on enum member/],
  ["unnamed union variants", "union Choice { string }", /Unnamed variant/],
  ["nullable unions", "union Choice { empty: null }", /nullable/],
  ["anonymous unions", "op bad(): string | boolean;", /Anonymous, nullable, or external union/],
  ["interface operations", "interface Actions { act(): string; }", /Interface 'Actions' is not supported/],
  ["indexed records", "model Item { values: Record<int8>; }", /Collection or indexed model/],
  ["named array models", "model Items is Array<int8>;", /Collection or indexed model/],
  ["unsupported array elements", "model Item { values: float64[]; }", /Built-in scalar 'float64'/],
  ["array item constraints", "model Item { @minItems(1) values: int8[]; }", /@minItems is not supported/],
  ["generic definitions", "model Box<T> { value: T; }", /Generic model 'Box'/],
  ["unbounded integers", "op bad(): integer;", /Built-in scalar 'integer'/],
  ["unsupported scalar bases", "scalar Real extends float64;", /Built-in scalar 'float64'/],
  ["empty integer ranges", "@minValueExclusive(255) scalar Empty extends uint8;", /leave no representable values/],
  ["unsupported constraints", 'model Item { @pattern("abc") code: string; }', /@pattern is not supported/],
  ["keyword field names", "model Item { `return`: string; }", /Field name 'return' cannot be represented/],
];

for (const [name, input, diagnostic] of unsupported) {
  test(`rejects ${name} without emitting an otherwise-valid namespace`, (t) => {
    const dir = setup(t, {
      "main.tsp": `import "typespec-bosque"; using Bosque;\nnamespace Valid { model Item {} }\nnamespace Invalid { ${input} }\n`,
    });
    const { status, log, paths } = compile(dir, "main.tsp");
    assert.equal(status, 1, log);
    assert.match(log, /main\.tsp:3:\d+/);
    assert.match(log, diagnostic);
    assert.deepEqual(paths, []);
  });
}
