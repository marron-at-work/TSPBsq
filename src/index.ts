import {
  emitFile, getLocationContext, getTypeName, isNullType, isTemplateDeclarationOrInstance,
  isVoidType, resolvePath,
} from "@typespec/compiler";
import type {
  DiagnosticTarget, EmitContext, Enum, Model, Namespace, Operation, Program, Scalar, Type, Union, UnionVariant,
} from "@typespec/compiler";
import { $lib, contracts } from "./contracts.js";
import { compare, coreNames, memberName, reserve, title, typeName, variableName } from "./names.js";
import { constrain, isInteger, literal, primitives, rangeSyntax } from "./numerics.js";
import type { PrimitiveRange, ReportUnsupported } from "./numerics.js";

export { $decorators, $lib } from "./contracts.js";

interface ScalarInfo {
  range: PrimitiveRange;
  clauses: string[];
}

interface NamedReference {
  scope: Scope;
  name: string;
}

type Reference = string | NamedReference | { element: Reference };

interface Field {
  name: string;
  ref: Reference;
  bounds: string[];
}

interface ReservedCase {
  variant: UnionVariant;
  name: string;
}

type DeclarationBody =
  | { kind: "Scalar"; scalar: ScalarInfo }
  | { kind: "Model"; fields: Field[]; clauses: string[] }
  | { kind: "Enum"; members: string[] }
  | { kind: "Union"; cases: { name: string; ref: Reference }[] }
  | { kind: "Operation"; fields: Field[]; result?: Reference; pre: string[]; post: string[] };

type EmittableType = Scalar | Model | Enum | Union | Operation;

interface Declaration extends NamedReference {
  type: EmittableType;
  body?: DeclarationBody;
}

class Scope {
  readonly names = new Set<string>();
  readonly children = new Map<string, Scope>();
  readonly declarations: Declaration[] = [];
  readonly path: string[];
  readonly root: Scope;

  constructor(readonly name: string, parent?: Scope) {
    this.path = [...(parent?.path ?? []), name];
    this.root = parent?.root ?? this;
  }
}

class Emitter {
  readonly global: Namespace;
  readonly rootNames: Set<string>;
  readonly roots = new Map<string, Scope>();
  readonly scopes = new Map<Namespace, Scope>();
  readonly declarations = new Map<Type, Declaration>();
  readonly pending: Declaration[] = [];
  readonly builtinTypes = new Map<Scalar, Declaration>();
  readonly scalarInfo = new Map<Scalar, ScalarInfo | undefined>();
  readonly unionCases = new Map<Union, ReservedCase[]>();
  builtinScope?: Scope;

  constructor(readonly program: Program) {
    this.global = program.getGlobalNamespaceType();
    this.rootNames = new Set([...coreNames, ...this.global.namespaces.keys()]);
  }

  fail: ReportUnsupported = (target, reason) => {
    $lib.reportDiagnostic(this.program, { code: "unsupported", target, format: { reason } });
  };

  root(name: string): Scope {
    let result = this.roots.get(name);
    if (!result) {
      result = new Scope(name);
      this.roots.set(name, result);
    }
    return result;
  }

  scopeFor(namespace: Namespace): Scope {
    const existing = this.scopes.get(namespace);
    if (existing) return existing;
    let result: Scope;
    if (namespace === this.global) {
      result = this.root(reserve(this.rootNames, "TypeSpecGlobal"));
    } else {
      const { name } = namespace;
      if (!typeName(name) || (name === "Core" && namespace.namespace === this.global)) {
        this.fail(namespace, `Namespace name '${name}' cannot be represented in Bosque.`);
      }
      if (namespace.namespace === this.global) {
        result = this.root(name);
      } else {
        const parent = this.scopeFor(namespace.namespace ?? this.global);
        result = new Scope(name, parent);
        if (parent.names.has(name)) this.fail(namespace, `Namespace '${name}' conflicts with another Bosque declaration.`);
        parent.names.add(name);
        parent.children.set(name, result);
      }
    }
    this.scopes.set(namespace, result);
    return result;
  }

  add(type: EmittableType, scope: Scope, name: string): Declaration {
    const declaration: Declaration = { type, scope, name };
    scope.declarations.push(declaration);
    this.declarations.set(type, declaration);
    this.pending.push(declaration);
    return declaration;
  }

