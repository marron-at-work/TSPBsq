import { createTypeSpecLibrary, getSourceLocation, paramMessage } from "@typespec/compiler";
import type { DecoratorContext, DiagnosticTarget, Model, Operation, Program, Scalar, Type } from "@typespec/compiler";
import { compare } from "./names.js";

type ContractKind = "pre" | "post" | "invariant";
interface ContractClause {
  annotation: DiagnosticTarget;
  kind: ContractKind;
  condition: string;
}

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

function contractState(program: Program): Map<Type, ContractClause[]> {
  return program.stateMap($lib.stateKeys.contracts);
}

const record = <T extends Model | Scalar | Operation>(kind: ContractKind) =>
  (context: DecoratorContext, target: T, condition: string): void => {
    const annotation = context.decoratorTarget ?? target;
    if (!condition.trim()) {
      $lib.reportDiagnostic(context.program, { code: "blank-contract", target: annotation, format: { kind } });
      return;
    }
    const state = contractState(context.program);
    const clauses = state.get(target) ?? [];
    state.set(target, clauses);
    if (!clauses.some((clause) => clause.annotation === annotation && clause.kind === kind)) {
      clauses.push({ annotation, kind, condition });
    }
  };

export const $decorators = {
  Bosque: { pre: record<Operation>("pre"), post: record<Operation>("post"), invariant: record<Model | Scalar>("invariant") },
};

export function contracts(program: Program, target: Type, kind: ContractKind): string[] {
  return (contractState(program).get(target) ?? [])
    .filter((clause) => clause.kind === kind)
    .map((clause) => ({ ...clause, location: getSourceLocation(clause.annotation) }))
    .sort((a, b) => compare(a.location.file.path, b.location.file.path) || a.location.pos - b.location.pos)
    .map(({ condition }) => condition);
}
