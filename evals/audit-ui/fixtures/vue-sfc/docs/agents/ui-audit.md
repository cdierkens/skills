---
schemaVersion: 1
sources:
  - "src/**/*.{ts,tsx,vue}"
primitives:
  paths:
    - "src/components/**/*.vue"
  imports:
    - "@app/ui"
stories:
  - "src/components/**/*.stories.ts"
ignore:
  - "**/*.test.*"
---
