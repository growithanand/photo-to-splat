import React, { useState } from "react";
import {
  FolderOpen,
  Image,
  Pencil,
  Plus,
  Search,
  Trash2,
  Undo2,
} from "lucide-react";
import { type Scene, type Run } from "./api";
import { runLink, sceneLink } from "./navigation";
import { Button, cn } from "./components/ui";
import { plural } from "./labels";
import { runPhase } from "./runState";
import { ScenePreview, statusTone } from "./sceneMedia";

export const active = (run: Run) => ["queued", "running"].includes(run.status);
export const statusLabel: Record<string, string> = {
  complete: "Ready to explore",
  queued: "In the queue",
  running: "Reconstructing",
  failed: "Failed",
  interrupted: "Interrupted",
  cancelled: "Cancelled",
};
// A requested stop ends as "interrupted" with the request still recorded.
// Whether a run can be resumed is left to its own page, which asks the backend.
export const runLabel = (run: Run) =>
  runPhase(run) === "stopped" ? "Stopped by you" : statusLabel[run.status];

export function SceneCard({
  scene,
  runs,
  manage,
  reason,
}: {
  scene: Scene;
  runs: Run[];
  manage: (scene: Scene, mode: "rename" | "delete") => void;
  reason: string;
}) {
  // Runs arrive newest first.
  const own = runs.filter((r) => r.scene_id === scene.id);
  const latest = own[0];
  const completed = own.find((r) => r.status === "complete");
  return (
    <article className="scene-card" aria-label={scene.name}>
      <a
        className="scene-open"
        href={sceneLink(scene.id)}
        aria-label={`Open ${scene.name}`}
      >
        <ScenePreview scene={scene} completed={completed} />
        <div className="scene-card-body">
          <h3>{scene.name}</h3>
          <p>
            {plural(scene.images.length, "photo")} · {plural(own.length, "run")}
          </p>
          <span className={cn("badge", statusTone(latest))}>
            {latest
              ? runLabel(latest)
              : scene.images.length
                ? "Not reconstructed yet"
                : "Needs photos"}
          </span>
        </div>
      </a>
      <div className="scene-actions">
        {completed && (
          <a
            className="button button-outline button-small"
            href={runLink(scene.id, completed.id)}
            aria-label={`View results for ${scene.name}`}
          >
            View results
          </a>
        )}
        <Button
          variant="ghost"
          size="small"
          className="icon-action"
          aria-label={`Rename ${scene.name}`}
          title="Rename"
          onClick={() => manage(scene, "rename")}
        >
          <Pencil size={16} />
        </Button>
        <Button
          variant="ghost"
          size="small"
          className="icon-action delete-action"
          disabled={!!reason}
          aria-label={`Delete ${scene.name}`}
          aria-describedby={reason ? `blocked-${scene.id}` : undefined}
          title="Move to Trash"
          onClick={() => manage(scene, "delete")}
        >
          <Trash2 size={16} />
        </Button>
      </div>
      {reason && (
        <p className="scene-action-hint" id={`blocked-${scene.id}`}>
          {reason}
        </p>
      )}
    </article>
  );
}