  index(namespace: Namespace): void {
    const types = [
      ...namespace.models.values(), ...namespace.scalars.values(), ...namespace.enums.values(),
      ...namespace.unions.values(), ...namespace.operations.values(), ...namespace.interfaces.values(),
    ]
      .filter((type) => getLocationContext(this.program, type).type === "project")
      .sort((a, b) => compare(a.name ?? "", b.name ?? ""));
    for (const type of types) {
      if (type.kind === "Interface") {
        this.fail(type, `Interface '${type.name}' is not supported; declare operations at namespace level.`);
        continue;
      }
      const scope = this.scopeFor(namespace);
      const name = type.name ?? "";
      const valid = type.kind === "Operation" ? variableName : typeName;
      if (!valid(name)) this.fail(type, `${type.kind} name '${name}' cannot be represented in Bosque.`);
      if (scope.names.has(name)) this.fail(type, `Declaration '${name}' conflicts with another Bosque name.`);
      scope.names.add(name);
      this.add(type, scope, name);
    }
    for (const child of [...namespace.namespaces.values()].sort((a, b) => compare(a.name, b.name))) {
      this.index(child);
    }
  }

  isBuiltin(type: Type): boolean {
    return this.program.checker.isStdType(type) && getLocationContext(this.program, type).type === "compiler";
  }

  scalar(type: Scalar, target: DiagnosticTarget = type): ScalarInfo | undefined {
    if (this.scalarInfo.has(type)) return this.scalarInfo.get(type);
    let result: ScalarInfo | undefined;
    if (this.isBuiltin(type)) {
      const range = primitives.get(type.name);
      if (!range) {
        this.fail(target, `Built-in scalar '${type.name}' is not supported.`);
        return;
      }
      result = { range: constrain(this.program, type, range, this.fail), clauses: contracts(this.program, type, "invariant") };
    } else if (isTemplateDeclarationOrInstance(type) || !type.baseScalar || type.constructors.size) {
      this.fail(type, `Scalar '${type.name}' must derive from a supported scalar without generics or constructors.`);
    } else {
      const base = this.scalar(type.baseScalar, target);
      if (base) {
        result = {
          range: constrain(this.program, type, base.range, this.fail),
          clauses: [...base.clauses, ...contracts(this.program, type, "invariant")],
        };
      }
    }
    this.scalarInfo.set(type, result);
    return result;
  }

  builtin(type: Scalar, target: DiagnosticTarget): Reference | undefined {
    const scalar = this.scalar(type, target);
    if (!scalar) return;
    if (!isInteger(scalar.range) && !scalar.clauses.length) return scalar.range.base;
    if (!this.builtinScope) this.builtinScope = this.root(reserve(this.rootNames, "TypeSpecPrimitives"));
    if (!this.builtinTypes.has(type)) {
      const name = title(type.name);
      const declaration: Declaration = { name, scope: this.builtinScope, type, body: { kind: "Scalar", scalar } };
      this.builtinScope.declarations.push(declaration);
      this.builtinScope.names.add(name);
      this.builtinTypes.set(type, declaration);
    }
    return this.builtinTypes.get(type);
  }

  reference(type: Type, target: DiagnosticTarget, scope: Scope, hint: string): Reference | undefined {
    if (type.kind === "Scalar" && this.isBuiltin(type)) return this.builtin(type, target);
    if (type.kind === "Model" && type.name === "Array" && this.isBuiltin(type) && type.indexer) {
      constrain(this.program, type, undefined, this.fail);
      if (contracts(this.program, type, "invariant").length) {
        this.fail(target, "Custom invariants on Array itself are not supported; constrain the containing model instead.");
      }
      const element = this.reference(type.indexer.value, target, scope, `${hint}Item`);
      return element === undefined ? undefined : { element };
    }
    if (type.kind === "Model" && type.indexer) {
      this.fail(target, `Collection or indexed model '${type.name || hint}' is not supported.`);
    } else if (isTemplateDeclarationOrInstance(type)) {
      this.fail(target, `Generic type '${getTypeName(type)}' is not supported.`);
    } else if (this.declarations.has(type)) {
      return this.declarations.get(type);
    } else if (type.kind === "Model" && type.name === "" && getLocationContext(this.program, type).type === "project") {
      return this.add(type, scope, reserve(scope.names, hint));
    } else if (type.kind === "Union" || isNullType(type)) {
      this.fail(target, `Anonymous, nullable, or external union '${getTypeName(type)}' is not supported; use a local named union with named non-null variants.`);
    } else {
      this.fail(target, `Type '${getTypeName(type)}' is not supported; use a supported scalar or an application declaration.`);
    }
  }

