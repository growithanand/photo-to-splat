import {
  CircleAlert,
  CircleCheck,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import { plural } from "./labels";
import { sceneLink } from "./navigation";

export type ImportTask = {
  sceneId: string;
  total: number;
  done: number;
  imported: number;
  errors: string[];
  failure: string;
};

function outcome(task: ImportTask, running: boolean) {
  if (running)
    return {
      tone: "progress",
      Icon: Upload,
      title: `Importing: ${task.done}/${plural(task.total, "file")}`,
    };
  const count = `${task.imported}/${plural(task.total, "file")} imported`;
  if (!task.errors.length && !task.failure)
    return {
      tone: "success",
      Icon: CircleCheck,
      title: `Import complete: ${count}`,
    };
  if (task.imported)
    return {
      tone: "warning",
      Icon: TriangleAlert,
      title: `Import partly complete: ${count}`,
    };
  return { tone: "error", Icon: CircleAlert, title: `Import failed: ${count}` };
}

export function ImportStatus({
  task,
  name,
  running,
  dismiss,
}: {
  task: ImportTask;
  name: string;
  running: boolean;
  dismiss: () => void;
}) {
  const { tone, Icon, title } = outcome(task, running);
  const problems = task.errors.length;
  return (
    <div role="status" className={`alert import-status import-${tone}`}>
      <Icon size={18} aria-hidden="true" />
      <span>
        <strong>{title}</strong> · <a href={sceneLink(task.sceneId)}>{name}</a>
        {running && (
          <small>
            {" "}
            You can change pages. Keep this browser tab and the app terminal
            open.
          </small>
        )}
        {!!task.failure && <p>{task.failure}</p>}
        {!!problems && (
          <details>
            <summary>
              {plural(problems, "file")} {problems === 1 ? "needs" : "need"}{" "}
              attention
            </summary>
            <ul>
              {task.errors.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </details>
        )}
      </span>
      {!running && (
        <button aria-label="Dismiss import status" onClick={dismiss}>
          <X size={17} />
        </button>
      )}
    </div>
  );
}
