// Describes a run using only what its saved record says.

export type Stage = { id: string; label: string };
export type Phase =
  | "queued"
  | "running"
  | "stopping"
  | "waiting"
  | "failed"
  | "interrupted"
  | "stopped"
  | "cancelled"
  | "complete";
export type StageState =
  | "done"
  | "active"
  | "stopping"
  | "waiting"
  | "failed"
  | "interrupted"
  | "stopped"
  | "pending";

export function runPhase(run: any): Phase {
  if (run.status === "running") {
    if (run.cancel_requested) return "stopping";
    // The worker only sets an error on a running run while it waits for an
    // earlier worker's process to end.
    return run.error ? "waiting" : "running";
  }
  // A requested stop ends as "interrupted" with the request still recorded.
  if (run.status === "interrupted")
    return run.cancel_requested ? "stopped" : "interrupted";
  return run.status;
}

// The record keeps the last stage it entered, which may already be complete.
export function unfinishedStage(run: any, stages: Stage[]) {
  if (run.completed.includes(run.stage)) return null;
  return stages.find((stage) => stage.id === run.stage) || null;
}

const stageStates: Partial<Record<Phase, StageState>> = {
  running: "active",
  stopping: "stopping",
  waiting: "waiting",
  failed: "failed",
  interrupted: "interrupted",
  stopped: "stopped",
};

export function stageState(run: any, stage: Stage): StageState {
  if (run.completed.includes(stage.id)) return "done";
  if (run.stage !== stage.id) return "pending";
  return stageStates[runPhase(run)] || "pending";
}

export const stageStateLabel: Record<StageState, string> = {
  done: "Completed",
  active: "Active now",
  stopping: "Stopping",
  waiting: "Waiting",
  failed: "Failed here",
  interrupted: "Interrupted here",
  stopped: "Stopped here",
  pending: "Not started",
};

export function redactSecrets(text: string) {
  return text
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, "$1[hidden]@")
    .replace(/\bBearer\s+[\w.~+/=-]+/gi, "Bearer [hidden]")
    .replace(
      /((?:token|password|passwd|secret|api[_-]?key)["']?\s*[=:]\s*["']?)[^\s"'&,]+/gi,
      "$1[hidden]",
    )
    .replace(/\b(?:sk-|hf_|ghp_|github_pat_)[\w-]{8,}/g, "[hidden]");
}

const PATH_START = String.raw`(?:[A-Za-z]:[\\/]|\\\\|\/(?:home|Users|mnt|root|tmp|var|opt|data|cache|usr|srv|private)\/)`;
const QUOTED_PATH = new RegExp(`(["'])${PATH_START}[^"'\\n]*\\1`, "g");
// Unquoted paths can contain spaces, so hide the rest of the line.
const BARE_PATH = new RegExp(`\\b${PATH_START}.*|${PATH_START}.*`, "g");

export const hidePaths = (text: string) =>
  text.replace(QUOTED_PATH, "a local file").replace(BARE_PATH, "[local path]");

export function failureSummary(error: string | null | undefined) {
  const first = (error || "").split("\n").find((line) => line.trim());
  if (!first) return "No failure reason was recorded for this run.";
  if (/^(Traceback\b|\[(Errno|WinError)\b)/.test(first.trim()))
    return "A file or system operation failed. The technical details have the full message.";
  const line = hidePaths(
    redactSecrets(first.replace(" Open its log for details.", "").trim()),
  );
  return line.length > 240 ? `${line.slice(0, 239)}…` : line;
}

export function failureHint(error: string | null | undefined) {
  if (/out of memory/i.test(error || ""))
    return "The tool output reports that it ran out of memory.";
  if (/no space left|disk quota exceeded/i.test(error || ""))
    return "The tool output reports that the disk is full.";
  return "";
}

export function formatTime(value: unknown) {
  if (typeof value !== "string") return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

export function formatElapsed(value: unknown, now = Date.now()) {
  if (typeof value !== "string") return "";
  const seconds = Math.floor((now - Date.parse(value)) / 1000);
  if (!(seconds >= 0)) return "";
  if (seconds < 60) return "under a minute";
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