export function SceneLibrary({
  scenes,
  runs,
  create,
  manage,
  blocked,
  showTrash,
}: {
  scenes: Scene[];
  runs: Run[];
  create: () => void;
  manage: (scene: Scene, mode: "rename" | "delete") => void;
  blocked: (scene: Scene) => string;
  showTrash: () => void;
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const visible = scenes
    .filter((s) =>
      s.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : b.created.localeCompare(a.created),
    );
  return (
    <section className="library" aria-label="Scene collection">
      <div className="collection-toolbar">
        {!!scenes.length && (
          <>
            <label className="search-field">
              <Search size={18} />
              <input
                type="search"
                aria-label="Search scenes"
                placeholder="Search your scenes"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label className="sort-field">
              Sort by{" "}
              <select
                aria-label="Sort scenes"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="newest">Newest first</option>
                <option value="name">Scene name</option>
              </select>
            </label>
            <span className="result-count" role="status">
              {search.trim()
                ? `${visible.length} of ${plural(scenes.length, "scene")}`
                : plural(scenes.length, "scene")}
            </span>
          </>
        )}
        <Button variant="ghost" size="small" onClick={showTrash}>
          <Trash2 size={16} />
          Trash
        </Button>
      </div>
      {!scenes.length ? (
        <div className="empty-library">
          <Image size={28} aria-hidden="true" />
          <div>
            <h3>No scenes yet</h3>
            <p>
              Create a scene to import photos, or restore an earlier scene from
              Trash.
            </p>
          </div>
          <Button variant="outline" onClick={create}>
            Create a scene
          </Button>
        </div>
      ) : !visible.length ? (
        <div className="subtle-empty" role="status">
          <h3>No scenes match “{search}”.</h3>
          <p>Try another name or clear the search.</p>
          <Button variant="ghost" onClick={() => setSearch("")}>
            Clear search
          </Button>
        </div>
      ) : (
        <div className="scene-grid">
          {visible.map((scene) => (
            <SceneCard
              key={scene.id}
              scene={scene}
              runs={runs}
              manage={manage}
              reason={blocked(scene)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function TrashView({
  scenes,
  restore,
  pending,
  purge,
  blocked,
}: {
  scenes: Scene[];
  restore: (scene: Scene) => void;
  pending: boolean;
  purge: (scenes: Scene[]) => void;
  blocked: string;
}) {
  return (
    <section className="trash-panel" aria-label="Deleted scenes">
      {blocked && <p className="inline-error">{blocked}</p>}
      {!scenes.length ? (
        <div className="empty-library">
          <Trash2 size={32} />
          <div>
            <h2>Trash is empty.</h2>
            <p>Deleted scenes appear here so you can restore them.</p>
          </div>
          <a className="button button-outline" href="#/scenes">
            Go to my scenes
          </a>
        </div>
      ) : (
        <>
          <h2>{plural(scenes.length, "scene")} in Trash</h2>
          <p className="muted">
            Their imported photos, run history and results are kept, and still
            use disk space.
          </p>
          <ul className="trash-list">
            {scenes.map((scene) => (
              <li key={scene.id}>
                <FolderOpen size={24} aria-hidden="true" />
                <div>
                  <h3>{scene.name}</h3>
                  <p>
                    {plural(scene.images.length, "photo")} · Deleted{" "}
                    {new Date(scene.deleted_at!).toLocaleString()}
                  </p>
                  {scene.purging && (
                    <p className="purge-error" role="status">
                      Deletion incomplete.{" "}
                      {scene.purge_error ||
                        "Retry deletion to remove the remaining files."}
                    </p>
                  )}
                </div>
                <div className="trash-actions">
                  <Button
                    variant="outline"
                    className="restore-action"
                    disabled={pending || scene.purging}
                    onClick={() => restore(scene)}
                    aria-label={`Restore ${scene.name}`}
                  >
                    <Undo2 size={16} />
                    Restore
                  </Button>
                  <Button
                    variant="ghost"
                    className="delete-action"
                    disabled={pending || !!blocked}
                    aria-label={`Delete ${scene.name} permanently`}
                    onClick={() => purge([scene])}
                  >
                    <Trash2 size={16} />
                    {scene.purging ? "Retry deletion" : "Delete permanently"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="trash-danger">
        <p>
          Emptying Trash permanently removes every scene in it, with its files.
          This cannot be undone.
        </p>
        <Button
          variant="outline"
          className="empty-trash"
          disabled={pending || !scenes.length || !!blocked}
          onClick={() => purge([...scenes])}
        >
          <Trash2 size={16} />
          Empty Trash
        </Button>
      </div>
    </section>
  );
}
