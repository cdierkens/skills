# 0007 MIT license

Status: accepted
Date: 2026-12-19

## Context

The library will live in a public GitHub repo. Without a license nobody may legally reuse or redistribute it. The license should be simple, familiar to package and plugin tooling, and cover both skill prose and TypeScript tooling.

## Decision

Use the MIT license for the repo. Add `LICENSE` at the root and set `"license": "MIT"` in `package.json` and future manifests.

## Consequences

- Others can reuse and adapt skills and tooling with attribution.
- One license covers code and prose without a split license.
- No patent grant or patent-retaliation terms beyond MIT's terms.
