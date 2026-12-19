const APP = "Photo to Splat";

// The order and tool of each step follow pipeline.py and engine.py.
const STEPS = [
  {
    title: "Source photographs",
    by: APP,
    text: "Imports JPEG, PNG, TIFF or WebP files and keeps unchanged copies, identified by content hash. Each run records which photos and settings it used.",
  },
  {
    title: "Image preprocessing",
    by: APP,
    text: "Applies camera orientation and writes working copies no larger than the chosen edge size. The originals are not edited.",
  },
  {
    title: "Feature extraction and matching",
    by: "COLMAP",
    text: "Finds distinctive points in each photo and matches them between photos: every pair, or neighbours in capture order.",
  },
  {
    title: "Camera pose estimation",
    by: "COLMAP",
    text: "Estimates calibration, camera positions and sparse 3D points. Photo to Splat then stops the run if too few cameras registered, and converts the result with Nerfstudio.",
  },
  {
    title: "Gaussian Splatting optimization",
    by: "Nerfstudio Splatfacto",
    text: "Adjusts many soft, colored 3D ellipsoids until their renders resemble the training photos.",
  },
  {
    title: "Evaluation",
    by: "Nerfstudio",
    text: "Renders views held out from training and reports PSNR, SSIM and LPIPS. Photo to Splat chooses the held-out photos; camera estimation still uses them.",
  },
  {
    title: "Visualization and export",
    by: "Nerfstudio",
    text: "Exports a Gaussian splat PLY file, and opens the scene in an interactive viewer when you ask.",
  },
];

export function Help() {
  return (
    <>
      <div className="page-heading">
        <h1>How it works</h1>
        <p>
          Photo to Splat runs the steps in order, saves their results and shows
          their logs. COLMAP and Nerfstudio provide the reconstruction
          algorithms.
        </p>
      </div>
      <div className="help-page">
        <section aria-labelledby="pipeline-title">
          <h2 id="pipeline-title">From photos to a scene</h2>
          <ol className="help-pipeline">
            {STEPS.map((step) => (
              <li key={step.title}>
                <h3>{step.title}</h3>
                <span className={step.by === APP ? "help-by app" : "help-by"}>
                  <span className="sr-only">Done by </span>
                  {step.by}
                </span>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          <p className="small muted">
            Before preprocessing, each run does a short render and gradient test
            to confirm the GPU tools work. This needs an NVIDIA CUDA GPU on
            Linux, or Windows through WSL2.
          </p>
        </section>
        <div className="help-notes">
          <section>
            <h2>Capture with overlap</h2>
            <p>
              Move the camera around a stationary scene. Keep the lens and
              lighting consistent. Start with 80–200 sharp photos from several
              heights. Glass, mirrors, moving subjects and missing coverage are
              harder.
            </p>
          </section>
          <section>
            <h2>Runs and resuming</h2>
            <p>
              Resuming a run keeps its completed stages. Changing settings means
              making a new run.
            </p>
          </section>
          <section>
            <h2>Practical limits</h2>
            <p>
              The result is an appearance model, not a CAD mesh. World scale is
              arbitrary without measurement references, so it cannot be used to
              measure sizes. Hidden surfaces cannot be reliably recovered. GPU
              versions can cause small numerical differences even with the same
              seed.
            </p>
          </section>
          <section>
            <h2>Viewer resolution</h2>
            <p>
              The preview starts at 1600px. Lowering it makes navigation
              lighter; raising it cannot restore detail the model did not learn.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
