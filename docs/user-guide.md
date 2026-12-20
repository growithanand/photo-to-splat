# User guide

How to import photos, run a reconstruction, manage scenes and recover from
interruptions. For installation see the [README](../README.md) and
[setup](setup.md); for each stage in code see the [pipeline walkthrough](pipeline.md).

## Make your first scene

1. Choose **New scene** and give this capture a name.
2. Choose **Select photo folder**, or select individual photos of the same scene.
   Files are transferred to the local backend and copied into the workspace;
   no cloud upload is involved. Keep unrelated scenes separate.
3. Review thumbnails and import errors. Uncheck photos to exclude them from the
   next run. This does not delete photos or change older runs.
4. Start with **Quick preview**. Longer runs may refine detail, but cannot repair
   missing coverage or make an inconsistent capture physically consistent.
5. Keep the app terminal running. Inspect the current stage and its real logs.
   Stop/resume preserves completed stages and the latest saved checkpoint.
6. Compare held-out reference/render pairs, then start the interactive viewer.
   It uses a clear **1600 px** preview by default and takes a few seconds to load.
7. Export the Gaussian PLY and manifest. Reopen the scene later or make a new run.

## Photo guidance

Start with around 80–200 sharp, overlapping photographs of a stationary object
or small scene. Move the camera, keep the object still, and cover several heights.
Use one lens/zoom setting and soft, consistent lighting. The app requires at least
12 photos, but that threshold alone says little about reconstruction quality.
Surfaces that were never photographed will have little or no supporting detail.

JPEG, PNG, TIFF, and WebP are accepted. Convert HEIC/RAW first. Images above 80 MP
or files above 50 MB are rejected with an explanation. Phone 12 MP captures are
a practical start. Orientation is applied before resizing; alpha is preserved
when present in PNG working copies.

Glass, mirrors, polished metal, moving people, phone shadows, featureless
surfaces, severe blur, and exposure changes are harder. Photo count alone does
not guarantee matching or accurate geometry.

## Scenes, runs, and recovery

- A **scene** holds imported originals and thumbnails.
- A **run** snapshots its photo selection, hashes, settings, seed, and runtime.
- **Resume** validates unchanged inputs/artifacts and recorded training versions
  before continuing an interrupted/failed run.
- **New run** is for different settings or photo selections. Earlier results stay intact.

## Navigate and manage your collection

**Workspace** in the breadcrumb opens Overview. **My scenes** opens the collection;
a scene name on a run page returns to that scene. Browser Back/Forward and refresh
keep the current scene or run URL. You can bookmark those local URLs; they refer
to this computer and its selected workspace.

Every scene card has **Rename** and **Delete** controls, also available inside the
scene. Delete asks for confirmation and moves the scene to **Trash**. **Undo** or
**Restore** returns its imported photos, run history, and results. Trash retains
files and still uses disk space.

Open **My scenes → Trash** to free that space. Choose **Delete permanently** for
one scene, or **Empty Trash** for the current collection. Review the scene names
and type **DELETE** in the confirmation dialog. Permanent deletion removes those
scenes' imported copies, run history, checkpoints, renders, and exports from the
workspace. **It cannot be undone.** Source photos outside the managed scene/run
folders are left alone. New scenes added to Trash after opening the dialog are
not included in that confirmation. If a file is in use, close it and choose
**Retry deletion**; a partially removed scene cannot be restored.

Active runs and open managed viewers must stop before their own scene can be
deleted. A viewer for another scene can stay open while cleaning Trash. See
[Trash and storage](trash.md) for scope and recovery details.

Search and sort help find a scene. Photo exclusions and working settings are
kept as a draft for the current browser tab, including refresh; saved runs remain
the durable record. Photo imports continue when navigating within the app.
Keep the browser tab and app terminal open until import finishes. Closing or
refreshing during import can interrupt the remaining batches; accepted photos
stay imported and repeated files are deduplicated on retry.

See the [interaction checklist](usability.md) for covered flows and limits.

Only one reconstruction can be queued or running in a workspace. Start and Resume
stay disabled until it finishes or stops; **View active run** takes you to its
progress and stop controls. The backend rejects conflicting requests too,
including simultaneous requests from multiple tabs or app instances sharing that
workspace. Failed, interrupted and completed runs remain in history.

