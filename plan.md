# TypeSpec -> Bosque emitter

**Confirmed scope:** Read a [TypeSpec](https://typespec.io/) program and emit [Bosque](https://github.com/BosqueLanguage/BosqueCore) source. This is one-way: the emitter does not read Bosque or produce TypeSpec. Generate data declarations and namespace functions. Operations supply signatures and contracts, not business logic; use a valid Bosque declaration or a non-returning stub. HTTP routing, serialization, and server generation are out of scope.

The mappings, milestones, and v1 boundaries below are proposals for review before implementation.

## Example: what a user writes and gets back

Given the emitter's decorators in scope, the user writes:

```tsp
namespace Catalog;

@invariant("$name !== \"\"")
model Item {
  name: string;
}

@pre("name !== \"\"")
@post("$return.name === name")
op lookup(name: string): Item;
```

Expected Bosque shape, shown with the stub option:

```bsq
declare namespace Catalog;

entity Item {
    field name: String;
    invariant $name !== "";
}

public function lookup(name: String): Item
    requires name !== "";
    ensures $return.name === name;
{
    abort;
}
```

`\"\"` in the TypeSpec literal becomes `""` in Bosque. The emitter copies the **decoded string value**, not the TypeSpec source spelling: it adds the clause keyword and terminating semicolon, but does not translate operators, rename references, evaluate the expression, or escape it again. Authors supply one Bosque boolean expression without a trailing semicolon. Parameter names, `$return`, and `$field` refer to the Bosque contract scope. These strings are trusted project source, not a safe way to accept expressions from end users.

## Declaration mapping

| TypeSpec input | Bosque output | Rule to implement |
| --- | --- | --- |
| Built-in scalar | Closest faithful primitive or constrained type | Start with `boolean -> Bool` and `string -> String`. For each numeric type record signedness, bounds, and precision. A wider target needs the source bounds enforced; do not silently narrow or round. |
| User-defined scalar | Named `type` declaration | Resolve the base scalar chain and retain constraints at every level. Keep the declared name at use sites. |
| Named model without inheritance | `entity` | Compute the effective field set from the checked model, including supported spreads. Emit each field once with its resolved type. Reject `extends` rather than dropping a base model. |
| Anonymous model | Synthesized named `entity` | Use a stable name derived from its namespace and use site. For example, `model Order { shipTo: { city: string; }; }` could reference `OrderShipTo`. Reserve explicit names first and disambiguate generated names deterministically. |
| Enum | `enum` | Preserve member names. Do not silently discard explicit string or numeric values if Bosque cannot represent their semantics. |
| Named union | `datatype` | Give each named variant its own case and retain its payload type. For `union Answer { text: string, flag: boolean }`, the cases must be distinguishable even if two variants later use the same payload type. |
| Operation | Namespace `function` | Preserve the operation name, parameter names and order, return type, and contracts. No synthesized success value or implementation hook. |

Collect names before rendering bodies so forward references and recursive models do not trigger recursive expansion. Keep user-visible field and parameter names unchanged wherever contracts can reference them. If a name cannot be represented, diagnose it rather than silently breaking an opaque expression.

## Contracts and built-in decorators

| Decorator | Accepted target in v1 | Output |
| --- | --- | --- |
| `@pre(condition)` | Operation | One `requires` clause per occurrence |
| `@post(condition)` | Operation | One `ensures` clause per occurrence |
| `@invariant(condition)` | Named or anonymous model | One `invariant` clause per occurrence on the emitted entity |

Declare typed TypeSpec decorators with a `valueof string` argument; store their values on the checked program, not in process-global state. Reject wrong targets, non-string arguments, and blank conditions at the annotation. Preserve source order within each kind, even when decorators are stacked. Bosque, not the emitter, is responsible for parsing and type-checking expression bodies.

For built-ins, start with `@minValue` and `@maxValue` on numeric scalars and fields. Prefer a native Bosque constraint if it has **identical** semantics; otherwise emit an equivalent invariant at the declaration that owns the value. A field-only constraint must not change every use of its scalar. For example, `@minValue(1) @maxValue(5) scalar Rating extends uint8;` must allow 1 and 5 and exclude 0 and 6. A separate `uint8` field must still allow 0. Distinguish inclusive and exclusive bounds; never approximate a value constraint or silently replace it with documentation. Decide support for lengths and patterns separately (units and regex dialects may differ).

## Implementation milestones

| Step | Subtasks | Done when |
| --- | --- | --- |
| 1. Establish a compiler baseline | Pin a TypeSpec compiler version and BosqueCore revision. Hand-write and check the example above. Settle the valid function declaration/stub form, contract bindings, and target syntax for constrained types and datatypes. | A documented command type-checks the Bosque fixture without supplying a business implementation. |
| 2. Wire up the emitter and decorator library | Create one installable package with TypeSpec decorator declarations, implementations, and the emitter entry point. Compile a minimal `.tsp` through `tsp compile ... --emit ...`; respect the compiler's output directory. | A fixture imports the library, selects the emitter, and gets a `.bsq` file in the expected directory. |
| 3. Collect and resolve declarations | Walk application namespaces in the checked program, excluding compiler/library declarations. Index named declarations and referenced anonymous models. Resolve references, effective fields, and output names before rendering. | Fixtures cover a spread, a forward reference, a recursive model, and an anonymous name colliding with an explicit model name. |
| 4. Render the supported mappings | Build the primitive/constraint mapping table; implement scalars, entities, enums, datatypes, then functions. Use stable declaration/file ordering and namespace-qualified references where needed. | Representative generated declarations type-check together. Compiling identical input twice yields byte-identical output. |
| 5. Attach contracts and constraints | Lower supported built-ins, then render collected custom clauses on their owners. Keep explicit clauses even when a built-in also applies. | The example emits the shown clauses; fixtures cover repeated clauses, escaped quotes, and a field-local bound on a reused scalar. |
| 6. Ship diagnostics and usage instructions | Report unsupported shapes or unrepresentable constraints at the source location, naming the construct. Validate the full program before writing files. Document installation, import, compile command, support table, and stub behavior. | Invalid TypeSpec or an unsupported construct fails with a targeted diagnostic and no partial new output. A clean checkout can run the end-to-end example. |

**Acceptance checks:** Compile real TypeSpec fixtures, compare generated text for names, order, and expression fidelity, and type-check supported outputs with the pinned Bosque toolchain. Exercise numeric boundaries using a data-only Bosque fixture, not by calling a stub. Include a deliberately ill-typed Bosque condition: it should pass through unchanged and fail the Bosque check, not be guessed at or rewritten. Negative emitter fixtures should include model inheritance and `@pre` on a model.

## Decisions for review

- **Type coverage:** Proposed first slice is booleans, strings, and integers with proven range mappings. List an explicit outcome for every other built-in scalar. Reject unsupported scalars, optional fields/parameters, nullable or anonymous unions, collections, and generics until their semantics are specified; do not treat absence as a default value.
- **Declaration coverage:** Start with simple enums, named union variants, namespace-level `op`s, and models with ordinary fields and spreads. Diagnose explicitly valued enums, unnamed union variants, interface operations, and indexers unless a faithful mapping is agreed.
- **Output layout:** Proposed default is one file per application namespace, mirroring nested namespaces as directories. Choose a default Bosque namespace for declarations in TypeSpec's global namespace and test cross-namespace references.
- **Decorator policy:** Proposed default is to ignore documentation and transport metadata, but diagnose unsupported value constraints. Confirm whether v1 needs any additional built-in decorators or custom `@invariant` on scalars.
