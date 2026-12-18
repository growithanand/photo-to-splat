import { useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import { api, type Run, type Scene } from "./api";
import { runPhase } from "./runState";

export const thumbUrl = (scene: Scene, index: number) =>
  `/api/scenes/${scene.id}/thumb/${scene.images[index].id}`;

/** A completed run's saved detail, or null until it has been read. */
export function useRunDetail(runId?: string) {
  const [found, setFound] = useState<{ id: string; detail: any } | null>(null);
  useEffect(() => {
    if (!runId) return;
    let live = true;
    api(`/runs/${runId}`)
      .then((detail) => {
        if (live && detail) setFound({ id: runId, detail });
      })
      // Photos and the run's own record stay in place when this cannot be read.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [runId]);
  return found && found.id === runId ? found.detail : null;
}

export const renderUrl = (runId?: string, detail?: any) =>
  runId && detail?.renders?.[0]
    ? `/api/runs/${runId}/render/${detail.renders[0]}`
    : null;

/** The rendered half of a saved comparison image, without cropping it. */
export function RenderCrop({
  src,
  alt,
  onError,
}: {
  src: string;
  alt: string;
  onError: () => void;
}) {
  const [ratio, setRatio] = useState(0);
  return (
    // The file holds the reference and the render side by side.
    <span
      className={ratio >= 4 / 3 ? "render-crop wide" : "render-crop"}
      style={ratio ? { aspectRatio: ratio } : { visibility: "hidden" }}
    >
      <img
        src={src}
        alt={alt}
        onLoad={({ currentTarget: image }) => {
          if (image.naturalHeight)
            setRatio(image.naturalWidth / 2 / image.naturalHeight);
        }}
        onError={onError}
      />
    </span>
  );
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
  const detail = useRunDetail(completed?.id);
  const render = renderUrl(completed?.id, detail);
  const [broken, setBroken] = useState("");
  if (render && render !== broken)
    return (
      <div className="preview-frame">
        <RenderCrop
          src={render}
          alt={`Rendered view of ${scene.name}`}
          onError={() => setBroken(render)}
        />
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
