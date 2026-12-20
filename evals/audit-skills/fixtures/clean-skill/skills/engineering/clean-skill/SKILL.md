---
name: clean-skill
description: Apply a small deterministic checklist to a config file. Use when validating a config file before commit.
---

# Clean skill

Follow the [checklist](references/checklist.md) against one config file.

1. Read the target config file.
2. Confirm `timeoutSeconds` is a positive integer and the file parses cleanly.
3. Report pass or fail with the checked file path and the failing field.

## Done when

- The config check ran and the result names the checked file.
