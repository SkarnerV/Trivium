/**
 * @fileoverview Local ESLint rules for the Google TypeScript Style Guide parts
 * typescript-eslint has no rule for, and for Trivium's process layers.
 *
 *   no-double-assertion      `x as unknown as T`, `<T><unknown>x`
 *   module-boundaries        main / preload / renderer / shared imports
 *   no-default-export        business modules use named exports
 *   require-disable-reason   forbid inline suppression and configuration directives
 */

import {isBuiltin} from 'node:module';
import {dirname, posix, relative, resolve, sep} from 'node:path';
import {ESLintUtils} from '@typescript-eslint/utils';

const createRule = ESLintUtils.RuleCreator(
  name => `docs/standards/typescript.md#${name}`,
);

/**
 * @param {string} filename
 * @param {string} cwd
 * @return {string} The path from the project root, with '/'.
 */
function projectPath(filename, cwd) {
  return relative(cwd, filename).split(sep).join(posix.sep);
}

const noDoubleAssertion = createRule({
  name: 'no-double-assertion',
  meta: {
    type: 'problem',
    docs: {description: 'Disallow `as unknown as T` and `as any as T`.'},
    schema: [],
    messages: {
      double:
        'Double assertion through `{{via}}` defeats the type checker. Narrow with a type guard or fix the types.',
    },
  },
  defaultOptions: [],
  create(context) {
    /**
     * @param {import('@typescript-eslint/utils').TSESTree.TypeNode} type
     * @return {string | undefined}
     */
    const escapeHatch = type =>
      type.type === 'TSUnknownKeyword'
        ? 'unknown'
        : type.type === 'TSAnyKeyword'
          ? 'any'
          : undefined;
    /**
     * @param {import('@typescript-eslint/utils').TSESTree.TSAsExpression | import('@typescript-eslint/utils').TSESTree.TSTypeAssertion} node
     */
    const check = node => {
      const inner = node.expression;
      if (inner.type !== 'TSAsExpression' && inner.type !== 'TSTypeAssertion') {
        return;
      }
      const via = escapeHatch(inner.typeAnnotation);
      if (via) {
        context.report({node, messageId: 'double', data: {via}});
      }
    };
    return {TSAsExpression: check, TSTypeAssertion: check};
  },
});

/** Which layers each layer may import. */
const LAYER_IMPORTS = /** @type {const} */ ({
  shared: ['shared'],
  main: ['main', 'shared'],
  preload: ['preload', 'shared'],
  renderer: ['renderer', 'shared'],
});

/**
 * @param {string} path Project-relative, '/'-separated.
 * @return {keyof typeof LAYER_IMPORTS | undefined}
 */
function layerOf(path) {
  const match = /^src\/(shared|main|preload|renderer)\//.exec(path);
  return match
    ? /** @type {keyof typeof LAYER_IMPORTS} */ (match[1])
    : undefined;
}

const moduleBoundaries = createRule({
  name: 'module-boundaries',
  meta: {
    type: 'problem',
    docs: {description: 'Keep main, preload, renderer and shared apart.'},
    schema: [],
    messages: {
      layer:
        '{{from}} may not import from {{to}} ({{source}}). Cross-process code goes through src/shared and the preload bridge.',
      nodeInBrowser:
        '{{from}} runs without Node; `{{source}}` is only reachable through the preload bridge.',
      sharedPackage:
        'src/shared runs in every process and may not depend on `{{source}}`.',
    },
  },
  defaultOptions: [],
  create(context) {
    const cwd = context.cwd;
    const self = projectPath(context.filename, cwd);
    const from = layerOf(self);
    if (!from) {
      return {};
    }
    /** @param {import('@typescript-eslint/utils').TSESTree.Node & {source?: import('@typescript-eslint/utils').TSESTree.Node | null}} node */
    const check = node => {
      const source = node.source;
      if (
        !source ||
        source.type !== 'Literal' ||
        typeof source.value !== 'string'
      ) {
        return;
      }
      const specifier = source.value;
      if (specifier.startsWith('.')) {
        const target = projectPath(
          resolve(dirname(context.filename), specifier),
          cwd,
        );
        const to = layerOf(target);
        if (
          to &&
          !(/** @type {readonly string[]} */ (LAYER_IMPORTS[from]).includes(to))
        ) {
          context.report({
            node: source,
            messageId: 'layer',
            data: {from: `src/${from}`, to: `src/${to}`, source: specifier},
          });
        }
        return;
      }
      const builtin = isBuiltin(specifier) || specifier === 'electron';
      if ((from === 'renderer' || from === 'shared') && builtin) {
        context.report({
          node: source,
          messageId: 'nodeInBrowser',
          data: {from: `src/${from}`, source: specifier},
        });
        return;
      }
      if (from === 'shared' && /^(react|react-dom)(\/|$)/.test(specifier)) {
        context.report({
          node: source,
          messageId: 'sharedPackage',
          data: {source: specifier},
        });
      }
    };
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
});

const noDefaultExport = createRule({
  name: 'no-default-export',
  meta: {
    type: 'suggestion',
    docs: {description: 'Use named exports (Google TS Style Guide).'},
    schema: [],
    messages: {
      named:
        'Use a named export. Default exports make renames silent and imports inconsistent.',
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      ExportDefaultDeclaration(node) {
        context.report({node, messageId: 'named'});
      },
      ExportSpecifier(node) {
        const exported = node.exported;
        if (
          (exported.type === 'Identifier' && exported.name === 'default') ||
          (exported.type === 'Literal' && exported.value === 'default')
        ) {
          context.report({node, messageId: 'named'});
        }
      },
    };
  },
});

const requireDisableReason = createRule({
  name: 'require-disable-reason',
  meta: {
    type: 'problem',
    docs: {description: 'Forbid inline suppressions.'},
    schema: [],
    messages: {
      inline: 'Remove the suppression directive and fix the reported issue.',
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (
            /^\s*\**\s*(?:eslint(?:-disable|-enable|-env)?|prettier-ignore|globals?|exported|@ts-(?:ignore|nocheck|expect-error))\b/m.test(
              comment.value,
            )
          ) {
            context.report({loc: comment.loc, messageId: 'inline'});
          }
        }
      },
    };
  },
});

export const triviumTs = {
  meta: {name: 'trivium-ts', version: '1.0.0'},
  rules: {
    'no-double-assertion': noDoubleAssertion,
    'module-boundaries': moduleBoundaries,
    'no-default-export': noDefaultExport,
    'require-disable-reason': requireDisableReason,
  },
};
