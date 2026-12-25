import perfectionist from "eslint-plugin-perfectionist";
import tseslint from "typescript-eslint";

import { noSilentRecovery } from "./eslint-rules/no-silent-recovery.js";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "node_modules",
      "coverage",
      "site/dist",
      "site/node_modules",
      "skills/**",
      "drafts/**",
      "deprecated/**",
      "evals/**",
      "eslint.config.js",
      "eslint-rules/**",
      ".tmp-build-*/",
    ],
  },
  ...tseslint.configs.recommended,
  ...tseslint.configs.stylisticTypeChecked,
  perfectionist.configs["recommended-natural"],
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "never" },
      ],
      "@typescript-eslint/no-empty-function": ["error", { allow: ["arrowFunctions"] }],
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/prefer-nullish-coalescing": "off",
      "no-console": "error",
      "no-restricted-syntax": [
        "error",
        {
          message:
            "Do not use raw try/catch. Use Effect.try or Effect.tryPromise with an explicit catch mapper, or an Effect service (FileSystem, ChildProcess) that returns typed errors.",
          selector: "TryStatement",
        },
        {
          message:
            "Do not throw. Define a typed error and return it through the Effect error channel with Effect.fail or yield* new YourError(...).",
          selector: "ThrowStatement",
        },
        {
          message:
            "Do not construct a new Promise. Use Effect FileSystem/ChildProcess services, Effect.callback, or Effect.tryPromise with an explicit typed catch mapper.",
          selector: "NewExpression[callee.name='Promise']",
        },
        {
          message:
            "Do not call Promise.all/race/any/allSettled. Use Effect.all or Effect.race with Effect concurrency instead.",
          selector:
            "CallExpression[callee.object.name='Promise'][callee.property.name=/^(all|race|any|allSettled)$/]",
        },
        {
          message:
            "Silent recovery is banned. Do not use Effect.orElseSucceed. Handle the typed error explicitly or let the caller decide.",
          selector:
            "CallExpression[callee.object.name='Effect'][callee.property.name='orElseSucceed']",
        },
        {
          message:
            "Do not use Effect.runSync or Effect.runSyncExit in application code. Run Effect programs asynchronously at a boundary with Effect.runPromise or Effect.runPromiseExit and provide a Layer.",
          selector:
            "CallExpression[callee.object.name='Effect'][callee.property.name=/^(runSync|runSyncExit)$/]",
        },
        {
          message:
            "Do not use synchronous or Promise-based Schema decoders. Use Schema.decodeUnknownEffect (or Schema.decodeUnknown) inside the Effect pipeline and map failures to a typed error.",
          selector:
            "CallExpression[callee.object.name='Schema'][callee.property.name=/^(decodeUnknownSync|decodeSync|decodeUnknownEither|decodeEither|decodeUnknownExit|decodeExit|decodeUnknownPromise|decodePromise)$/]",
        },
        {
          message:
            "Do not call JSON.parse directly. Wrap it with Effect.try and an explicit typed catch mapper, or decode a JSON string through Schema.",
          selector: "CallExpression[callee.object.name='JSON'][callee.property.name='parse']",
        },
        {
          message:
            "Do not call process.exit. Return an exit code from the Effect program and set process.exitCode at the boundary.",
          selector: "CallExpression[callee.object.name='process'][callee.property.name='exit']",
        },
      ],
    },
  },
  {
    files: ["**/*.ts"],
    plugins: {
      local: {
        rules: {
          "no-silent-recovery": noSilentRecovery,
        },
      },
    },
    rules: {
      "local/no-silent-recovery": "error",
    },
  },
  {
    files: ["src/**/*.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["node:fs", "node:fs/promises", "fs", "fs/promises"],
              message:
                "Use the Effect FileSystem service (FileSystem.FileSystem) and provide NodeFileSystem.layer or NodeServices.layer at the boundary. Do not import node:fs in application code.",
            },
            {
              group: ["node:child_process", "child_process"],
              message:
                "Use Effect ChildProcess (effect/process) with ChildProcessSpawner provided by NodeServices.layer at the boundary. Do not import node:child_process in application code.",
            },
            {
              group: ["node:path", "path"],
              message:
                "Use the Effect Path service (Path.Path) inside effects. Do not import node:path in application code.",
            },
          ],
        },
      ],
    },
  },
);