Viewers, GPU verification and tool installation use a shared workspace compute
lock. Runtime/workspace changes wait until that work ends. Existing jobs queued
by an older version are preserved and still run sequentially. Separate workspaces
have separate locks; do not run multiple workspaces against the same GPU at once.
See [action coordination](concurrency.md) for the policy and its limits.

```text
workspace/
  scenes/<scene-id>/
    originals/            Stable imported copies
    thumbs/               Browser previews
    record.json           Photo inventory
  runs/<run-id>/
    record.json           Input/settings snapshot and current status
    gpu-verification.json Actual runtime and GPU check
    commands.json         Executed argument lists
    dataset/              Prepared images, cameras, sparse points, COLMAP database
    camera-report.json    Registration and reprojection statistics
    outputs/              Training configuration and latest checkpoint
    renders/              Held-out comparisons
    metrics.json          Whole-image similarity scores
    export/splat.ply      Gaussian representation
    logs/                 Stage output
```

## Settings and larger collections

| Control | Default | Effect |
|---|---|---|
| Quick preview | 7,000 steps | Short first experiment |
| Detailed run | 30,000 steps | Larger optimization budget |
| Working image edge | 1,600 px | Lower values reduce work/memory; originals are unchanged |
| Matching | Exhaustive | All image pairs for small collections |
| Camera calibration | Auto | Share when dimensions and focal metadata agree |
| Registration gate | 70%, at least 12 views | Stop weak camera models before training |
| Seed | 42 | Record random initialization choices |

Exhaustive matching has quadratic cost. Above 500 selected photos the app requires
sequential matching with capture-ordered filenames. This release does not offer
vocabulary-tree retrieval, distributed matching, or unlimited-scale processing.
Mixed cameras/lenses can require explicit per-image calibration or further grouping.

New sequential runs sort those filenames naturally across import batches (for
example, `photo_2` before `photo_10`); completed runs keep their saved order.

Setup and GPU checks retain a supervised reservation across server restarts.
Reopening an active workspace shows **Stop background task**. If a scene record
is damaged, the app lists it for recovery and keeps healthy scenes available;
an unreadable run record blocks further GPU work until recovered.

The [pipeline walkthrough](pipeline.md) maps each setting to actual code and
artifacts. [Troubleshooting](troubleshooting.md) covers failed and poor runs.

## Command line

CLI and UI share the Store, Runtime, and Pipeline classes. With a configured runtime:

```bash
uv run --locked photosplat --workspace ./workspaces/studio doctor --verify
uv run --locked photosplat --workspace ./workspaces/studio run --photos /path/to/photos --name "My scene"
uv run --locked photosplat --workspace ./workspaces/studio list
uv run --locked photosplat --workspace ./workspaces/studio resume RUN_ID
uv run --locked photosplat --workspace ./workspaces/studio view RUN_ID
```

`--workspace` goes before the command. Without it the app uses `~/PhotoToSplat`.
The Storage screen can switch workspace locations without moving/deleting old data.
For the foreground CLI viewer, close the UI for that workspace first; its worker
lock prevents training from starting while the viewer uses the GPU. If the UI
is open, use **Start 3D viewer** on the saved result screen instead.
The CLI's explicit GPU test also respects this lock; use the dashboard's
verification button while the UI is running.

## Privacy and reproducibility

Dependency locks, input hashes, settings, and command records make a run easier
to reproduce. Exact pixels can still differ across hardware, drivers, compilers,
and GPU operations.

The Linux native and COLMAP builds have hashed explicit package locks under
`src/photosplat/gpu`. Setup also exports the installed package builds. These
are platform-specific, not a universal binary lock; driver and OS behavior remain
external inputs. The app Python baseline is 3.13.16 and the GPU baseline is 3.11.18.

The repository excludes personal photos, workspaces, local runtime paths, large
checkpoints, and exports. The public owl demo is synthetic; provenance is in
`frontend/public/demo.provenance.json`. Review local paths/photo names in manifests
before sharing them. Dependencies retain their own licenses. Application code is MIT.
