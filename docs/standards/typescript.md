# TypeScript

Use the [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html). Use camelCase for functions and ordinary variables, PascalCase for types and components, and descriptive constants. Omit the I prefix on interfaces. Prefer interfaces for object shapes, simple array syntax, explicit type imports and named exports. Locale dictionaries, pi extension entry points and the SVG declaration use default exports where their consumers require them.

Use braces for control flow, strict equality, const where possible and one variable per declaration. Narrow unknown values before using them. Handle promises and cover each switch case. Explicit any, non-null assertions, double assertions through unknown, suppression directives and unhandled promises fail lint.

Keep renderer and shared modules independent of Node. Cross the Electron process boundary through the preload bridge and shared protocol types. Run `npm run check` for the five compiler projects and source coverage. Run `npm run lint:ts` for type-aware lint.
