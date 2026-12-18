import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  CircleAlert,
  Loader2,
  Pause,
  RefreshCw,
  Terminal,
  X,
} from "lucide-react";
import { api } from "./api";
import { Button, cn } from "./components/ui";
import { sceneLink } from "./navigation";
import { plural } from "./labels";
import {
  failureHint,
  failureSummary,
  formatElapsed,
  formatTime,
  redactSecrets,
  runPhase,
  stageState,
  stageStateLabel,
  unfinishedStage,
  type Phase,
  type Stage,
} from "./runState";

const headings: Record<Phase, [string, string]> = {
  queued: [
    "In the queue",
    "Waiting for the worker to pick up this reconstruction. Keep the app terminal running.",
  ],
  running: [
    "Reconstructing",
    "The worker reports this run as running. You can leave this browser tab; keep the application terminal running.",
  ],
  stopping: [
    "Stopping…",
    "Your stop request was received. This run is still active until the worker ends the current process.",
  ],
  waiting: [
    "Waiting for an earlier process",
    "A process from a previous session is still running, so this run is not being advanced.",
  ],
  failed: [
    "Reconstruction failed",
    "A step ended with an error. Saved stages and artifacts are kept.",
  ],
  interrupted: [
    "Reconstruction interrupted",
    "The run ended before finishing and no stop was requested for it. Saved stages and artifacts are kept.",
  ],
  stopped: [
    "Stopped at your request",
    "Saved stages and the latest training checkpoint are kept. Nothing resumes on its own.",
  ],
  cancelled: [
    "Cancelled before it started",
    "This run was stopped while it was still in the queue.",
  ],
  complete: ["Ready to explore", ""],
};

type Actions = {
  busy: boolean;
  activityMessage: string;
  stop: () => void;
  resume: () => void;
};

