import { createTypeSpecLibrary, getSourceLocation, paramMessage } from "@typespec/compiler";
import { compare } from "./names.js";

export const $lib = createTypeSpecLibrary({
  name: "typespec-bosque",
  diagnostics: {
    unsupported: {
      severity: "error",
      messages: { default: paramMessage`${"reason"}` },
    },
    "blank-contract": {
      severity: "error",
      messages: { default: paramMessage`@${"kind"} requires a non-blank Bosque expression.` },
    },
  },
  state: { contracts: { description: "Bosque contract clauses by checked TypeSpec type" } },
});

const record = (kind) => (context, target, condition) => {
  const annotation = context.decoratorTarget ?? target;
  if (!condition.trim()) {
    $lib.reportDiagnostic(context.program, { code: "blank-contract", target: annotation, format: { kind } });
    return;
  }
  const state = context.program.stateMap($lib.stateKeys.contracts);
  if (!state.has(target)) state.set(target, []);
  const clauses = state.get(target);
  if (!clauses.some((clause) => clause.annotation === annotation && clause.kind === kind)) {
    clauses.push({ annotation, kind, condition });
  }
};

export const $decorators = {
  Bosque: { pre: record("pre"), post: record("post"), invariant: record("invariant") },
};

export function contracts(program, target, kind) {
  return (program.stateMap($lib.stateKeys.contracts).get(target) ?? [])
    .filter((clause) => clause.kind === kind)
    .map((clause) => ({ ...clause, location: getSourceLocation(clause.annotation) }))
    .sort((a, b) => compare(a.location.file.path, b.location.file.path) || a.location.pos - b.location.pos)
    .map(({ condition }) => condition);
}
