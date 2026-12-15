import type { ReactNode } from "react";
import {
  CheckCircle2,
  CircleAlert,
  HardDrive,
  Info,
  Play,
  Settings2,
  SlidersHorizontal,
} from "lucide-react";
import { bytes } from "./api";
import { Button, cn } from "./components/ui";
import { plural } from "./labels";
import { startWarnings, type Blocker } from "./readiness";
import {
  MAX_STEPS,
  MIN_STEPS,
  PRESETS,
  presetFor,
  validSteps,
} from "./runOptions";

const MATCHING = {
  exhaustive: {
    short: "All pairs",
    option: "All pairs · small collections",
    hint: "Compares every pair of photos, so the work grows quickly with the count. Up to 500 photos.",
  },
  sequential: {
    short: "Capture order",
    option: "Capture order · larger collections",
    hint: "Compares neighbouring photos in filename order. Filenames must follow the order of capture.",
  },
};
const CAMERAS = {
  auto: {
    short: "Auto camera",
    option: "Automatic grouping",
    hint: "One shared camera when size, focal length and model all match; otherwise one per photo.",
  },
  shared: {
    short: "Shared camera",
    option: "One lens, consistent dimensions",
    hint: "The run stops if photo size, focal length or camera model differ.",
  },
  "per-image": {
    short: "Camera per photo",
    option: "Separate camera per image",
    hint: "Estimates each photo's camera separately, for mixed lenses or zoom.",
  },
};

export type Settings = {
  steps: number;
  maxSize: number;
  matching: string;
  cameraMode: string;
};

export function RunConfig({
  settings,
  onChange,
  selected,
  space,
  blockers,
  busy,
  starting,
  running,
  notice,
  start,
  setup,
}: {
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
  selected: number;
  space: any;
  blockers: Blocker[];
  busy: boolean;
  starting: boolean;
  running: boolean;
  notice: ReactNode;
  start: () => void;
  setup: () => void;
}) {
  const { steps, maxSize, matching, cameraMode } = settings;
  const preset = presetFor(steps);
  const matchingInfo = MATCHING[matching as keyof typeof MATCHING];
  const cameraInfo = CAMERAS[cameraMode as keyof typeof CAMERAS];
  const stepsValid = validSteps(steps);
  const blocked = blockers.length > 0 || !!notice;
  return (
    <aside className="run-config card">
      <h3 id="run-settings-title" tabIndex={-1}>
        New reconstruction
      </h3>
      <p className="muted">Each attempt is saved as a separate run.</p>
      <div className="preset-grid" role="group" aria-label="Training preset">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={preset === p.id}
            className={cn("preset", preset === p.id && "preset-selected")}
            onClick={() => onChange({ steps: p.steps })}
          >
            <span>
              <strong>{p.title}</strong>
              <small>{p.text}</small>
            </span>
            {preset === p.id && <CheckCircle2 size={17} aria-hidden="true" />}
          </button>
        ))}
        {preset === "custom" && (
          <div className="preset preset-selected preset-custom">
            <span>
              <strong>Custom</strong>
              <small>
                {stepsValid
                  ? `${steps.toLocaleString()} steps · set by you`
                  : "Training steps need correcting"}
              </small>
            </span>
            <SlidersHorizontal size={17} aria-hidden="true" />
          </div>
        )}
      </div>
      <details>
        <summary>
          <Settings2 size={15} />
          Advanced settings
        </summary>
        <label className="field-label">
          Training steps
          <input
            type="number"
            min={MIN_STEPS}
            max={MAX_STEPS}
            value={steps}
            aria-invalid={!stepsValid}
            aria-describedby="hint-steps"
            onChange={(e) => onChange({ steps: +e.target.value })}
          />
        </label>
        <p id="hint-steps" className="field-hint">
          Optimisation steps for the Gaussians; more take longer. Presets set
          only this value. Allowed: {MIN_STEPS}–{MAX_STEPS.toLocaleString()}.
        </p>
        <label className="field-label">
          Maximum working image edge
          <select
            value={maxSize}
            aria-describedby="hint-size"
            onChange={(e) => onChange({ maxSize: +e.target.value })}
          >
            <option value={800}>800 px · lighter</option>
            <option value={1600}>1600 px · standard</option>
            <option value={2400}>2400 px · more memory</option>
          </select>
        </label>
        <p id="hint-size" className="field-hint">
          Larger photos are scaled down to this longer side. Higher keeps more
          detail and needs more memory and disk.
        </p>
        <label className="field-label">
          Photo matching
          <select
            value={matching}
            aria-describedby="hint-matching"
            onChange={(e) => onChange({ matching: e.target.value })}
          >
            {Object.entries(MATCHING).map(([value, item]) => (
              <option key={value} value={value}>
                {item.option}
              </option>
            ))}
          </select>
        </label>
        <p id="hint-matching" className="field-hint">
          {matchingInfo.hint}
        </p>
        <label className="field-label">
          Camera calibration
          <select
            value={cameraMode}
            aria-describedby="hint-camera"
            onChange={(e) => onChange({ cameraMode: e.target.value })}
          >
            {Object.entries(CAMERAS).map(([value, item]) => (
              <option key={value} value={value}>
                {item.option}
              </option>
            ))}
          </select>
        </label>
        <p id="hint-camera" className="field-hint">
          {cameraInfo.hint}
        </p>
      </details>
      <p className="run-summary" aria-label="Selected settings">
        {stepsValid ? `${steps.toLocaleString()} steps` : "Invalid steps"} ·{" "}
        {maxSize} px · {matchingInfo.short} · {cameraInfo.short}
      </p>
      <div className="config-note">
        <HardDrive size={16} />
        <span>
          {space ? (
            <>
              <strong>
                {bytes(space.working_low_bytes)}–
                {bytes(space.working_high_bytes)}
              </strong>{" "}
              working space estimated, {bytes(space.free_bytes)} free. Tools and
              caches need more.
            </>
          ) : (
            "Planning range depends on selected images and working resolution."
          )}
        </span>
      </div>
      <div
        id="run-readiness"
        className={cn("run-readiness", blocked && "run-blocked")}
        role="region"
        aria-label="Start readiness"
      >
        {blockers.length > 0 ? (
          <>
            <strong>
              <CircleAlert size={16} aria-hidden="true" />
              Before you can start
            </strong>
            <ul>
              {blockers.map((blocker) => (
                <li key={blocker.id}>
                  {blocker.message}
                  {blocker.id === "system" && (
                    <>
                      {" "}
                      <button type="button" onClick={setup}>
                        Check my setup
                      </button>
                    </>
                  )}
                  {blocker.link && (
                    <>
                      {" "}
                      <a href={blocker.link.href}>{blocker.link.label}</a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          !notice && (
            <strong>
              <CheckCircle2 size={16} aria-hidden="true" />
              Ready to start with {plural(selected, "photo")}
            </strong>
          )
        )}
        {notice}
      </div>
      {startWarnings(space).map((warning) => (
        <p key={warning} className="run-warning">
          <Info size={15} aria-hidden="true" />
          {warning}
        </p>
      ))}
      <Button
        aria-describedby="run-readiness"
        disabled={busy || blocked}
        onClick={start}
      >
        <Play size={16} />
        {starting
          ? "Starting…"
          : running
            ? "Reconstruction in progress"
            : "Start reconstruction"}
      </Button>
    </aside>
  );
}