export function RunStatus({
  run,
  stages,
  busy,
  activityMessage,
  stop,
  resume,
  showLog,
}: Actions & { run: any; stages: Stage[]; showLog: () => void }) {
  const phase = runPhase(run);
  const [title, explanation] = headings[phase] || [run.status, ""];
  const live = ["running", "stopping", "waiting"].includes(phase);
  const resumable = ["failed", "interrupted", "stopped", "cancelled"].includes(
    phase,
  );
  const current = unfinishedStage(run, stages);
  const done = stages.filter((stage) => run.completed.includes(stage.id));
  const next = stages.find((stage) => !run.completed.includes(stage.id));
  const position = current
    ? ` (stage ${stages.indexOf(current) + 1} of ${stages.length})`
    : "";
  const facts: [string, string][] = [];
  if (current && phase !== "queued" && phase !== "cancelled")
    facts.push([
      live
        ? "Current stage"
        : phase === "failed"
          ? "Failed during"
          : phase === "stopped"
            ? "Stopped during"
            : "Interrupted during",
      current.label + position,
    ]);
  else if (next && resumable) facts.push(["Next stage on resume", next.label]);
  else if (live) facts.push(["Current stage", "Moving to the next stage"]);
  if (stages.length)
    facts.push([
      "Completed stages",
      `${done.length} of ${stages.length} · ${plural(stages.length - done.length, "stage")} remaining`,
    ]);
  if (done.length) facts.push(["Last completed", done[done.length - 1].label]);
  if (current && live && formatTime(run.stage_started))
    facts.push([
      "Stage started",
      `${formatTime(run.stage_started)} (${formatElapsed(run.stage_started)} ago)`,
    ]);
  // Older records have no stop time, and "updated" changes on a scene rename.
  if (resumable && formatTime(run.stopped_at))
    facts.push([
      phase === "failed"
        ? "Failed"
        : phase === "interrupted"
          ? "Recorded as interrupted"
          : "Stopped",
      formatTime(run.stopped_at),
    ]);
  const hint = phase === "failed" ? failureHint(run.error) : "";
  // The stage being worked on, or where it ended, is read first.
  const leadsWithStage = facts[0] && facts[0][0] !== "Completed stages";
  return (
    <section
      className={cn("card run-state", `run-state-${phase}`)}
      aria-labelledby="run-state-title"
    >
      <div className="run-state-heading" role="status">
        {live && phase !== "waiting" ? (
          <Loader2 size={22} className="spin" aria-hidden="true" />
        ) : phase === "queued" ? (
          <Loader2 size={22} aria-hidden="true" />
        ) : (
          <CircleAlert size={22} aria-hidden="true" />
        )}
        <h2 id="run-state-title">{title}</h2>
      </div>
      {phase === "failed" && (
        <div role="alert" className="run-reason">
          <strong>{failureSummary(run.error)}</strong>
          {hint && <span>{hint}</span>}
        </div>
      )}
      <div className="button-row">
        {(live || phase === "queued") && (
          <Button
            variant="outline"
            disabled={busy || run.cancel_requested}
            onClick={stop}
          >
            <Pause size={16} />
            {run.cancel_requested ? "Stopping…" : "Stop safely"}
          </Button>
        )}
        {resumable && (
          <>
            <Button
              disabled={busy || !!activityMessage || !!run.resume_blocked}
              onClick={resume}
            >
              <RefreshCw size={16} />
              Resume run
            </Button>
            <a className="button button-outline" href={sceneLink(run.scene_id)}>
              Set up a new run
            </a>
          </>
        )}
        {phase === "failed" && (
          <Button variant="ghost" onClick={showLog}>
            <Terminal size={16} />
            View failure log
          </Button>
        )}
      </div>
      {(phase === "interrupted" || phase === "waiting") && run.error && (
        <p className="run-reason">{failureSummary(run.error)}</p>
      )}
      <p>{explanation}</p>
      {resumable && (
        <p className="run-recovery">
          {run.resume_blocked ? (
            <strong>
              This run cannot be resumed now. {run.resume_blocked}
            </strong>
          ) : activityMessage ? (
            <strong>Resume is unavailable for now. {activityMessage}</strong>
          ) : (
            "Resume continues this run after its completed stages. It re-checks saved inputs first, and fails again if they changed."
          )}{" "}
          A new run is separate and starts from the first stage.
        </p>
      )}
      {facts.length > 0 && (
        <dl className="run-facts">
          {facts.map(([term, value], index) => (
            <div
              key={term}
              className={leadsWithStage && !index ? "run-fact-lead" : undefined}
            >
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {current?.id === "train" && live && (
        <p className="run-recovery">
          Training target: {run.settings.steps.toLocaleString()} steps. The app
          does not receive a live step count; the stage log has the tool’s own
          output.
        </p>
      )}
      {resumable && run.error && (
        <details className="run-details">
          <summary>Technical details</summary>
          <pre className="log">{redactSecrets(run.error)}</pre>
        </details>
      )}
    </section>
  );
}

export function StageList({ run, stages }: { run: any; stages: Stage[] }) {
  return (
    <ol className="pipeline-stages" aria-label="Pipeline stages">
      {stages.map((stage) => {
        const state = stageState(run, stage);
        const marked = state !== "done" && state !== "pending";
        return (
          <li
            key={stage.id}
            className={cn("pipeline-stage", state, marked && "current")}
            aria-current={marked ? "step" : undefined}
          >
            <span aria-hidden="true">
              {state === "done" ? (
                <Check size={16} />
              ) : state === "active" || state === "stopping" ? (
                <Loader2 size={16} className="spin" />
              ) : state === "failed" ? (
                <X size={16} />
              ) : marked ? (
                <Pause size={14} />
              ) : (
                <span className="stage-dot" />
              )}
            </span>
            <div>
              <strong>{stage.label}</strong>
              <small>{stageStateLabel[state]}</small>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const defaultLogStage = (run: any) =>
  run.stage === "complete"
    ? "train"
    : run.stage === "queued"
      ? "verify"
      : run.stage;

export function StageLog({
  id,
  run,
  stages,
  open,
  onToggle,
}: {
  id: string;
  run: any;
  stages: Stage[];
  open: boolean;
  onToggle: () => void;
}) {
  const [chosen, setChosen] = useState("");
  const [log, setLog] = useState<{ stage: string; text: string } | null>(null);
  const stage: string = chosen || defaultLogStage(run);
  const live = run.status === "running" || run.status === "queued";
  const view = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (!open) return;
    let mounted = true;
    const load = async () => {
      let text: string;
      try {
        text = (await api(`/runs/${id}/log?stage=${stage}`)).text;
      } catch (error) {
        text =
          error instanceof Error ? error.message : "The log is unavailable.";
      }
      if (mounted) setLog({ stage, text });
    };
    follow.current = true;
    load();
    // A finished run's log no longer changes, so read it once.
    const timer = live ? setInterval(load, 2500) : undefined;
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [open, id, stage, live, run.status]);
  useLayoutEffect(() => {
    if (view.current && follow.current)
      view.current.scrollTop = view.current.scrollHeight;
  }, [log]);
  return (
    <div className="stage-log">
      <Button variant="outline" aria-expanded={open} onClick={onToggle}>
        <Terminal size={16} />
        {open ? "Hide" : "Show"} stage log
      </Button>
      {open && (
        <div className="stage-log-panel">
          <label className="field-label">
            Stage log
            <select
              value={stage}
              onChange={(event) => setChosen(event.target.value)}
            >
              {stages.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <pre
            ref={view}
            className="log"
            tabIndex={0}
            aria-label="Stage log output"
            onScroll={(event) => {
              const box = event.currentTarget;
              follow.current =
                box.scrollHeight - box.scrollTop - box.clientHeight < 40;
            }}
          >
            {log?.stage === stage
              ? redactSecrets(log.text) || "No stage output yet."
              : "Loading log…"}
          </pre>
        </div>
      )}
    </div>
  );
}