  fields(model: Model, scope: Scope, name: string, parameter: boolean): Field[] {
    const fields: Field[] = [];
    for (const field of model.properties.values()) {
      const label = parameter ? "Parameter" : "Field";
      if (!variableName(field.name)) this.fail(field, `${label} name '${field.name}' cannot be represented in Bosque.`);
      if (field.optional) this.fail(field, `Optional ${label.toLowerCase()} '${field.name}' is not supported.`);
      if (field.defaultValue !== undefined) this.fail(field, `Default value for '${field.name}' is not supported.`);
      const ref = this.reference(field.type, field, scope, name + title(field.name || "Field"));
      const base = ref && field.type.kind === "Scalar" ? this.scalar(field.type)?.range : undefined;
      const range = constrain(this.program, field, base, this.fail);
      const bounds: string[] = [];
      if (isInteger(range) && isInteger(base)) {
        const value = `${parameter ? "" : "$"}${field.name}.value`;
        if (range.min > base.min) bounds.push(`${value} >= ${literal(range.min, range)}`);
        if (range.max < base.max) bounds.push(`${value} <= ${literal(range.max, range)}`);
      }
      if (ref !== undefined) fields.push({ name: field.name, ref, bounds });
    }
    return fields;
  }

  prepare(): void {
    this.index(this.global);
    // Reserve all explicit names and union case names before allocating anonymous entities.
    for (const declaration of this.pending) {
      const { type, scope, name } = declaration;
      if (type.kind !== "Union" || isTemplateDeclarationOrInstance(type)) continue;
      const cases: ReservedCase[] = [];
      this.unionCases.set(type, cases);
      if (!type.variants.size) this.fail(type, `Empty union '${name}' is not supported.`);
      for (const variant of type.variants.values()) {
        if (typeof variant.name !== "string") {
          this.fail(variant, `Unnamed variant of union '${name}' is not supported.`);
        } else if (!/^[_a-zA-Z][_a-zA-Z0-9]*$/.test(variant.name)) {
          this.fail(variant, `Union variant name '${variant.name}' cannot be represented in Bosque.`);
        } else {
          cases.push({ variant, name: reserve(scope.names, name + title(variant.name)) });
        }
      }
    }

    for (const declaration of this.pending) {
      const { type, scope, name } = declaration;
      if (isTemplateDeclarationOrInstance(type)) {
        this.fail(type, `Generic ${type.kind.toLowerCase()} '${name}' is not supported.`);
        continue;
      }
      switch (type.kind) {
        case "Scalar": {
          const scalar = this.scalar(type);
          if (scalar) declaration.body = { kind: "Scalar", scalar };
          break;
        }
        case "Model": {
          if (type.baseModel) this.fail(type, `Model inheritance ('extends') is not supported on '${name}'.`);
          if (type.indexer) this.fail(type, `Collection or indexed model '${name}' is not supported.`);
          declaration.body = {
            kind: "Model",
            fields: this.fields(type, scope, name, false),
            clauses: contracts(this.program, type, "invariant"),
          };
          break;
        }
        case "Enum": {
          const members = [...type.members.values()].map((member) => {
            if (member.value !== undefined) this.fail(member, `Explicit value on enum member '${member.name}' is not supported.`);
            if (!memberName(member.name)) this.fail(member, `Enum member name '${member.name}' cannot be represented in Bosque.`);
            return member.name;
          });
          declaration.body = { kind: "Enum", members };
          break;
        }
        case "Union": {
          const cases: { name: string; ref: Reference }[] = [];
          for (const variant of this.unionCases.get(type) ?? []) {
            const ref = this.reference(variant.variant.type, variant.variant, scope, `${variant.name}Value`);
            if (ref !== undefined) cases.push({ name: variant.name, ref });
          }
          declaration.body = { kind: "Union", cases };
          break;
        }
        case "Operation": {
          if (type.parameters.indexer) this.fail(type, `Indexed parameters on operation '${name}' are not supported.`);
          const hint = title(name);
          const fields = this.fields(type.parameters, scope, hint, true);
          const result = isVoidType(type.returnType)
            ? undefined
            : this.reference(type.returnType, type, scope, `${hint}Result`);
          declaration.body = {
            kind: "Operation", fields, result,
            pre: contracts(this.program, type, "pre"),
            post: contracts(this.program, type, "post"),
          };
          break;
        }
      }
    }
  }

