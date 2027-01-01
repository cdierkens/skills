---
schemaVersion: 1
sources:
  - "src/**/*.{ts,{tsx,vue},js,jsx}"
primitives:
  paths:
    - "src/components/**/*.{tsx,vue}"
  imports:
    - "@app/ui"
stories:
  - "src/components/**/*.stories.{tsx,vue}"
ignore:
  - "**/*.test.*"
---
