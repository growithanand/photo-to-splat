import { useState, type ReactNode } from "react";
import {
  Box,
  ChevronRight,
  CircleAlert,
  CircleSlash,
  Image,
  Loader2,
  Pause,
} from "lucide-react";
import type { Run, Scene } from "./api";
import { Button, cn } from "./components/ui";
import { active, runLabel } from "./SceneLibrary";
import { RenderCrop, renderUrl, useRunDetail } from "./sceneMedia";

import { plural } from "./labels";

// 12 fills complete rows at six, four and three columns.
export const PHOTO_PREVIEW = 12;
const RUN_PREVIEW = 3;

export function sceneSummary(scene: Scene, runs: Run[], selected: number) {
  const completed = runs.filter((run) => run.status === "complete").length;
  const total = scene.images.length;
  const parts = [
    plural(total, "photo") +
      (total ? `, ${selected.toLocaleString()} selected` : ""),
    plural(runs.length, "reconstruction run"),
  ];
  if (completed) parts.push(`${completed} ready to explore`);
  return parts.join(" · ");
}

function RunIcon({ run }: { run: Run }) {
  if (run.status === "complete") return <Box size={20} />;
  if (active(run)) return <Loader2 size={20} className="spin" />;
  if (run.status === "interrupted") return <Pause size={20} />;
  if (run.status === "cancelled") return <CircleSlash size={20} />;
  return <CircleAlert size={20} />;
}

// Only values the run actually recorded are listed.
function resultFacts(detail: any) {
  const { psnr, ssim, lpips } = detail?.metrics?.results || {};
  const { registered, source_count } = detail?.camera_report || {};
  const known = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value);
  return [
    known(psnr) && ["PSNR", `${psnr.toFixed(2)} dB`],
    known(ssim) && ["SSIM", ssim.toFixed(3)],
    known(lpips) && ["LPIPS", lpips.toFixed(3)],
    known(registered) &&
      known(source_count) && [
        "Cameras",
        `${registered.toLocaleString()}/${source_count.toLocaleString()}`,
      ],
  ].filter(Boolean) as string[][];
}

