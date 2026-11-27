import {
  emitFile, getLocationContext, getTypeName, isNullType, isTemplateDeclarationOrInstance,
  isVoidType, resolvePath,
} from "@typespec/compiler";
import { $lib, contracts } from "./contracts.js";
import { compare, coreNames, memberName, reserve, title, typeName, variableName } from "./names.js";
import { constrain, isInteger, literal, primitives, rangeSyntax } from "./numerics.js";

export { $decorators, $lib } from "./contracts.js";

function scope(name, parent) {
  const result = { name, names: new Set(), children: new Map(), declarations: [] };
  result.path = [...(parent?.path ?? []), name];
  result.root = parent?.root ?? result;
  return result;
}

class Emitter {
  constructor(program) {
    this.program = program;
    this.global = program.getGlobalNamespaceType();
    this.rootNames = new Set([...coreNames, ...this.global.namespaces.keys()]);
    this.roots = new Map();
    this.scopes = new Map();
    this.declarations = new Map();
    this.pending = [];
    this.builtinTypes = new Map();
    this.scalarInfo = new Map();
  }

  fail = (target, reason) => {
    $lib.reportDiagnostic(this.program, { code: "unsupported", target, format: { reason } });
  };

  root(name) {
    if (!this.roots.has(name)) this.roots.set(name, scope(name));
    return this.roots.get(name);
  }

