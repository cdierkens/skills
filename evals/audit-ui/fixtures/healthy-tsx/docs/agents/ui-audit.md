---
schemaVersion: 1
sources:
  - "src/**/*.{ts,tsx,js,jsx}"
primitives:
  paths:
    - "src/components/**/*.tsx"
  imports:
    - "@app/ui"
stories:
  - "src/components/**/*.stories.tsx"
ignore:
  - "**/*.test.*"
---
