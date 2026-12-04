/**
 * @fileoverview Local ESLint rules for renderer UI code.
 *
 *   no-inline-style      `style=` only as `style={styleVars({...})}`
 *   no-style-mutation    no `el.style.x = …`, `setProperty`, `cssText`
 *   no-color-literal     colours come from tokens, never string literals
 *   portal-root          createPortal(…, portalRoot()) only
 *   no-class-merge-libs  no tailwind-merge / clsx / classnames
 */

import {ESLintUtils} from '@typescript-eslint/utils';

const createRule = ESLintUtils.RuleCreator(
  name => `docs/standards/ui.md#${name}`,
);

/** @typedef {import('@typescript-eslint/utils').TSESTree.Node} Node */

/**
 * @param {Node} node
 * @param {string} name
 * @return {boolean}
 */
function isCallTo(node, name) {
  if (node.type !== 'CallExpression') {
    return false;
  }
  const callee = node.callee;
  return (
    (callee.type === 'Identifier' && callee.name === name) ||
    (callee.type === 'MemberExpression' &&
      callee.property.type === 'Identifier' &&
      callee.property.name === name)
  );
}

const noInlineStyle = createRule({
  name: 'no-inline-style',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Style with Tailwind utilities; runtime values go through styleVars().',
    },
    schema: [],
    messages: {
      inline:
        'Inline `style` is banned. Use Tailwind utilities; for a runtime value set a registered variable with `style={styleVars({...})}` (src/renderer/ui/style-vars.ts).',
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== 'JSXIdentifier' || node.name.name !== 'style') {
          return;
        }
        const value = node.value;
        if (
          value?.type === 'JSXExpressionContainer' &&
          value.expression.type !== 'JSXEmptyExpression' &&
          isCallTo(value.expression, 'styleVars')
        ) {
          return;
        }
        context.report({node, messageId: 'inline'});
      },
    };
  },
});

const noStyleMutation = createRule({
  name: 'no-style-mutation',
  meta: {
    type: 'problem',
    docs: {description: 'Do not write element styles imperatively.'},
    schema: [],
    messages: {
      mutation:
        'Writing `.style` directly is banned. Toggle classes, or use applyStyleVars() from src/renderer/ui/style-vars.ts for a registered variable.',
    },
  },
  defaultOptions: [],
  create(context) {
    /** @param {Node} node */
    const isStyle = node =>
      node.type === 'MemberExpression' &&
      !node.computed &&
      node.property.type === 'Identifier' &&
      node.property.name === 'style';
    return {
      AssignmentExpression(node) {
        const left = node.left;
        if (
          isStyle(left) ||
          (left.type === 'MemberExpression' && isStyle(left.object))
        ) {
          context.report({node, messageId: 'mutation'});
        }
      },
      CallExpression(node) {
        const callee = node.callee;
        if (
          callee.type !== 'MemberExpression' ||
          callee.property.type !== 'Identifier'
        ) {
          return;
        }
        const method = callee.property.name;
        if (
          isStyle(callee.object) &&
          ['setProperty', 'removeProperty'].includes(method)
        ) {
          context.report({node, messageId: 'mutation'});
        }
        const first = node.arguments[0];
        if (
          method === 'setAttribute' &&
          first?.type === 'Literal' &&
          first.value === 'style'
        ) {
          context.report({node, messageId: 'mutation'});
        }
      },
    };
  },
});

const COLOR =
  /(?:^|[^\w&/-])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;

const noColorLiteral = createRule({
  name: 'no-color-literal',
  meta: {
    type: 'problem',
    docs: {description: 'Colours come from design tokens only.'},
    schema: [],
    messages: {
      color:
        'Colour literal `{{text}}`. Use a semantic token (a bg-*/text-*/border-* utility or var(--role)) from design/tokens.',
    },
  },
  defaultOptions: [],
  create(context) {
    /**
     * @param {Node} node
     * @param {string} text
     */
    const check = (node, text) => {
      const match = COLOR.exec(text);
      if (match) {
        context.report({
          node,
          messageId: 'color',
          data: {text: match[0].replace(/^[^#a-z]+/i, '')},
        });
      }
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') {
          check(node, node.value);
        }
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? node.value.raw);
      },
      JSXText(node) {
        check(node, node.value);
      },
    };
  },
});

const portalRoot = createRule({
  name: 'portal-root',
  meta: {
    type: 'problem',
    docs: {description: 'Portals mount into the shared portal root.'},
    schema: [],
    messages: {
      root: 'createPortal must target `portalRoot()` from src/renderer/ui/portal.ts, so overlays stack, theme and clean up in one place.',
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      CallExpression(node) {
        if (!isCallTo(node, 'createPortal')) {
          return;
        }
        const target = node.arguments[1];
        if (!target || !isCallTo(target, 'portalRoot')) {
          context.report({node, messageId: 'root'});
        }
      },
    };
  },
});

const BANNED = /^(tailwind-merge|clsx|classnames)(\/|$)/;

const noClassMergeLibs = createRule({
  name: 'no-class-merge-libs',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Class lists are composed with cva variants, not merged at runtime.',
    },
    schema: [],
    messages: {
      banned:
        '`{{source}}` is banned. Model variants with class-variance-authority (cva); conflicting classes are a lint error, not something to merge away.',
    },
  },
  defaultOptions: [],
  create(context) {
    /** @param {Node & {source?: Node | null}} node */
    const check = node => {
      const source = node.source;
      if (
        source?.type === 'Literal' &&
        typeof source.value === 'string' &&
        BANNED.test(source.value)
      ) {
        context.report({
          node: source,
          messageId: 'banned',
          data: {source: source.value},
        });
      }
    };
    return {
      ImportDeclaration: check,
      ImportExpression: check,
      ExportAllDeclaration: check,
      ExportNamedDeclaration: check,
    };
  },
});

export const triviumUi = {
  meta: {name: 'trivium-ui', version: '1.0.0'},
  rules: {
    'no-inline-style': noInlineStyle,
    'no-style-mutation': noStyleMutation,
    'no-color-literal': noColorLiteral,
    'portal-root': portalRoot,
    'no-class-merge-libs': noClassMergeLibs,
  },
};
