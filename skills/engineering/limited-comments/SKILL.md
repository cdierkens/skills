---
name: limited-comments
description: Use when writing, editing, reviewing, or cleaning up code comments. Decides when a comment earns its place and when to delete it or replace it with clearer code.
---

# Limited Comments

Comments are for information the code cannot carry. Most code needs none. A comment earns its place when deleting it would leave a future reader missing a reason, constraint, or contract that is not obvious from the code and tests.

Apply this rule whenever you add, change, or review code comments.

## What earns a comment

Keep a comment when it explains something the code itself cannot show:

- **Why this approach.** A non-obvious tradeoff, business rule, or choice between two reasonable options.
- **External constraints.** A protocol quirk, OS or toolchain bug, upstream issue, or required ordering that comes from outside the module. Cite the source or issue when one exists.
- **Non-obvious invariants and hazards.** A precondition, security boundary, or ordering constraint where a future edit would cause harm. Keep it next to the line it protects.
- **Caller-facing contracts.** Units, edge cases, error behavior, or side effects that names and types do not fully express. Prefer expressing these in types or tests first.

Write the reason in one or two short sentences, present tense. Link an issue or spec when the context lives outside the repo. Keep the comment next to the code it describes.

## Replace comments with clearer code

When a comment explains what the code does, make the code say it instead:

- Rename the variable, function, or type so the comment becomes unnecessary.
- Extract a small helper or named constant for the confusing step.
- Encode the rule in a type, validation, check, or test.
- Simplify the branch.

Delete the comment once the code carries the meaning. A comment that apologizes for unclear code is a signal to fix the code.

## When to delete or rewrite a comment

Delete a comment when it restates the code (`// return the result`, `// loop over items`, or step narration like `// 1. Create client`).

Delete a comment when it records history or change that version control already holds:

- The change that introduced the line (`// added for ticket 42`, `// changed timeout to 5s`).
- Commented-out code. Git has the old version.
- A stale TODO with no owner, issue, or trigger. Track real follow-up work in the tracker or delete it.

Delete a comment when it repeats structure or talks to the current session:

- A banner, divider, or section label that repeats function names or file structure.
- Notes to the current session or reviewer (`// as requested`, `// temporary while debugging`).

Rewrite a comment when it uses an em dash. Use a period, comma, colon, or parentheses instead.

Rewrite a comment when it hides a rule violation. Do not silence a lint or type rule with a disable comment. Fix the underlying design. If a suppression is truly unavoidable, put it on the narrowest line, state the reason, and link the ticket.

Update or delete a comment in the same change when the behavior it describes changes. A stale comment costs more than no comment because it reads as authoritative.

## Steps

1. Read the surrounding code and tests before writing a comment. Look for the name, type, helper, or test that should carry the meaning.
2. Before keeping or adding a comment, ask what a future reader would lose if this line vanished. Keep it only when the answer is a reason, external constraint, invariant, or contract not present in the code. Otherwise fix the code or delete the comment.
3. Write the comment for a reader who arrives without this conversation. State why in plain, present-tense language.
4. Sweep every comment in code you touch. Delete narration, old-code, and stale comments. Update comments whose behavior changed.
5. When reviewing without editing, report each comment that should go or change with its file and line, and the concrete cost or verification it hides.

## Done when

- Every remaining comment explains a why, an external constraint, a non-obvious invariant, or a caller-facing contract.
- Comments that restate code, narrate steps, preserve old code, or record history are gone.
- Code names, types, helpers, and tests carry the meaning wherever a comment used to.
- Comments in touched code match current behavior, and none contain em dashes or use lint-disable comments to work around a design rule.