  renderRoot(root: Scope): string {
    const bindings = new Set(coreNames);
    const visit = (scope: Scope): void => {
      for (const name of scope.names) bindings.add(name);
      for (const child of scope.children.values()) visit(child);
    };
    visit(root);
    const used = new Set([...this.rootNames, ...bindings]);
    const imports = new Map<string, string>();
    const qualify = (from: Scope, ref: Reference): string => {
      if (typeof ref === "string") return ref;
      if ("element" in ref) return `List<${qualify(from, ref.element)}>`;
      const { scope, name } = ref;
      if (scope === from && name !== root.name && !coreNames.has(name)) return name;
      const target = scope.root.name;
      let qualifier = target;
      if (scope.root !== root || coreNames.has(target)) {
        qualifier = imports.get(target) ?? (bindings.has(target) ? reserve(used, `Ref${target}`) : target);
        imports.set(target, qualifier);
      }
      return [qualifier, ...scope.path.slice(1), name].join("::");
    };
    const body = renderScope(root, "", qualify);
    const using = [...imports].sort(([a], [b]) => compare(a, b)).map(([target, name]) =>
      `    using ${target}${name === target ? "" : ` as ${name}`};`);
    const header = using.length ? `declare namespace ${root.name} {\n${using.join("\n")}\n}` : `declare namespace ${root.name};`;
    return `${header}\n\n${body}\n`;
  }
}

function renderScope(scope: Scope, indent: string, qualify: (from: Scope, ref: Reference) => string): string {
  const blocks = [...scope.declarations].sort((a, b) => compare(a.name, b.name))
    .map((declaration) => renderDeclaration(declaration, indent, (ref) => qualify(scope, ref)));
  for (const child of [...scope.children.values()].sort((a, b) => compare(a.name, b.name))) {
    blocks.push(`${indent}namespace ${child.name} {\n${renderScope(child, `${indent}    `, qualify)}\n${indent}}`);
  }
  return blocks.join("\n\n");
}

function renderDeclaration(declaration: Declaration, indent: string, ref: (reference: Reference) => string): string {
  const { name, body } = declaration;
  if (!body) throw new Error(`Declaration '${name}' was not prepared.`);
  const inner = `${indent}    `;
  const clause = (keyword: string, expression: string): string => `${inner}${keyword} ${expression};`;
  const fieldBounds = (fields: Field[]): string[] => fields.flatMap((field) => field.bounds);
  if (body.kind === "Scalar") {
    const { scalar } = body;
    const header = `${indent}type ${name} = ${scalar.range.base}${rangeSyntax(scalar.range)}`;
    if (!scalar.clauses.length) return `${header};`;
    return [header + " & {", ...scalar.clauses.map((expression) => clause("invariant", expression)), `${indent}}`].join("\n");
  }
  switch (body.kind) {
    case "Enum":
      return `${indent}enum ${name} { ${body.members.join(", ")} }`;
    case "Union":
      return [`${indent}datatype ${name} of`,
        ...body.cases.map((variant) => `${inner}${variant.name} { field value: ${ref(variant.ref)}; }`),
        `${indent};`].join("\n");
    case "Model": {
      const { fields, clauses } = body;
      return [`${indent}entity ${name} {`,
        ...fields.map((field) => `${inner}field ${field.name}: ${ref(field.ref)};`),
        ...[...fieldBounds(fields), ...clauses].map((expression) => clause("invariant", expression)),
        `${indent}}`].join("\n");
    }
    case "Operation": {
      const { fields, result, pre, post } = body;
      const params = fields.map((field) => `${field.name}: ${ref(field.ref)}`).join(", ");
      const header = `${indent}public function ${name}(${params})${result ? `: ${ref(result)}` : ""}`;
      const conditions = [
        ...[...fieldBounds(fields), ...pre].map((expression) => clause("requires", expression)),
        ...post.map((expression) => clause("ensures", expression)),
      ];
      return [header + (conditions.length ? "" : " {"), ...conditions,
        ...(conditions.length ? [`${indent}{`] : []), `${inner}abort;`, `${indent}}`].join("\n");
    }
  }
}

export async function $onEmit({ program, emitterOutputDir }: EmitContext): Promise<void> {
  if (program.hasError()) return;
  const emitter = new Emitter(program);
  emitter.prepare();
  if (program.hasError()) return;

  const files = [...emitter.roots].sort(([a], [b]) => compare(a, b)).map(([name, root]) => ({
    path: resolvePath(emitterOutputDir, `${name}.bsq`),
    content: emitter.renderRoot(root),
  }));
  for (const file of files) await emitFile(program, file);
}