  scopeFor(namespace) {
    if (this.scopes.has(namespace)) return this.scopes.get(namespace);
    let result;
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
        const parent = this.scopeFor(namespace.namespace);
        result = scope(name, parent);
        if (parent.names.has(name)) this.fail(namespace, `Namespace '${name}' conflicts with another Bosque declaration.`);
        parent.names.add(name);
        parent.children.set(name, result);
      }
    }
    this.scopes.set(namespace, result);
    return result;
  }

  add(type, scope, name) {
    const declaration = { type, scope, name };
    scope.declarations.push(declaration);
    this.declarations.set(type, declaration);
    this.pending.push(declaration);
    return declaration;
  }

  index(namespace) {
    const types = ["models", "scalars", "enums", "unions", "operations", "interfaces"]
      .flatMap((key) => [...namespace[key].values()])
      .filter((type) => getLocationContext(this.program, type).type === "project")
      .sort((a, b) => compare(a.name, b.name));
    for (const type of types) {
      if (type.kind === "Interface") {
        this.fail(type, `Interface '${type.name}' is not supported; declare operations at namespace level.`);
        continue;
      }
      const scope = this.scopeFor(namespace);
      const valid = type.kind === "Operation" ? variableName : typeName;
      if (!valid(type.name)) this.fail(type, `${type.kind} name '${type.name}' cannot be represented in Bosque.`);
      if (scope.names.has(type.name)) this.fail(type, `Declaration '${type.name}' conflicts with another Bosque name.`);
      scope.names.add(type.name);
      this.add(type, scope, type.name);
    }
    for (const child of [...namespace.namespaces.values()].sort((a, b) => compare(a.name, b.name))) {
      this.index(child);
    }
  }

  isBuiltin(type) {
    return this.program.checker.isStdType(type) && getLocationContext(this.program, type).type === "compiler";
  }

  scalar(type, target = type) {
    if (this.scalarInfo.has(type)) return this.scalarInfo.get(type);
    let result;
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

  builtin(type, target) {
    const scalar = this.scalar(type, target);
    if (!scalar) return;
    if (!isInteger(scalar.range) && !scalar.clauses.length) return scalar.range.base;
    if (!this.builtinScope) this.builtinScope = this.root(reserve(this.rootNames, "TypeSpecPrimitives"));
    if (!this.builtinTypes.has(type)) {
      const name = title(type.name);
      const declaration = { name, scope: this.builtinScope, scalar };
      this.builtinScope.declarations.push(declaration);
      this.builtinScope.names.add(name);
      this.builtinTypes.set(type, declaration);
    }
    return this.builtinTypes.get(type);
  }

  reference(type, target, scope, hint) {
    if (type.kind === "Scalar" && this.isBuiltin(type)) return this.builtin(type, target);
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

  fields(model, scope, name, parameter) {
    const fields = [];
    for (const field of model.properties.values()) {
      const label = parameter ? "Parameter" : "Field";
      if (!variableName(field.name)) this.fail(field, `${label} name '${field.name}' cannot be represented in Bosque.`);
      if (field.optional) this.fail(field, `Optional ${label.toLowerCase()} '${field.name}' is not supported.`);
      if (field.defaultValue !== undefined) this.fail(field, `Default value for '${field.name}' is not supported.`);
      const ref = this.reference(field.type, field, scope, name + title(field.name || "Field"));
      const base = ref && field.type.kind === "Scalar" ? this.scalar(field.type)?.range : undefined;
      const range = constrain(this.program, field, base, this.fail);
      const bounds = [];
      if (isInteger(range)) {
        const value = `${parameter ? "" : "$"}${field.name}.value`;
        if (range.min > base.min) bounds.push(`${value} >= ${literal(range.min, range)}`);
        if (range.max < base.max) bounds.push(`${value} <= ${literal(range.max, range)}`);
      }
      fields.push({ name: field.name, ref, bounds });
    }
    return fields;
  }

  prepare() {
    this.index(this.global);
    // Reserve all explicit names and union case names before allocating anonymous entities.
    for (const declaration of this.pending) {
      const { type, scope, name } = declaration;
      if (type.kind !== "Union" || isTemplateDeclarationOrInstance(type)) continue;
      declaration.cases = [];
      if (!type.variants.size) this.fail(type, `Empty union '${name}' is not supported.`);
      for (const variant of type.variants.values()) {
        if (typeof variant.name !== "string") {
          this.fail(variant, `Unnamed variant of union '${name}' is not supported.`);
        } else if (!/^[_a-zA-Z][_a-zA-Z0-9]*$/.test(variant.name)) {
          this.fail(variant, `Union variant name '${variant.name}' cannot be represented in Bosque.`);
        } else {
          declaration.cases.push({ variant, name: reserve(scope.names, name + title(variant.name)) });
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
          declaration.scalar = this.scalar(type);
          break;
        }
        case "Model": {
          if (type.baseModel) this.fail(type, `Model inheritance ('extends') is not supported on '${name}'.`);
          if (type.indexer) this.fail(type, `Collection or indexed model '${name}' is not supported.`);
          declaration.fields = this.fields(type, scope, name, false);
          declaration.clauses = contracts(this.program, type, "invariant");
          break;
        }
        case "Enum": {
          declaration.members = [...type.members.values()].map((member) => {
            if (member.value !== undefined) this.fail(member, `Explicit value on enum member '${member.name}' is not supported.`);
            if (!memberName(member.name)) this.fail(member, `Enum member name '${member.name}' cannot be represented in Bosque.`);
            return member.name;
          });
          break;
        }
        case "Union": {
          for (const variant of declaration.cases) {
            variant.ref = this.reference(variant.variant.type, variant.variant, scope, `${variant.name}Value`);
          }
          break;
        }
        case "Operation": {
          if (type.parameters.indexer) this.fail(type, `Indexed parameters on operation '${name}' are not supported.`);
          const hint = title(name);
          declaration.fields = this.fields(type.parameters, scope, hint, true);
          declaration.result = isVoidType(type.returnType)
            ? undefined
            : this.reference(type.returnType, type, scope, `${hint}Result`);
          declaration.pre = contracts(this.program, type, "pre");
          declaration.post = contracts(this.program, type, "post");
          break;
        }
      }
    }
  }

  renderRoot(root) {
    const bindings = new Set(coreNames);
    const visit = (scope) => {
      for (const name of scope.names) bindings.add(name);
      for (const child of scope.children.values()) visit(child);
    };
    visit(root);
    const used = new Set([...this.rootNames, ...bindings]);
    const imports = new Map();
    const qualify = (from, ref) => {
      if (typeof ref === "string") return ref;
      const { scope, name } = ref;
      if (scope === from && name !== root.name && !coreNames.has(name)) return name;
      const target = scope.root.name;
      let qualifier = target;
      if (scope.root !== root || coreNames.has(target)) {
        if (!imports.has(target)) imports.set(target, bindings.has(target) ? reserve(used, `Ref${target}`) : target);
        qualifier = imports.get(target);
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

function renderScope(scope, indent, qualify) {
  const blocks = [...scope.declarations].sort((a, b) => compare(a.name, b.name))
    .map((declaration) => renderDeclaration(declaration, indent, (ref) => qualify(scope, ref)));
  for (const child of [...scope.children.values()].sort((a, b) => compare(a.name, b.name))) {
    blocks.push(`${indent}namespace ${child.name} {\n${renderScope(child, `${indent}    `, qualify)}\n${indent}}`);
  }
  return blocks.join("\n\n");
}

function renderDeclaration(declaration, indent, ref) {
  const { name, type, scalar, fields, cases, members, clauses, result, pre, post } = declaration;
  const inner = `${indent}    `;
  const clause = (keyword, expression) => `${inner}${keyword} ${expression};`;
  const fieldBounds = (fields) => fields.flatMap((field) => field.bounds);
  if (scalar) {
    const header = `${indent}type ${name} = ${scalar.range.base}${rangeSyntax(scalar.range)}`;
    if (!scalar.clauses.length) return `${header};`;
    return [header + " & {", ...scalar.clauses.map((expression) => clause("invariant", expression)), `${indent}}`].join("\n");
  }
  switch (type.kind) {
    case "Enum":
      return `${indent}enum ${name} { ${members.join(", ")} }`;
    case "Union":
      return [`${indent}datatype ${name} of`,
        ...cases.map((variant) => `${inner}${variant.name} { field value: ${ref(variant.ref)}; }`),
        `${indent};`].join("\n");
    case "Model":
      return [`${indent}entity ${name} {`,
        ...fields.map((field) => `${inner}field ${field.name}: ${ref(field.ref)};`),
        ...[...fieldBounds(fields), ...clauses].map((expression) => clause("invariant", expression)),
        `${indent}}`].join("\n");
    case "Operation": {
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

export async function $onEmit({ program, emitterOutputDir }) {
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