export function RunHistory({
  runs,
  openRun,
}: {
  runs: Run[];
  openRun: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  // Runs arrive newest first. Never fold away active work or the latest result.
  const latestResult = runs.find((run) => run.status === "complete");
  const detail = useRunDetail(latestResult?.id);
  const [broken, setBroken] = useState("");
  const render = renderUrl(latestResult?.id, detail);
  const facts = resultFacts(detail);
  const newer = latestResult ? runs.slice(0, runs.indexOf(latestResult)) : [];
  const visible = expanded
    ? runs
    : runs.filter(
        (run, index) =>
          index < RUN_PREVIEW || active(run) || run === latestResult,
      );
  return (
    <section className="scene-runs" aria-labelledby="run-history-title">
      <div className="section-heading">
        <h2 id="run-history-title">
          Run history <span className="count-chip">{runs.length}</span>
        </h2>
        {(expanded || visible.length < runs.length) && (
          <Button
            variant="ghost"
            size="small"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "Show fewer runs" : `Show all ${runs.length} runs`}
          </Button>
        )}
      </div>
      {runs.length ? (
        <div className="run-list">
          {visible.map((run) => (
            <button
              key={run.id}
              className={`run-row run-${run.status}`}
              onClick={() => openRun(run.id)}
            >
              {run === latestResult && render && render !== broken ? (
                <span className="run-thumb">
                  <RenderCrop
                    src={render}
                    alt=""
                    onError={() => setBroken(render)}
                  />
                </span>
              ) : (
                <span className="icon-box">
                  <RunIcon run={run} />
                </span>
              )}
              <div>
                <strong>
                  {run.settings.steps.toLocaleString()} steps ·{" "}
                  {run.settings.max_size}px
                </strong>
                <small>{new Date(run.created).toLocaleString()}</small>
                {run === latestResult && newer.length > 0 && (
                  <small className="run-note">
                    {newer.some(active)
                      ? "Latest completed result. A newer run is in progress."
                      : "Latest completed result. Newer runs did not finish."}
                  </small>
                )}
                {run === latestResult && facts.length > 0 && (
                  <span className="run-result">
                    {facts.map(([label, value]) => (
                      <span key={label}>
                        {label} <b>{value}</b>
                      </span>
                    ))}
                  </span>
                )}
              </div>
              <span className="badge run-badge">{runLabel(run)}</span>
              <span className="run-open">
                {run.status === "complete" ? "View results" : "Open run"}
                <ChevronRight size={18} />
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="subtle-empty">
          Your reconstruction history will appear here.
        </div>
      )}
    </section>
  );
}

export function PhotoCollection({
  scene,
  selected,
  onSelect,
  importActions,
}: {
  scene: Scene;
  selected: Set<string>;
  onSelect: (next: (previous: Set<string>) => Set<string>) => void;
  importActions: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const total = scene.images.length;
  const collapsible = total > PHOTO_PREVIEW;
  const shown =
    expanded || !collapsible
      ? scene.images
      : scene.images.slice(0, PHOTO_PREVIEW);
  const shownIds = new Set(shown.map((photo) => photo.id));
  const selectedHidden = scene.images.filter(
    (photo) => selected.has(photo.id) && !shownIds.has(photo.id),
  ).length;
  const toggle = collapsible && (
    <Button
      variant="outline"
      size="small"
      aria-expanded={expanded}
      aria-controls="photo-grid"
      onClick={() => setExpanded(!expanded)}
    >
      {expanded ? "Show fewer photos" : `Show all ${total} photos`}
    </Button>
  );
  return (
    <section className="scene-photos" aria-labelledby="photos-title">
      <div className="section-heading">
        <h2 id="photos-title">
          Photo collection <span className="count-chip">{total}</span>
        </h2>
        {total > 0 && <div className="button-row">{importActions}</div>}
      </div>
      {total ? (
        <>
          <div className="photo-toolbar">
            <p role="status">
              {selected.size} selected for the next run. Showing {shown.length}{" "}
              of {plural(total, "photo")}
              {selectedHidden > 0 &&
                `; ${selectedHidden} selected not shown here`}
              .
            </p>
            <div className="button-row">
              <Button
                variant="ghost"
                size="small"
                disabled={!selected.size}
                onClick={() => onSelect(() => new Set())}
              >
                Deselect all
              </Button>
              <Button
                variant="ghost"
                size="small"
                onClick={() =>
                  onSelect(() => new Set(scene.images.map((photo) => photo.id)))
                }
              >
                Select all
              </Button>
              {toggle}
            </div>
          </div>
          <div className="photo-grid" id="photo-grid">
            {shown.map((photo) => (
              <label
                className={cn(
                  "photo-tile",
                  selected.has(photo.id) && "photo-selected",
                )}
                key={photo.id}
                title={photo.name}
              >
                <img
                  loading="lazy"
                  src={`/api/scenes/${scene.id}/thumb/${photo.id}`}
                  alt={photo.name}
                />
                {!selected.has(photo.id) && (
                  <em aria-hidden="true">Excluded</em>
                )}
                <input
                  type="checkbox"
                  checked={selected.has(photo.id)}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    onSelect((previous) => {
                      const next = new Set(previous);
                      if (checked) next.add(photo.id);
                      else next.delete(photo.id);
                      return next;
                    });
                  }}
                />
                <span>{photo.name}</span>
              </label>
            ))}
          </div>
          {expanded && <div className="photo-footer">{toggle}</div>}
          <p className="small muted">
            Uncheck photos to exclude them. Imports are local copies; your
            originals are left alone.
          </p>
        </>
      ) : (
        <div className="empty-photos">
          <Image size={34} />
          <h3>Bring your photos together.</h3>
          <p>
            Around 80–200 sharp, overlapping photos make a useful first
            experiment. We import local copies and leave your originals alone.
          </p>
          <div className="button-row">{importActions}</div>
        </div>
      )}
    </section>
  );
}
