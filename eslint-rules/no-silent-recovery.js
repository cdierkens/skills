/**
 * no-silent-recovery — reject catchAll handlers that swallow errors into
 * always-successful Effects, including block-bodied handlers and Effect.sync.
 *
 * Banned recovery shapes:
 *   Effect.catchAll(() => Effect.succeed(fallback))
 *   Effect.catchAll(() => { return Effect.succeed(fallback); })
 *   Effect.catchAll(() => Effect.sync(() => fallback))
 *   Effect.catchAll(() => Effect.void)
 *
 * Typed recovery (Effect.fail, Effect.mapError, explicit domain handlers)
 * remains allowed. See AGENTS.md and docs/adr/0010-effect-guardrails-and-lint.md.
 */

const RECOVERY_METHODS = new Set(["catchAll", "catchAllCause", "catchAllDefect"]);
const SILENT_EFFECT_CALLS = new Set(["succeed", "succeedNone", "void", "sync"]);
const SILENT_EFFECT_STATICS = new Set(["succeedNone", "void"]);

/** @param {import("eslint").Rule.RuleContext} context */
export const noSilentRecovery = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow silent catchAll recovery that returns Effect.succeed, succeedNone, void, or sync.",
      recommended: true,
    },
    schema: [],
    messages: {
      silentRecovery:
        "Silent recovery is banned. A {{method}} handler must not return Effect.succeed, Effect.succeedNone, Effect.void, or Effect.sync. Return a typed Effect failure or recover only where the domain allows it.",
    },
  },

  create(context) {
    const effectMemberName = (node) =>
      node?.type === "MemberExpression" &&
      !node.computed &&
      node.object?.type === "Identifier" &&
      node.object.name === "Effect" &&
      node.property?.type === "Identifier"
        ? node.property.name
        : undefined;

    const silentMethod = (node) => {
      const staticName = effectMemberName(node);
      if (staticName !== undefined && SILENT_EFFECT_STATICS.has(staticName)) {
        return staticName;
      }
      if (node?.type !== "CallExpression") return undefined;
      const callName = effectMemberName(node.callee);
      return callName !== undefined && SILENT_EFFECT_CALLS.has(callName)
        ? callName
        : undefined;
    };

    const returnedExpressions = (fn) => {
      const results = [];
      if (fn.body.type !== "BlockStatement") {
        results.push(fn.body);
        return results;
      }
      const stack = [fn.body];
      while (stack.length > 0) {
        const current = stack.pop();
        if (!current || typeof current !== "object") continue;
        if (
          current !== fn &&
          (current.type === "FunctionExpression" ||
            current.type === "ArrowFunctionExpression" ||
            current.type === "FunctionDeclaration")
        ) {
          continue;
        }
        if (current.type === "ReturnStatement") {
          if (current.argument) results.push(current.argument);
          continue;
        }
        for (const key of Object.keys(current)) {
          if (key === "parent" || key === "loc" || key === "range" || key === "tokens" || key === "comments") {
            continue;
          }
          const child = current[key];
          if (Array.isArray(child)) {
            for (const item of child) {
              if (item && typeof item.type === "string") stack.push(item);
            }
          } else if (child && typeof child.type === "string") {
            stack.push(child);
          }
        }
      }
      return results;
    };

    return {
      CallExpression(node) {
        const callee = node.callee;
        if (
          callee?.type !== "MemberExpression" ||
          callee.computed ||
          callee.property?.type !== "Identifier" ||
          !RECOVERY_METHODS.has(callee.property.name)
        ) {
          return;
        }
        const methodName = callee.property.name;
        for (const arg of node.arguments) {
          if (
            arg.type !== "ArrowFunctionExpression" &&
            arg.type !== "FunctionExpression"
          ) {
            continue;
          }
          for (const expression of returnedExpressions(arg)) {
            const silent = silentMethod(expression);
            if (silent !== undefined) {
              context.report({
                node: expression,
                messageId: "silentRecovery",
                data: { method: `${methodName} -> Effect.${silent}` },
              });
            }
          }
        }
      },
    };
  },
};
