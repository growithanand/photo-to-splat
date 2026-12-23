# Photo to Splat

**Turn a set of overlapping photos into a 3D scene you can orbit, on your own computer.**

[![CI](https://github.com/growithanand/photo-to-splat/actions/workflows/ci.yml/badge.svg)](https://github.com/growithanand/photo-to-splat/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

Photo to Splat is a local web app for 3D Gaussian splatting. You import photos of
a still subject, and it works out where each photo was taken, trains a 3D model
from them, checks the model against photos it did not train on, and lets you
view and export the result. Everything runs on your machine, and your photos
never leave it.

![Animated orbit around the reconstructed figurine scene in the viewer, showing three small metal figurines on a wooden table.](docs/assets/demo/viewer-orbit-preview.gif)

[Watch the full 16 s orbit (MP4, higher quality)](docs/assets/demo/viewer-orbit.mp4)

*Viewer orbit around the reconstruction described below. The GIF is the first 6 s of
the orbit at 12 fps with a reduced colour palette. The video was assembled from viewer
frames captured one at a time after each camera step, not recorded in real time, so
the playback rate of either file does not represent viewer performance. The far
background was never photographed and appears smeared.*

## At a glance

- **Input:** 80–200 sharp, overlapping photos of a still subject.
- **Output:** a Gaussian splat scene you can view in the app and export as a PLY file.
- **Result shown here:** 131 photos reconstructed with all 131 cameras registered,
  scored on 11 held-out views (PSNR 27.17 dB). See [Results](#results).
- **Needs:** an NVIDIA GPU. Windows reaches it through WSL2, and Linux runs it
  directly. See [supported environments](#supported-environments).
- **What is original here:** the application around the reconstruction tools:
  checks, run records, recovery, safe deletion and evaluation. COLMAP, Nerfstudio
  and gsplat do the reconstruction itself, and this project does not reimplement
  their algorithms. See [engineering contributions](#engineering-contributions).

![Workflow: check the system, import photos, estimate cameras, train Gaussians, compare views, then explore and export.](docs/assets/workflow.svg)

The welcome page plays a [synthetic example](frontend/public/demo.mp4): a
procedural owl scene trained with Splatfacto and rendered frame by frame, with
provenance in [`demo.provenance.json`](frontend/public/demo.provenance.json).
Because the frames were rendered offline, its playback rate says nothing about
viewer speed.

## Results

The main evidence for the pipeline is one earlier reconstruction of the author's
indoor capture: 131 photos of three small metal figurines on a table. The full
photo set is not published. Three held-out views, with their renders, are shown below;
the [image provenance](docs/assets/demo/README.md) lists their origin.

| | |
|---|---|
| Cameras registered | 131 / 131 (1 model) |
| Sparse points | 88,647 |
| Reprojection error | 1.02 px mean (0.944 px median) |
| Gaussians | 370,319 |
| Exported PLY | 87.6 MiB |
| Held-out views | 11 |
| PSNR / SSIM / LPIPS | 27.17 dB / 0.881 / 0.210 |
| Settings | 30,000 steps, 1600 px maximum edge, exhaustive matching, automatic camera mode, seed 42 |
| Time | 30 min 42 s total, of which 21 min 32 s was training |

The run used the [tested system](docs/verification.md). Per-stage timings and the
source of each figure are in [verification](docs/verification.md#saved-reconstruction-131-photos).

Held-out photos (left) beside images rendered from the model at the same camera
poses (right). Views 1, 6 and 11 of the 11 were chosen before the results were
inspected, and the renders are unretouched.

![Held-out view 1: reference photo and model render.](docs/assets/demo/heldout-view-01.jpg)
![Held-out view 6: reference photo and model render.](docs/assets/demo/heldout-view-06.jpg)
![Held-out view 11: reference photo and model render.](docs/assets/demo/heldout-view-11.jpg)

The saved run as shown by the current interface, which reopened the saved
checkpoint without retraining:

![Completed run page with reference and rendered views, image quality scores and camera estimation statistics.](docs/assets/demo/completed-run-page.jpg)

How to read these numbers:

- They come from an earlier completed run. The run record does not store the
  application commit that produced it.
- The saved checkpoint was later reopened and rendered in the viewer of the current
  version. Nothing was retrained, re-estimated or re-evaluated.
- COLMAP estimated cameras from all 131 photos, including the 11 test photos. The
  metrics measure how well held-out photos are reproduced, not fully independent
  camera estimation. Test views lie between training views, and the scores include
  the background.
- PSNR, SSIM and LPIPS are whole-image averages. They do not measure dimensional
  accuracy or quality away from the captured viewpoints.

## How it works

```text
Import → immutable run → prepare → features → matches → cameras
                                                          ↓
Viewer ← export ← held-out renders ← Gaussian training ← conversion
```

| Stage | Tool | What the application adds |
|---|---|---|
| Prepare | Pillow | Orientation applied, working copies at a 1600 px maximum edge, per-image hashes |
| Features, matches | COLMAP | Runtime option detection, shared camera when size and focal metadata agree, guard against exhaustive matching above 500 photos |
| Cameras | COLMAP mapper | Largest model chosen; run stops unless at least 12 views and 70% of the selection register, with finite poses and a nonempty cloud |
| Convert | Nerfstudio `colmap_to_json` | Conventions converted once; every twelfth photo held out for testing, with a separate validation offset |
| Train | Splatfacto, gsplat | Step budget, seed and checkpoints recorded; latest checkpoint kept |
| Evaluate, export | `ns-eval`, `ns-export` | Held-out reference/render pairs, PSNR, SSIM, LPIPS, Gaussian PLY (not a mesh) |

A FastAPI process serves a React/TypeScript interface and runs the pipeline.
On Windows it reaches the GPU tools through WSL2; on Linux it runs them directly.
The dashboard never imports torch. COLMAP, the CUDA toolchain and the training
environment live in separate, locked environments. The [pipeline walkthrough](docs/pipeline.md)
maps each stage to its code and output files.

## Engineering contributions

- **Reproducible runs.** A run snapshots its photo selection, content hashes,
  settings, seed and runtime. Commands are recorded, and dependencies are locked.
  Resume checks the inputs and recorded versions again and refuses a mismatch.
- **Stage gates.** Registration ratio, pose validity and cloud size are checked
  before training, so a weak camera model fails early instead of after hours of GPU work.
- **Explicit evaluation split.** Held-out views are explicit lists, and the interface
  states that cameras were estimated from the full capture.
- **GPU verification.** Setup renders a Gaussian image and differentiates through it.
  The result is saved with an environment fingerprint and reused only while the
  detected GPU, driver and tool versions match.
- **Coordination.** One reconstruction, viewer, check or installation per workspace,
  enforced by a record lock and a compute lock, and tested with simultaneous
  requests from two app instances.
- **Process supervision and recovery.** Setup and GPU checks run under a supervisor
  that outlives the server. Recorded processes are identified by PID and creation
  time (and boot ID on Linux). A process is terminated only when that identity is
  verified, and an uninspectable one keeps the workspace reserved. A reconstruction
  worker that survives a crash is detected on restart. See
  [concurrency](docs/concurrency.md).
- **Careful deletion.** Scenes move to Trash first. Permanent deletion lists the
  scenes, requires typing `DELETE`, and refuses linked or redirected folders.
- **Local by default.** Commands are argument lists, never shell strings. Photos
  are copied into a private workspace, and checkpoints load through a narrow allowlist
  rather than disabling PyTorch's weights-only loading.

## Supported environments

| Requirement | Supported configuration |
|---|---|
| Operating system | Windows x86_64 with WSL2 Ubuntu 24.04+, or Linux x86_64 with glibc 2.39+ for training |
| CPU | x86-64-v3 or newer (AVX2/FMA), required by the pinned COLMAP packages |
| Graphics | NVIDIA CUDA GPU with a compatible driver |
| Python | 3.11–3.13 for the app (uv selects it); a separate pinned 3.11 for training |
| GPU memory | Depends on the scene; no minimum has been established |
| System memory | Plan for 16–32 GB; larger captures may need more |
| Storage | Roughly 15–30 GB for tools and caches, plus photos and per-run data |
| Internet | Needed for the initial tool download and first-use metric weights |

Training pins PyTorch 2.7.1 (CUDA 12.8), Nerfstudio 1.1.5, gsplat 1.4.0 and COLMAP
3.13.0 (CUDA 12.9). The complete workflow has been exercised on one system, a
Windows system with WSL2 Ubuntu 26.04 and a 24 GB NVIDIA GPU. AMD, Intel
integrated graphics, Apple Silicon, CPU-only training, native Windows GPU training
and multi-GPU use are unsupported. Photo import and review work without a training
GPU. Details: [setup](docs/setup.md#requirements-in-detail).

## Quick start

Install [uv](https://docs.astral.sh/uv/getting-started/installation/), then run
from the repository root (PowerShell on Windows, any shell on Linux):

```bash
uv sync --locked --no-dev
uv run --locked --no-dev photosplat ui
```

`./start.ps1` and `bash start.sh` run the same commands. Open
http://localhost:8765 if the browser does not open, and keep the terminal running.

The UI opens before any GPU tools are installed. To reconstruct:

1. On Windows, install [WSL2 Ubuntu](https://learn.microsoft.com/windows/wsl/install)
   and confirm `wsl -d Ubuntu -- nvidia-smi` shows your GPU. The app does not
   install WSL or the NVIDIA driver.
2. Open **Computer & setup**, review the requirements, and choose **Install missing
   tools**. This is a large one-time download.
3. Choose **Verify GPU execution**. The first run can compile kernels for several minutes.
4. Create a scene, import 80–200 sharp, overlapping photos of a still subject,
   and start a **Quick preview** (7,000 steps) or **Detailed run** (30,000 steps).

The [user guide](docs/user-guide.md) covers photo guidance, runs, recovery, the
workspace layout, settings and the command line. A Docker route that builds the
GPU image from source (60–100 GB of disk, no prebuilt image) is described in the
[Docker walkthrough](docs/docker.md). Problems: [troubleshooting](docs/troubleshooting.md).

## Testing and verification

Last checked 23 December 2026 at commit `138c278`, without CUDA:

| Check | Result |
|---|---|
| Backend tests | 118 passed on Linux/WSL; 112 passed, 6 Linux-only skipped on Windows |
| Frontend tests | 126 passed |
| Lint and type check | Ruff and TypeScript pass |
| GitHub Actions | Backend (Ubuntu, Windows), frontend and container build pass, including dependency audits |

Tests cover imports, hashing, orientation, concurrent requests, tampering, recovery,
Trash and process supervision, with real CPU child processes and temporary
workspaces. CPU CI cannot show GPU compatibility. The GPU test, the 131-photo
result above, and the Docker run were recorded on one system. The saved
checkpoint shown above was reopened and rendered, not retrained. Full record: [verification](docs/verification.md).

```bash
uv sync --locked
uv run pytest
cd frontend && pnpm install --frozen-lockfile && pnpm test && pnpm run build
```

The frontend builds into `src/photosplat/web`, which ships with the Python package.
Only developers who change the frontend need Node.js and pnpm.

## Known limitations

- One GPU system has been tested. Minimum VRAM and other GPUs or distributions are untested.
- A CUDA launch error occurred in a viewer render thread during one longer session on
  26 November 2026. Its cause is unresolved, and the short GPU test can pass without it.
- Coordination is per workspace, not a machine-wide GPU scheduler. Another workspace
  or an outside training command can still use the GPU.
- Process supervision is best effort. A crash between launching a reconstruction process
  and recording it can leave an untracked process. Descendants that outlive the recorded
  process are not tracked, and records from earlier versions identify only a PID. When
  a process cannot be inspected the app keeps the workspace reserved and asks you to
  resolve it instead of terminating anything.
- Training restarts from the latest checkpoint, so work since that save is lost.
- Exhaustive matching grows quadratically. Above 500 photos the app requires
  capture-ordered sequential matching; there is no vocabulary-tree retrieval.
- Output is a Gaussian scene for viewing near the captured viewpoints. It is not a
  mesh and carries no physical measurements. Reflective, transparent, moving or
  featureless subjects, and blurry or inconsistent captures, reconstruct poorly.
- Mixed cameras or lenses may need explicit calibration or grouping.
- Results can differ across hardware, drivers and compilers even with locked inputs.

## Documentation, licence and acknowledgements

[User guide](docs/user-guide.md) · [Setup](docs/setup.md) · [Pipeline](docs/pipeline.md) ·
[Concurrency](docs/concurrency.md) · [Trash and storage](docs/trash.md) ·
[Interface checks](docs/usability.md) · [Docker](docs/docker.md) ·
[Troubleshooting](docs/troubleshooting.md) · [Verification](docs/verification.md)

Application source code is released under the [MIT licence](LICENSE). The original
demonstration images and video are all rights reserved, with no reuse licence granted;
see their [provenance](docs/assets/demo/README.md). Dependencies keep their own
licences. The repository excludes the full photo set, workspaces, large checkpoints
and exports; review local paths and photo names in manifests before sharing them.

Photo to Splat relies on these projects and does not claim their work:
[COLMAP](https://colmap.github.io/) for structure from motion,
[Nerfstudio](https://docs.nerf.studio/) and its
[Splatfacto](https://docs.nerf.studio/nerfology/methods/splat.html) method,
[gsplat](https://github.com/nerfstudio-project/gsplat) for Gaussian rasterization,
[PyTorch](https://pytorch.org/), and [uv](https://docs.astral.sh/uv/) for locking
and environments.
