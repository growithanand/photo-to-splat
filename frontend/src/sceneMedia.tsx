import { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import { api, type Run, type Scene } from "./api";
import { runPhase } from "./runState";

export const thumbUrl = (scene: Scene, index: number) =>
  `/api/scenes/${scene.id}/thumb/${scene.images[index].id}`;

/** The first saved comparison image of a completed run, if it has one. */
function useRender(runId?: string) {
  const [found, setFound] = useState<{ run: string; file: string } | null>(
    null,
  );
  useEffect(() => {
    if (!runId) return;
    let live = true;
    api(`/runs/${runId}`)
      .then((run) => {
        const file = run?.renders?.[0];
        if (live && file) setFound({ run: runId, file });
      })
      // The photo preview stays in place when the run cannot be read.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [runId]);
  return found && found.run === runId
    ? `/api/runs/${runId}/render/${found.file}`
    : null;
}

function Photo({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? (
    <FolderOpen size={32} aria-hidden="true" />
  ) : (
    <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
  );
}

/**
 * The rendered view from a completed run, otherwise the scene's own photos.
 * Images are never cropped or stretched.
 */
export function ScenePreview({
  scene,
  completed,
  photos = 1,
}: {
  scene: Scene;
  completed?: Run;
  photos?: number;
}) {
  const render = useRender(completed?.id);
  const [ratio, setRatio] = useState(0);
  const [broken, setBroken] = useState("");
  if (render && render !== broken)
    return (
      <div className="preview-frame">
        {/* The file holds the reference and the render side by side. */}
        <div
          className={ratio >= 4 / 3 ? "render-crop wide" : "render-crop"}
          style={ratio ? { aspectRatio: ratio } : { visibility: "hidden" }}
        >
          <img
            src={render}
            alt={`Rendered view of ${scene.name}`}
            onLoad={({ currentTarget: image }) => {
              if (image.naturalHeight)
                setRatio(image.naturalWidth / 2 / image.naturalHeight);
            }}
            onError={() => setBroken(render)}
          />
        </div>
        <span className="preview-kind">Rendered view</span>
      </div>
    );
  const count = Math.min(photos, scene.images.length);
  return (
    <div className={`preview-frame${count > 1 ? " preview-mosaic" : ""}`}>
      {!count ? (
        <FolderOpen size={32} aria-hidden="true" />
      ) : (
        scene.images
          .slice(0, count)
          .map((image, index) => (
            <Photo key={image.id} src={thumbUrl(scene, index)} />
          ))
      )}
    </div>
  );
}

export function statusTone(run?: Run) {
  if (!run) return "badge-neutral";
  const phase = runPhase(run);
  if (phase === "complete") return "badge-green";
  if (phase === "failed") return "badge-red";
  if (["interrupted", "stopped", "waiting"].includes(phase))
    return "badge-amber";
  return ["running", "stopping", "queued"].includes(phase)
    ? "badge-accent"
    : "badge-neutral";
}
