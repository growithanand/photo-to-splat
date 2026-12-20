# Demonstration images: provenance

These files illustrate the 131-photo reconstruction described in the
[README](../../../README.md) and [verification](../../verification.md#saved-reconstruction-131-photos).

| File | What it is |
|---|---|
| `viewer-orbit.mp4` | 16 s orbit (1280×734, 24 fps) from the Nerfstudio viewer |
| `viewer-orbit-preview.gif` | First 6 s of that video as a looping GIF (720×412, 12 fps, 96-colour palette, about 31 dB PSNR against the source frames) for inline display |
| `heldout-view-01.jpg`, `-06.jpg`, `-11.jpg` | Held-out photo (left) and render from the model (right), views 1, 6 and 11 of 11 |
| `completed-run-page.jpg` | The completed-run page of the current interface for the same run |

## Origin

- The photographs were taken by the repository owner with a phone: 131 JPEGs of three
  small metal figurines on a wooden table, indoors, on 19 November 2026. Only the three
  held-out photos shown in the comparisons are published, downscaled to 1600 px wide,
  with metadata removed.
- The reconstruction is the run of 26 November 2026 described in the README. It was not
  retrained for these images. The application commit that produced it was not recorded.
- The renders come from that run's evaluation step (`ns-eval`) and are shown unretouched,
  including blur and missing detail. Views 1, 6 and 11 were chosen before inspecting results.
- The viewer frames come from the saved checkpoint opened in the application at commit
  `a218fe4`, in a copy of the workspace so the original stayed unchanged. The camera was
  moved in small steps and each frame captured after the full-resolution render arrived,
  then encoded at 24 fps; the GIF was converted from that video with Pillow. Neither is a real-time recording and says nothing about viewer
  frame rate. The final 4 s of a 20 s orbit, which passes behind the figurines at table
  level, were left out. The far background was not photographed and appears smeared.
- The interface screenshot was taken from a copy of the workspace in which the scene was
  renamed "Figurine reconstruction". The original scene name is unchanged.
- No checkpoints, PLY files, logs, raw photographs or workspace records are included.

## Licence

The MIT licence covers the application code only. These images and the video are the
repository owner's work and are not licensed for reuse unless a licence is stated here.
