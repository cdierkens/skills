import { RuleTester } from "eslint";
import { test } from "node:test";
import tseslint from "typescript-eslint";

import { noSilentRecovery } from "./no-silent-recovery.js";

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
});

test("no-silent-recovery", () => {
  ruleTester.run("no-silent-recovery", noSilentRecovery, {
    valid: [
      `Effect.catchAll(() => Effect.fail("still broken"))`,
      `Effect.catchAll((e) => { return Effect.fail(e); })`,
      `Effect.catchAllCause(() => Effect.mapError((e) => e))`,
      `Effect.catchAll(() => Effect.tryPromise({ try: () => load(), catch: (e) => new LoadError({ e }) }))`,
      // Nested function returns are not the recovery handler's return value.
      `Effect.catchAll(() => Effect.gen(function* () { function inner() { return Effect.succeed(1); } return Effect.fail("x"); }))`,
    ],
    invalid: [
      {
        code: `Effect.catchAll(() => Effect.succeed("fallback"))`,
        errors: [{ messageId: "silentRecovery" }],
      },
      {
        code: `Effect.catchAll(() => { return Effect.succeed("fallback"); })`,
        errors: [{ messageId: "silentRecovery" }],
      },
      {
        code: `Effect.catchAll(() => Effect.sync(() => "fallback"))`,
        errors: [{ messageId: "silentRecovery" }],
      },
      {
        code: `Effect.catchAll(function () { return Effect.void; })`,
        errors: [{ messageId: "silentRecovery" }],
      },
      {
        code: `Effect.fail("x").pipe(Effect.catchAllCause(() => Effect.succeedNone))`,
        errors: [{ messageId: "silentRecovery" }],
      },
      {
        code: `Effect.catchAll(effect, () => Effect.succeed(null))`,
        errors: [{ messageId: "silentRecovery" }],
      },
      {
        code: `Effect.catchAll(() => { if (flag) return Effect.succeed(1); return Effect.fail("x"); })`,
        errors: [{ messageId: "silentRecovery" }],
      },
    ],
  });
});
