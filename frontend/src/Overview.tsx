import { type ReactNode } from "react";
import { CheckCircle2, ChevronRight, Film, Plus } from "lucide-react";
import { type Run, type Scene } from "./api";
import { runLink, sceneLink } from "./navigation";
import { plural } from "./labels";
import { Button, cn } from "./components/ui";
import { active, runLabel, SceneCard } from "./SceneLibrary";
import { ScenePreview, statusTone, thumbUrl } from "./sceneMedia";

const day = (value: string) => new Date(value).toLocaleDateString();
const settings = (run: Run) =>
  `${run.settings.steps.toLocaleString()} steps · ${run.settings.max_size}px`;

export function Overview({
  scenes,
  runs,
  trashed,
  ready,
  gpu,
  manage,
  blocked,
  create,
  demo,
  readiness,
}: {
  scenes: Scene[];
  runs: Run[];
  trashed: number;
  ready: boolean;
  gpu?: { detail?: string };
  manage: (scene: Scene, mode: "rename" | "delete") => void;
  blocked: (scene: Scene) => string;
  create: () => void;
  demo: ReactNode;
  readiness: ReactNode;
}) {
  if (!scenes.length)
    return (
      <>
        <div className="page-heading">
          <h1>Overview</h1>
        </div>
        <section className="start-panel" aria-label="Getting started">
          <div>
            <h2>Start with a set of photos.</h2>
            <p>
              Photograph one object or place from overlapping viewpoints. Your
              photos and results stay on this system.
            </p>
            <Button onClick={create}>
              <Plus size={17} />
              Create your first scene
            </Button>
            <ol className="start-steps">
              <li>Import your photos.</li>
              <li>Estimate the cameras and train the Gaussians.</li>
              <li>Compare views, open the viewer and save a PLY.</li>
            </ol>
            {trashed > 0 && (
              <a className="text-link" href="#/trash">
                {plural(trashed, "scene")} in Trash
              </a>
            )}
          </div>
          <div className="hero-media">
            <div className="preview-label">
              <span>Example scene</span>
              <span>360° orbit</span>
            </div>
            {demo}
            <div className="demo-caption">
              <span>
                <Film size={14} />
                Trained Gaussian scene
              </span>
              <small>Synthetic example · prerecorded orbit</small>
            </div>
          </div>
        </section>
        {readiness}
      </>
    );

  // Runs arrive newest first. Work in progress comes before anything else.
  const lead = runs.find(active) || runs[0];
  const featured = scenes.find((s) => s.id === lead?.scene_id) || scenes[0];
  const own = runs.filter((r) => r.scene_id === featured.id);
  const latest = own[0];
  const completed = own.find((r) => r.status === "complete");
  const running = own.find(active);
  const action = running
    ? { label: "View progress", href: runLink(featured.id, running.id) }
    : completed
      ? { label: "View results", href: runLink(featured.id, completed.id) }
      : latest
        ? { label: "Review run", href: runLink(featured.id, latest.id) }
        : {
            label: featured.images.length
              ? "Set up a reconstruction"
              : "Add photos",
            href: sceneLink(featured.id),
          };
  const touched = (scene: Scene) => {
    const run = runs.find((r) => r.scene_id === scene.id);
    return run && run.created > scene.created ? run.created : scene.created;
  };
  const others = scenes
    .filter((s) => s.id !== featured.id)
    .sort((a, b) => touched(b).localeCompare(touched(a)))
    .slice(0, 4);

  return (
    <>
      <div className="page-bar">
        <div className="page-heading">
          <h1>Overview</h1>
          <p>
            {plural(scenes.length, "scene")} · {plural(runs.length, "run")}
          </p>
        </div>
        <Button onClick={create}>
          <Plus size={16} />
          New scene
        </Button>
      </div>

      <section className="featured" aria-labelledby="featured-title">
        <ScenePreview scene={featured} completed={completed} photos={4} />
        <div className="featured-info">
          <h2 id="featured-title">{featured.name}</h2>
          <p className="muted">
            {plural(featured.images.length, "photo")} ·{" "}
            {plural(own.length, "run")} · Created {day(featured.created)}
          </p>
          {latest && (
            <p className="featured-state">
              <span className={cn("badge", statusTone(latest))}>
                {runLabel(latest)}
              </span>
              <span>
                Latest run: {settings(latest)}, {day(latest.created)}
              </span>
            </p>
          )}
          <div className="button-row">
            <a className="button button-primary" href={action.href}>
              {action.label}
            </a>
            <a
              className="button button-ghost"
              href={sceneLink(featured.id)}
              aria-label={`Open ${featured.name}`}
            >
              Open scene
            </a>
          </div>
          {completed && featured.images.length > 0 && (
            <div className="photo-strip" aria-label="Source photos">
              {featured.images.slice(0, 4).map((image, index) => (
                <img
                  key={image.id}
                  src={thumbUrl(featured, index)}
                  alt=""
                  loading="lazy"
                />
              ))}
              {featured.images.length > 4 && (
                <span>+{(featured.images.length - 4).toLocaleString()}</span>
              )}
            </div>
          )}
        </div>
      </section>

      <div className={cn("overview-columns", runs.length < 2 && "single")}>
        {runs.length > 1 && (
          <section aria-labelledby="activity-title">
            <h2 id="activity-title">Recent runs</h2>
            <ul className="activity-list">
              {runs.slice(0, 5).map((run) => (
                <li key={run.id}>
                  <a href={runLink(run.scene_id, run.id)}>
                    <span className="activity-name">
                      <strong>{run.scene_name}</strong>
                      <small>
                        {settings(run)} · {day(run.created)}
                      </small>
                    </span>
                    <span className={cn("badge", statusTone(run))}>
                      {runLabel(run)}
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <aside aria-label="System">
          {ready ? (
            <div className="system-strip">
              <CheckCircle2 size={18} className="green" aria-hidden="true" />
              <div>
                <strong>Your system is ready.</strong>
                {gpu?.detail && (
                  <small>
                    {gpu.detail.split(",")[0].replace(/^NVIDIA /, "")}
                  </small>
                )}
              </div>
              <p>
                <a className="text-link" href="#/hardware">
                  View all system checks
                </a>
                <a className="text-link" href="#/storage">
                  Storage
                </a>
              </p>
            </div>
          ) : (
            readiness
          )}
        </aside>
      </div>

      {others.length > 0 && (
        <section className="recent-scenes" aria-labelledby="recent-title">
          <div className="section-heading">
            <h2 id="recent-title">Other recent scenes</h2>
            <a className="text-link" href="#/scenes">
              All {plural(scenes.length, "scene")}
            </a>
          </div>
          <div className="scene-grid">
            {others.map((scene) => (
              <SceneCard
                key={scene.id}
                scene={scene}
                runs={runs}
                manage={manage}
                reason={blocked(scene)}
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
