export interface StatusSummary {
  reports: string[];
  tracked: number;
  unrelated: number;
}

export interface WorktreePorcelainEntry {
  branch: null | string;
  detached: boolean;
  head: null | string;
  locked: boolean;
  lockReason: null | string;
  path: string;
  prunable: boolean;
  prunableReason: null | string;
}

const shellSafePattern = /^[A-Za-z0-9_./:@%+=,-]+$/;

const escapeSingleQuotes = (value: string): string =>
  value.replaceAll("'", "'\\''");

export const shellQuote = (value: string): string =>
  shellSafePattern.test(value) ? value : `'${escapeSingleQuotes(value)}'`;

export const firstNonEmptyLine = (text: string): null | string => {
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
};

export const gitFailureMessage = (result: {
  exitCode: number;
  stderr: string;
}): string =>
  firstNonEmptyLine(result.stderr) ?? `exit ${result.exitCode}`;

export const parsePorcelain = (stdout: string): WorktreePorcelainEntry[] => {
  const entries: WorktreePorcelainEntry[] = [];
  let current: null | WorktreePorcelainEntry = null;
  const flush = (): void => {
    if (current !== null) entries.push(current);
    current = null;
  };
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine;
    if (line.length === 0) {
      flush();
      continue;
    }
    if (line.startsWith("worktree ")) {
      flush();
      current = {
        branch: null,
        detached: false,
        head: null,
        locked: false,
        lockReason: null,
        path: line.slice("worktree ".length),
        prunable: false,
        prunableReason: null,
      };
    } else if (current === null) {
      continue;
    } else if (line.startsWith("HEAD ")) {
      current.head = line.slice("HEAD ".length);
    } else if (line.startsWith("branch ")) {
      const ref = line.slice("branch ".length);
      current.branch = ref.startsWith("refs/heads/")
        ? ref.slice("refs/heads/".length)
        : ref;
    } else if (line === "detached") {
      current.detached = true;
      current.branch = null;
    } else if (line === "locked") {
      current.locked = true;
    } else if (line.startsWith("locked ")) {
      current.locked = true;
      current.lockReason = line.slice("locked ".length);
    } else if (line === "prunable") {
      current.prunable = true;
    } else if (line.startsWith("prunable ")) {
      current.prunable = true;
      current.prunableReason = line.slice("prunable ".length);
    }
  }
  flush();
  return entries;
};
