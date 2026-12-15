import { useState, type CSSProperties, type ReactNode } from "react";

const UNAVAILABLE = "Not available";

function number(value: unknown, format: (value: number) => string) {
  return typeof value === "number" && Number.isFinite(value)
    ? format(value)
    : null;
}

function metrics(run: any) {
  const results = run.metrics?.results;
  const cameras = run.camera_report;
  const count = (value: number) => value.toLocaleString();
  const registered = number(cameras?.registered, count);
  const source = number(cameras?.source_count, count);
  return [
    {
      label: "PSNR",
      value: number(results?.psnr, (value) => `${value.toFixed(2)} dB`),
      hint: "Pixel accuracy. Higher is better.",
    },
    {
      label: "SSIM",
      value: number(results?.ssim, (value) => value.toFixed(3)),
      hint: "Structural similarity. Higher is better; 1 is identical.",
    },
    {
      label: "LPIPS",
      value: number(results?.lpips, (value) => value.toFixed(3)),
      hint: "Perceptual difference. Lower is better; 0 is identical.",
    },
    {
      label: "Cameras registered",
      value: registered && source ? `${registered}/${source}` : null,
      hint: "Photos with a recovered camera pose.",
    },
    {
      label: "Sparse 3D points",
      value: number(cameras?.points, count),
      hint: "Triangulated during camera estimation.",
    },
    {
      label: "Reprojection error",
      value: number(
        cameras?.mean_reprojection_error,
        (value) => `${value.toFixed(2)} px`,
      ),
      hint: "Mean camera fit error. Lower is better.",
    },
  ];
}

export function CompletedResults({
  id,
  run,
  status,
  actions,
  view,
  onViewChange,
}: {
  id: string;
  run: any;
  status: string;
  actions: ReactNode;
  view: number;
  onViewChange: (view: number) => void;
}) {
  // Each render file holds the reference and the rendered view side by side.
  const [ratio, setRatio] = useState(1.5);
  const renders: string[] = run.renders || [];
  const index = view < renders.length ? view : 0;
  return (
    <div className="run-results">
      <header className="run-header">
        <div>
          <div className="run-status">
            <span className="eyebrow">RECONSTRUCTION RUN</span>
            <span className="badge badge-green">{status}</span>
          </div>
          <h1>{run.scene_name}</h1>
          <p>
            {run.images.length} selected photos ·{" "}
            {run.settings.steps.toLocaleString()} training steps ·{" "}
            {run.settings.max_size}px working edge
          </p>
        </div>
        {actions}
      </header>
      <dl className="card run-metrics" aria-label="Reconstruction metrics">
        {metrics(run).map(({ label, value, hint }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={value ? "run-metric-value" : "run-metric-missing"}>
              {value || UNAVAILABLE}
            </dd>
            <dd className="run-metric-hint">{hint}</dd>
          </div>
        ))}
      </dl>
      <section className="run-comparison" aria-labelledby="comparison-title">
        <div className="section-heading">
          <h2 id="comparison-title">Reference and rendered views</h2>
          {renders.length > 0 && (
            <div className="run-view-controls">
              <a
                className="text-link"
                href={`/api/runs/${id}/render/${renders[index]}`}
                target="_blank"
                rel="noreferrer"
              >
                Open full size
              </a>
              <select
                aria-label="Comparison viewpoint"
                value={index}
                onChange={(event) => onViewChange(+event.target.value)}
              >
                {renders.map((name, i) => (
                  <option key={name} value={i}>
                    View {i + 1} of {renders.length}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {renders.length > 0 ? (
          <>
            <div
              className="comparison-pair"
              style={{ "--pair-ratio": ratio } as CSSProperties}
            >
              {["Reference", "Rendered"].map((label) => (
                <figure key={label}>
                  <figcaption>{label}</figcaption>
                  <div className="comparison-crop">
                    <img
                      src={`/api/runs/${id}/render/${renders[index]}`}
                      alt={`${label} view ${index + 1}`}
                      onLoad={({ currentTarget: image }) => {
                        if (image.naturalWidth && image.naturalHeight)
                          setRatio(image.naturalWidth / image.naturalHeight);
                      }}
                    />
                  </div>
                </figure>
              ))}
            </div>
            <p className="small muted run-comparison-note">
              Held-out photos were excluded from photometric training; camera
              estimation uses the full capture. Metrics cover the whole image
              and measure appearance near captured viewpoints, not dimensional
              accuracy or unseen geometry.
            </p>
          </>
        ) : (
          <div className="subtle-empty">
            No comparison images are available for this run.
          </div>
        )}
        <p className="small muted run-comparison-note">
          The GPU viewer opens after queued work finishes, at a 1600px preview.
          The PLY is a Gaussian splat representation; mesh extraction and
          physical measurements are outside this version.
        </p>
      </section>
    </div>
  );
}
