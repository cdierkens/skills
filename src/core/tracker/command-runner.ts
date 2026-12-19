import { spawn } from "node:child_process";
import { Effect } from "effect";
import type { CommandOptions, CommandResult, CommandRunner } from "./types";

export const nodeCommandRunner: CommandRunner = (
  command: string,
  args: ReadonlyArray<string>,
  options: CommandOptions = {},
) =>
  Effect.promise(
    () =>
      new Promise<CommandResult>((resolve) => {
        let child;
        try {
          child = spawn(command, [...args], {
            cwd: options.cwd,
            env: { ...process.env, ...(options.env ?? {}) },
            stdio: ["pipe", "pipe", "pipe"],
          });
        } catch (error) {
          resolve({
            exitCode: 127,
            stdout: "",
            stderr: error instanceof Error ? error.message : String(error),
          });
          return;
        }
        let stdout = "";
        let stderr = "";
        let settled = false;
        const finish = (result: CommandResult) => {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        child.stdout?.on("data", (chunk: Buffer | string) => {
          stdout += chunk.toString();
        });
        child.stderr?.on("data", (chunk: Buffer | string) => {
          stderr += chunk.toString();
        });
        child.on("error", (error: NodeJS.ErrnoException) => {
          finish({
            exitCode: error.code === "ENOENT" ? 127 : 1,
            stdout,
            stderr: error.message,
          });
        });
        child.on("close", (code) => {
          finish({ exitCode: code ?? 1, stdout, stderr });
        });
        if (options.input !== undefined) {
          child.stdin?.end(options.input);
        } else {
          child.stdin?.end();
        }
      }),
  );
