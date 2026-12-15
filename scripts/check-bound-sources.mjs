#!/usr/bin/env node
/**
 * A bound computed from other inputs says which: `bound_by` on every refusal whose bound is not a fixed number.
 *
 * A refusal like `{ parameter: 'stepover', max: 10, got: 12 }` is correct but leaves the reader asking where 10
 * came from — here, twice the tool radius they typed in another box. `inputRangeError()` carries the names of the
 * inputs a bound is computed from in `bound_by`, so a consumer can say so in its own words. This check reads every
 * `inputRangeError(…)` call in src/ and classifies each bound (`min`, `max`, `exclusive_min`, `exclusive_max`):
 *
 * - **fixed** — a numeric literal, `Number.*`, a module-level `const` or an UPPER_CASE import (or a member or element of one),
 *   optionally negated or combined only with other fixed values;
 * - **derived** — anything else (an argument, an expression over arguments, a local computed from them).
 *
 * A call with a derived bound and no `bound_by` fails, and so does a `bound_by` beside fixed bounds only (it would
 * name an input the bound does not depend on). A bound held in a local that is in fact fixed (read from a table by a
 * constant key) is exempted by a `// bound-by: <reason>` comment just above the throw or inside the call. A detail that is not an object
 * literal (or a conditional between two) cannot be read and fails unless exempted the same way.
 *
 * Each name in `bound_by` must be a property of the input of a function the file exports (for a path, its last
 * segment; read through the type checker, so unions and listed entries count) — a local variable's name copied in
 * by mistake fails.
 *
 * Run: `pnpm check:bound-sources`. Exit 1 on any violation.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BOUND_KEYS = new Set(['min', 'max', 'exclusive_min', 'exclusive_max']);
const CONSTANT = /^[A-Z][A-Z0-9_]*$/;

/** Names bound at module level by `const`, or imported in UPPER_CASE — values no call can change. */
function moduleConstants(source) {
  const names = new Set();
  for (const stmt of source.statements) {
    if (ts.isVariableStatement(stmt) && (stmt.declarationList.flags & ts.NodeFlags.Const)) {
      for (const d of stmt.declarationList.declarations) if (ts.isIdentifier(d.name)) names.add(d.name.text);
    }
    if (ts.isImportDeclaration(stmt) && stmt.importClause?.namedBindings && ts.isNamedImports(stmt.importClause.namedBindings)) {
      for (const el of stmt.importClause.namedBindings.elements) if (CONSTANT.test(el.name.text)) names.add(el.name.text);
    }
  }
  return names;
}
let constants = new Set();

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      if (entry !== '__tests__') walk(p, out);
    } else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) out.push(p);
  }
  return out;
}

/** True when the expression's value cannot depend on the function's input. */
function isFixed(node) {
  if (ts.isParenthesizedExpression(node)) return isFixed(node.expression);
  if (ts.isNumericLiteral(node)) return true;
  if (ts.isPrefixUnaryExpression(node)) return isFixed(node.operand);
  if (ts.isIdentifier(node)) return constants.has(node.text);
  if (ts.isPropertyAccessExpression(node)) {
    if (ts.isIdentifier(node.expression) && node.expression.text === 'Number') return true;
    return isFixed(node.expression);
  }
  if (ts.isElementAccessExpression(node)) return isFixed(node.expression) && isFixed(node.argumentExpression);
  if (ts.isBinaryExpression(node)) return isFixed(node.left) && isFixed(node.right);
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    const math = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'Math';
    return math && node.arguments.every(isFixed);
  }
  return false;
}

/** The object literals a detail argument can evaluate to, or null when it cannot be read. */
function detailObjects(node) {
  if (ts.isParenthesizedExpression(node)) return detailObjects(node.expression);
  if (ts.isObjectLiteralExpression(node)) return [node];
  if (ts.isConditionalExpression(node)) {
    const a = detailObjects(node.whenTrue);
    const b = detailObjects(node.whenFalse);
    return a && b ? [...a, ...b] : null;
  }
  return null;
}

/**
 * The names a caller can pass to the functions this file exports: each parameter's name and every property of its type, through unions and into nested objects and list elements (`tasks[i].mostLikely`).
 */
