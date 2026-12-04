# Working in Trivium

State assumptions before changing code. When a requirement has multiple plausible meanings, explain the tradeoff. Keep each diff specific to the requested behavior and use the smallest implementation that meets it. Define success in terms of checks you can run.

Follow the [TypeScript standards](docs/standards/typescript.md), [UI standards](docs/standards/ui.md) and [quality gates](docs/standards/quality-gates.md). Install the Git hooks with `npm run setup:dev`. Every commit must pass the staged snapshot gate. Bypassing hooks with `--no-verify`, disabling rules inline, expanding baselines or weakening configuration to pass a check is forbidden.
