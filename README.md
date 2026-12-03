# TypeSpec → Bosque

`typespec-bosque` emits Bosque data declarations and namespace functions from a checked TypeSpec program. It does not generate business logic, HTTP routing, serialization, or servers. Every generated function body is `abort;`; the functions are signatures and contracts, not implementations.

## Install and emit

Use Node.js 22.18+ on the 22.x line, or 24.11+. The compiler is pinned to TypeSpec `1.18.0`. The emitter is written in strict TypeScript; `npm run build` compiles `src/` to `dist/`. In this repository, run `npm ci` and `npm pack` (which builds automatically). Then install the resulting tarball in a TypeSpec project:

```sh
npm install --save-dev @typespec/compiler@1.18.0 /path/to/typespec-bosque-0.1.0.tgz
npx tsp compile main.tsp --emit typespec-bosque --output-dir tsp-output
```

For `main.tsp`, use [the Catalog example](test/fixtures/catalog.tsp):

```tsp
import "typespec-bosque";
using Bosque;

namespace Catalog;

@invariant("$name !== \"\"")
model Item {
  name: string;
}

@pre("name !== \"\"")
@post("$return.name === name")
op lookup(name: string): Item;
```

The command emits `tsp-output/typespec-bosque/Catalog.bsq`. There is one file per top-level namespace; nested namespaces retain their hierarchy as blocks because Bosque cannot reopen a nested namespace across files. Global declarations live in `TypeSpecGlobal`, and bounded representations of built-in integers live in `TypeSpecPrimitives` when needed. These generated namespaces and synthesized names take suffixes on collision. The emitter adds imports and qualifies references across namespaces. TypeSpec or emitter errors prevent new output; files from prior runs are not removed.

## Supported declarations and constraints

| TypeSpec | Bosque |
| --- | --- |
| `boolean`, `string` | `Bool`, `String` |
| `int8`, `int16`, `int32` | `Int` constrained to −2^(bits−1) through 2^(bits−1)−1 |
| `uint8`, `uint16`, `uint32` | `Nat` constrained to 0 through 2^bits−1 |
| `safeint` | `Int` constrained to ±(2^53−1) |
| `int64`, `uint64` | `ChkInt` and `ChkNat` with exact 64-bit bounds, respectively. Supported by the pinned Bosque source checker; its C++ backend cannot yet emit literals outside the `Int`/`Nat` range. |
| `integer`, `numeric` | Rejected: no unbounded integer or general numeric mapping |
| `float`, `float32`, `float64`, `decimal`, `decimal128` | Rejected: no supported precision mapping |
| `bytes`, `url`, `plainDate`, `plainTime`, `utcDateTime`, `offsetDateTime`, `duration`, `unixTimestamp32`, `TypeRef` | Rejected |
| User-defined scalar | Named `type` without constructors. The scalar chain is flattened to a primitive with the intersection of its ranges and all its custom invariants. |
| Named and anonymous models | `entity` with checked fields in order, including spreads. Anonymous names are derived from the first use site in deterministic traversal order. |
| `T[]`, `Array<T>` | `List<T>` with recursively resolved element types, including nested arrays. |
| Enum | `enum` with unchanged member names. Explicit values are rejected. |
| Named union with named variants | `datatype` with a separate case for each alternative. For example, `Answer`'s `text` becomes `AnswerText`, with a `value` field for its payload. |
| Namespace operation | `public function` with the same parameter names, order, and return type; TypeSpec `void` omits the Bosque return annotation. |

Model inheritance, named array models, other indexers and collections, generic declarations and instantiated generic types other than built-in arrays, optional or defaulted fields and parameters, nullable or anonymous unions, interface operations, and references to external data declarations are not supported. Documentation and transport/serialization metadata are not emitted. Length, item count, pattern, and format constraints are rejected rather than approximated.

`@minValue`, `@maxValue`, `@minValueExclusive`, and `@maxValueExclusive` support exact integer bounds. The emitter uses native inclusive ranges for scalars and equivalent local invariants for fields (`requires` for parameters). A field constraint does not change other uses of the same scalar. Exclusive integer endpoints are shifted by one, without rounding. In Bosque, use `.value` to access the primitive inside a named numeric type.

`@pre` and `@post` apply to operations; `@invariant` applies to models and scalars. To decorate an inline anonymous model, enable TypeSpec's `declaration-expressions` feature in a `kind: project` configuration and write `field: @invariant("...") model { ... };`. Each decorator takes one non-blank string containing a Bosque boolean expression without a trailing semicolon. Within each kind, clauses are emitted in source order. The emitter copies decoded expressions unchanged; Bosque checks them. Contracts can use parameter names, `$return` in postconditions, `$field` in model invariants, and `$value` in scalar invariants. Treat expressions as trusted project source, not end-user input.

## Verify against Bosque

From a clean checkout:

```sh
npm ci
npm run bosque:setup
npm run bosque:check -- test/fixtures/baseline.bsq
npm test
```

The setup builds BosqueCore at revision `2acee1c1a74937605f72f00f2e0704bd52eb4e51` in `.bosque-core/`. The `bosque:check` command accepts all generated `.bsq` files together and type-checks them without a business implementation or native build. `npm test` builds the emitter and includes TypeSpec CLI compilation and Bosque checking of the Catalog and Forecast examples, repeated emission, and positive and negative fixtures.

To emit and check the [Forecast example](test/fixtures/forecast.tsp) directly:

```sh
npm run build
npx tsp compile test/fixtures/forecast.tsp --emit typespec-bosque --output-dir tsp-output
npm run bosque:check -- tsp-output/typespec-bosque/Weather.bsq
```

The example retains hourly percentages as a `List<Percentage>`, empty or containing 12 entries. Its ZIP-code validation uses an explicit Bosque `Regex::accepts` invariant instead of translating TypeSpec's `@pattern`. Numeric contracts compare named scalar `.value` fields; collection sizes use `Nat` literals such as `12n`.

Run `npm run test:runtime` to build and execute the data-only numeric boundary checks. It requires GNU Make, a GNU C++23 toolchain, and the Boost.Regex, ICU, liburing, and OpenSSL development libraries. It constructs generated data types; it never invokes a stub.
