# TSP -> BSQ Emitter and Pre/Post/Invariant annotations

We are implementing a [Bosque language](https://github.com/BosqueLanguage/BosqueCore) to [TypeSpec](https://typespec.io/) emitter with support for Pre/Post/Invariant annotations.

This file will contain our agreed upon plan:

## Emitter

Implement a (simplified) emitter that translates Bosque constructs to TypeSpec constructs while preserving Pre/Post/Invariant annotations.

Supported constructs will be:
- Primitive types (go to best matching Bosque version)
- Scalar types (go to type decls)
- Named and anonymous models without inheritance (go to entities) -- we need to compute their property sets explicitly
- Enums (go to enums)
- Named unions (go to datatypes)

APIs -- go to namespace functions for now

Builtin decorators should get mapped to Bosque type constraints (like ranges) where possible or to invariants otherwise.

## New Decorators

We need new decorators to capture Pre/Post/Invariant annotations in Bosque and translate them to TypeSpec constraints or invariants.

For example:
- `@pre(condition)` should translate to a precondition constraint on the corresponding TypeSpec operation.
- `@post(condition)` should translate to a postcondition constraint on the corresponding TypeSpec operation.
- `@invariant(condition)` should translate to an invariant constraint on the corresponding TypeSpec model or entity.

The conditions are just strings that are Bosque code and we will copy them as-is into the corresponding Bosque sources.