const files = walk(join(ROOT, 'src'));
const program = ts.createProgram(files, {
  strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true,
});
const checker = program.getTypeChecker();
function collectProperties(type, names, depth) {
  if (depth > 4) return;
  if (type.isUnion() || type.isIntersection()) { for (const t of type.types) collectProperties(t, names, depth); return; }
  const element = checker.isArrayType(type) ? checker.getTypeArguments(type)[0] : undefined;
  if (element) { collectProperties(element, names, depth + 1); return; }
  if (!(type.flags & ts.TypeFlags.Object)) return;
  for (const prop of checker.getPropertiesOfType(type)) {
    names.add(prop.getName());
    const decl = prop.valueDeclaration ?? prop.declarations?.[0];
    if (decl) collectProperties(checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(prop, decl)), names, depth + 1);
  }
}
function exportedInputNames(source) {
  const names = new Set();
  for (const stmt of source.statements) {
    const exported = ts.canHaveModifiers(stmt) && ts.getModifiers(stmt)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (exported && ts.isFunctionDeclaration(stmt)) {
      // A function taking its inputs positionally (`capabilityIndices(usl, lsl, …)`) names them as parameters.
      for (const param of stmt.parameters) {
        if (ts.isIdentifier(param.name)) names.add(param.name.text);
        collectProperties(checker.getNonNullableType(checker.getTypeAtLocation(param)), names, 0);
      }
    }
  }
  return names;
}

/** The names a bound_by initializer lists: the elements of its array literals (a conditional may pick between two). */
function boundByNames(node, source) {
  const out = [];
  const visit = (n) => {
    if (ts.isArrayLiteralExpression(n)) {
      for (const el of n.elements) {
        if (ts.isStringLiteral(el) || ts.isNoSubstitutionTemplateLiteral(el)) out.push(el.text);
        else if (ts.isTemplateExpression(el)) out.push(el.getText(source).slice(1, -1).replace(/\$\{[^}]*\}/g, '0'));
        else out.push(`<${el.getText(source)}>`);
      }
    } else ts.forEachChild(n, visit);
  };
  visit(node);
  return out;
}

const violations = [];
let calls = 0;
let withBoundBy = 0;
const functionsWithBoundBy = new Set();

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const source = program.getSourceFile(file);
  const known = exportedInputNames(source);
  constants = moduleConstants(source);
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'inputRangeError') {
      calls++;
      const where = `${relative(ROOT, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
      let stmt = node;
      while (stmt.parent && !ts.isBlock(stmt.parent) && !ts.isSourceFile(stmt.parent)) stmt = stmt.parent;
      const exempt = /\/\/\s*bound-by:\s*\S/.test(text.slice(stmt.getFullStart(), node.getEnd()));
      const detail = node.arguments[1];
      const objects = detail ? detailObjects(detail) : null;
      if (!objects) {
        if (!exempt) violations.push(`${where} — the detail is not an object literal; write it inline or add // bound-by: <reason>`);
      } else {
        for (const obj of objects) {
          let derived = [];
          let hasBoundBy = false;
          for (const prop of obj.properties) {
            const name = prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) ? prop.name.text : null;
            if (name === 'bound_by') {
              hasBoundBy = true;
              const init = ts.isPropertyAssignment(prop) ? prop.initializer : null;
              for (const path of init ? boundByNames(init, source) : []) {
                // A path names a listed or nested input (`tasks[1].mostLikely`): its last segment is the property.
                const last = path.replace(/\[[^\]]*\]/g, '').split('.').pop();
                if (!known.has(last)) violations.push(`${where} — bound_by names '${path}', which is not an input of the functions this file exports`);
              }
              functionsWithBoundBy.add(relative(ROOT, file));
            }
            if (name && BOUND_KEYS.has(name)) {
              const init = ts.isPropertyAssignment(prop) ? prop.initializer : ts.isShorthandPropertyAssignment(prop) ? prop.name : null;
              if (init && !isFixed(init)) derived.push(`${name}: ${init.getText(source).replace(/\s+/g, ' ')}`);
            }
          }
          if (hasBoundBy) withBoundBy++;
          if (exempt) continue;
          if (derived.length && !hasBoundBy) violations.push(`${where} — ${derived.join(', ')} is computed but bound_by is missing`);
          if (!derived.length && hasBoundBy) violations.push(`${where} — bound_by beside fixed bounds only`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

if (violations.length) {
  console.error(`check:bound-sources — ${violations.length} refusal(s) whose bound source is not stated:`);
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}
console.log(`check:bound-sources — ${calls} inputRangeError calls; ${withBoundBy} in ${functionsWithBoundBy.size} files name the inputs their bound comes from, each an input of the function.`);
