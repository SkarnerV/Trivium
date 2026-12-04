# Renderer UI

Author new components with Tailwind CSS v4 utilities. The stylesheet orders theme, base, legacy, components and utilities. The build checks the resulting selectors for collisions with legacy classes. Platform CSS has five narrowly scoped files for window dragging, scrollbars, xterm, motion and rendered content. Stylelint enforces each file’s selector and property restrictions.

Use semantic color, typography, radius and stacking tokens. Edit the W3C DTCG sources in `design/tokens/`, then run `npm run tokens` and stage both generated outputs. Opaque sRGB primitive colors supply three components in the range 0–1. Theme roles use typed aliases. The contrast matrix checks WCAG 2.2 AA thresholds of 4.5:1 for ordinary text and 3:1 for large text and applicable UI boundaries. Measured Day 1 exceptions may only shrink. Remove a resolved exception when updating its token.

Use semantic HTML, keyboard-accessible controls, translated JSX text and translated accessible names. Add every new translation to both locale tables. Use `motion-safe:` for animation and transitions. Prettier sorts class lists, including `cva` and `cx`. Arbitrary values and variants, important modifiers, numeric z-index utilities, dark variants, conflicting classes and runtime class-merge libraries fail lint.

Use `styleVars` or `applyStyleVars` only for properties registered in `src/renderer/ui/style-vars.json`. Mount portals with `portalRoot()`. New CSS files require a change to the standards policy. The legacy stylesheet permits deletion and replacement of a raw declaration value by a registered token reference.
