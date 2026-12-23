# Verification

The application tests run in [GitHub Actions](https://github.com/growithanand/photo-to-splat/actions/workflows/ci.yml).
GPU checks and reconstruction results were recorded separately on the system below.

## Automated checks

| Check | Result |
|---|---|
| Backend tests | 118 passing on Linux/WSL; 112 passing and 6 Linux-only tests skipped on Windows (checked 23 December 2026 at commit `138c278`) |
| Frontend tests | 126 passing |
| TypeScript and frontend build | Passing |
| Python lint | Passing |
| GitHub Actions | Backend (Ubuntu and Windows), frontend and container-build jobs pass for `138c278` |
| Wheel and source distribution | Built with the UI and runtime locks; local workspace files excluded |
| Dependency advisory scans | Frontend lockfile: no known findings (checked 22 December 2026). App environment: one open Pillow advisory, GHSA-rr9w-vmjp-9cg9, patched upstream in 13.1.0 but not yet on PyPI; see "Known limits" |
| Container delivery | UI/import/restart checks, GPU execution, and photo-to-export reconstruction pass; details below |

The tests cover photo imports, duplicate detection, input hashes, run recovery,
workspace changes, concurrent requests, viewer controls, Trash, and setup state.
Process tests use real CPU children to exercise shutdown, supervisor failure,
restart discovery, the reservation handoff, timeout cleanup, and durable GPU test
results. Further tests cover a reconstruction worker that outlives the app, a
recorded process that cannot be inspected, and PID reuse; they launch no GPU work. Fake native tools exercise package reconciliation and failed post-repair
probes without installing CUDA. Recovery tests cover damaged records, natural
capture ordering, and palette/RGBA transparency. Wheel smoke tests run from
outside the checkout. The advisory checks above do not cover the optional GPU
environment or establish that no undisclosed vulnerabilities exist.
Browser checks covered desktop and narrow layouts, folder/file selection,
navigation, and confirmation dialogs. The dark interface was checked at 390px
and desktop widths, including setup maintenance fields, empty Trash, scene
controls, and a saved run. Public interface captures use an empty workspace and
the included synthetic demo.

## Tested GPU environment

| Component | Configuration |
|---|---|
| Host | Windows with WSL2 Ubuntu 26.04 |
| GPU | NVIDIA GeForce RTX 5090 Laptop GPU, 24 GB |
| Training Python | 3.11.18 |
| PyTorch | 2.7.1+cu128 |
| CUDA toolkit | 12.8 |
| Nerfstudio / gsplat | 1.1.5 / 1.4.0 |
| COLMAP | 3.13.0, CUDA 12.9 build |

The managed environment rendered a Gaussian image and backpropagated through it.
It also loaded a saved reconstruction in the interactive viewer at the 1600px
preview setting. Rechecking tools and restarting the app preserved the saved
GPU test when the environment fingerprint matched. A repeated install request
returned `already_installed` without launching the installer.

## Reconstruction check

A private 27-photo capture completed all nine pipeline stages using an existing
compatible environment. The fresh managed installation was checked separately
with the GPU test and checkpoint loading described above.

| Measurement | Result |
|---|---|
| Registered cameras | 27 / 27 |
| Sparse points | 3,983 |
| Training budget | 1,200 steps at an 800px image edge |
| Train / validation / test split | 22 / 2 / 3 photos |
| Gaussian PLY export | 6.1 MiB |
| Held-out PSNR | 19.29 |
| Held-out SSIM | 0.720 |
| Held-out LPIPS | 0.425 |

This was a short integration run. The app's Quick preview preset uses 7,000
steps. Metrics cover the whole image, including the background. COLMAP uses the
full capture for camera estimation; held-out images are excluded from appearance
training, not from the camera solution.

Recovery was checked after failed camera-tool detection and an interrupted setup.
Those checks led to fixes for COLMAP help printed to stderr, compiler exports
during package builds, and selection of an incomplete CUDA toolkit.

## Saved reconstruction: 131 photos

An earlier completed run (26 November 2026) is the main result shown in the
README. Its figures below come from the run's `record.json`, `camera-report.json`,
`metrics.json`, stage logs and exported PLY.

| Measurement | Result |
|---|---|
| Photos / registered cameras / models | 131 / 131 / 1 |
| Sparse points | 88,647 |
| Reprojection error | 1.02 px mean, 0.944 px median |
| Mean track length | 8.77 (median 5) |
| Settings | 30,000 steps, 1600 px maximum edge, exhaustive matching, automatic camera mode, seed 42 |
| Train / validation / test split | 109 / 11 / 11 photos |
| Gaussians / PLY export | 370,319 / 87.6 MiB (91,840,705 bytes) |
| Held-out PSNR / SSIM / LPIPS | 27.17 dB / 0.881 / 0.210 (11 test views) |
| Total time | 30 min 42 s |
| Camera estimation | 7 min 36 s (features 35 s, matching 80 s, mapper 5 min 41 s) |
| Training | 21 min 32 s |

Provenance and limits:

- The run record does not store the application commit that produced it. The
  results are the saved output of that run.
- On 20 December 2026 the saved checkpoint was copied to an isolated workspace,
  opened in the viewer of commit `a218fe4` and rendered on the GPU system above.
  No training, COLMAP, evaluation or export was repeated, and the original
  workspace was hashed before and after to confirm that it was unchanged.
- COLMAP used all 131 photos for camera estimation. The metrics measure how well
  held-out photos are reproduced, not fully independent camera estimation. Test
  views sit between training views and the metrics include the background.
- The full photo set is not in this repository. Three held-out views and their
  renders are published as README images; see [image provenance](assets/demo/README.md).
- Demonstration frames from the viewer were captured one at a time after each
  camera step, then encoded. Their playback rate says nothing about the viewer's
  frame rate.

## Container verification

The Docker route was checked on 27 November 2026 using Docker Desktop 29.8.2,
Compose 5.6.0, and the GPU above. The image uses Ubuntu 24.04 and the same locked
training tools. It runs as UID/GID 10001 with a read-only root filesystem.

Checks covered a first-use gsplat compilation and render/gradient test, PyTorch's
training compiler, browser photo imports, and scene/GPU-test persistence after
container replacement. Compilation caches use the writable `/cache` volume.

A separate 27-photo capture completed all nine stages through Compose:

| Measurement | Container result |
|---|---|
| Registered cameras / sparse points | 26 / 27 cameras; 3,525 points |
| Training budget | 1,200 steps at an 800px image edge |
| Train / validation / test split | 21 / 2 / 3 photos |
| Gaussian PLY export | 5.7 MiB |
| Held-out PSNR / SSIM / LPIPS | 20.10 / 0.726 / 0.436 |

The saved checkpoint rendered in the browser at the 1600px preview setting
through a remapped host viewer port. This was a short viewer check on the same
GPU system; it does not resolve the longer-session limitation below.

## Known limits

- The complete workflow has been exercised on one GPU system. Minimum VRAM and
  compatibility with other GPU models or Linux distributions have not been established.
- A CUDA launch error occurred in a viewer render thread during follow-up use on
  26 November 2026. Its cause is unresolved. The small GPU test can pass while a
  longer viewer session still fails; keep the viewer log when reporting this.
- Process supervision is best effort. A recorded process is identified by its
  PID and creation time (plus the boot ID on Linux), and the app terminates a
  process only when that identity is verified. If the process cannot be inspected
  the app keeps the workspace reserved and refuses automatic termination; the user
  must resolve it. A crash between launching a reconstruction process and recording
  it can leave an untracked process. Descendants that outlive the recorded process
  are not tracked, and records written by earlier versions identify only a PID.
- **Open advisory: Pillow GHSA-rr9w-vmjp-9cg9** (published 21 December 2026, rated
  low by Pillow and medium in GitHub's database; found by CI on 22 December 2026).
  `PIL.ImageMath` integer divide and modulo can crash the process when a mode-`I`
  image holding `INT32_MIN` meets a `-1` operand. Status on 22 December 2026:
  - Upstream patched version identified: Pillow 13.1.0, planned for 2 January 2027.
  - Patched release not yet available: PyPI's latest release is 13.0.0.
  - Temporary CI exception active: the app dependency audit ignores this one advisory ID.

  The application is not exposed, because nothing uses `ImageMath`. It imports only
  `Image` and `ImageOps`, no other package in the app or training environments references
  it, and Pillow itself does not call it outside its own module. A test
  (`tests/test_dependency_exceptions.py`) fails if project code starts using it. Review
  by 5 January 2027, and remove the `--ignore-vuln` flag in `.github/workflows/ci.yml` once
  Pillow 13.1.0 or later is released and locked. Other advisories still fail the audit.
- CI runs application tests without CUDA. It does not validate GPU training or
  the driver/toolkit combination on another system.
- Changing torch, gsplat, Nerfstudio, or native tools requires checking camera
  conversion, rendering, checkpoint loading, and viewer defaults again.
- Reconstruction quality depends on coverage, reflections, blur, and scene
  consistency. The prerecorded public demo uses a synthetic scene.
