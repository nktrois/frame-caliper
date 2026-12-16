# Frame Caliper

*English · [Français](README.fr.md)*

[![tests](https://github.com/nktrois/frame-caliper/actions/workflows/tests.yml/badge.svg)](https://github.com/nktrois/frame-caliper/actions/workflows/tests.yml)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25197547.svg)](https://doi.org/10.5281/zenodo.25197547)
![license: MIT](https://img.shields.io/badge/license-MIT-blue)
![runs in the browser](https://img.shields.io/badge/runs%20in-the%20browser-0e7490)
![no install](https://img.shields.io/badge/install-none-2ea44f)

**Measure distances on video frames and photos, with sub-pixel edge refinement.**

**[▶ Open the app](https://nktrois.github.io/frame-caliper/)**, nothing to install.

<p align="center">
  <img src="docs/demo.webp" alt="Measuring the gap between two blocks on several frames of a video, then zooming on a refined edge" width="820">
</p>

You click near the edges, Frame Caliper moves each click onto the sharpest edge nearby, and a ruler or any two points of known distance turn pixels into millimetres. Go through the frames of a video, measure the same places on each one, and export everything as CSV.

Everything runs in the browser. **Videos and images never leave your computer.**

## Quick start

1. Open a video or some photos (button, or drop them on the page).
2. For a video, choose the frames to measure: start, end and step. The frame rate is read from the file.
3. Left click on the left edge, right click on the right edge. Shift + click two points of known distance for the scale.
4. Next frame with `Space`, copy the previous points with `P`, adjust, repeat. Export with `S`.

Not sure where to start? The **Example video** and **Example photo** buttons load a generated test scene.

## How the refinement works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/refinement-dark.png">
    <img src="docs/refinement-light.png" alt="Pixels around a click, the averaged intensity profile, its gradient and the parabola through the gradient peak" width="820">
  </picture>
</p>

Around each click, the intensity is averaged over 11 lines (± 5) to beat noise, then lightly smoothed. The edge is the strongest gradient within ± 6 px of the click, and a parabola through the three points around that peak gives its position to a fraction of a pixel. Both ranges can be changed.

In thickness mode the profile is horizontal. In distance mode it follows the line between the two points, so edges of any orientation work.

The cyan and magenta marks show the edges after refinement. If one has jumped to the wrong edge, undo (`U`) and click closer, reduce the search range, or turn refinement off (`A`).

## Features

- **Video or photos**, opened locally. Frames picked by start, end and step, frame rate read from MP4 and MOV files.
- **Two modes**: thickness (left and right edges at the same height, width measured horizontally) and distance between any two points.
- **Scale** from two reference points, carried over to the following frames until a new reference is placed (handy when the camera moves), or a fixed mm/px value.
- **Rotation** by 90° steps, wheel zoom up to 80×, drag to pan.
- **Copy the previous frame**, undo, clear, and **trash** the frames you do not want (camera shake, hand in front of the lens).
- **CSV export** with the raw clicks, the refined positions, distances in px and mm and the scale used. Import the CSV again to pick up where you left off. The session is also kept in the browser.
- **PNG export** of the current frame with the measurements drawn on it.

![The whole interface, with two measurements on a video frame and the scale taken from a ruler](docs/screenshot.png)

## Accuracy

- The tests check the refinement against a NumPy reference implementation, value for value.
- On a synthetic blurred step, the edge is found within 0.15 px wherever the click falls in the search range.
- On the example video (H.264, blur, noise), distances come out within 0.3 px of the values used to draw it, about 0.02 mm at 12 px/mm.

On real footage the limit is usually the image itself (focus, motion blur, compression, lighting) and the scale reference, which must lie in the same plane as what you measure.

## Keyboard and mouse

| Input | Action |
|---|---|
| Left click | left edge / next point |
| Right click (or Ctrl + click) | right edge |
| Shift + click | reference point for the scale |
| Drag · wheel | pan · zoom |
| `F` · `1` | fit to window · 100 % |
| `Space` `N` `→` · `B` `←` | next · previous frame |
| `P` | copy the points of the previous frame |
| `U` or `Ctrl Z` | undo |
| `C` | clear the frame |
| `X` or `Del` | trash the frame (press again to restore it) |
| `A` | refinement on / off |
| `M` · `R` | switch mode · rotate 90° |
| `S` | export CSV |

## CSV columns

One row per measurement. Coordinates are in pixels of the rotated image, with pixel centres at whole numbers (the matplotlib / OpenCV convention).

| Column | Meaning |
|---|---|
| `frame`, `t_s`, `frame_index` | frame name, time in the video (s), frame number |
| `status` | `ok`, `trashed`, or `reference` (scale points only) |
| `pair` | measurement number on that frame |
| `mode`, `refine`, `search_px`, `average_lines`, `rotation` | settings used |
| `xA_click` … `yB_click` | where you clicked |
| `xA` … `yB` | refined positions (same as the clicks when refinement is off) |
| `dist_px`, `dist_mm` | distance (in thickness mode, `xB − xA`) |
| `ref1_x` … `ref2_y` | reference points placed on that frame |
| `ref_mm`, `ref_px`, `mm_per_px`, `scale_from` | scale used and the frame it comes from |

## Run it

**Online:** [nktrois.github.io/frame-caliper](https://nktrois.github.io/frame-caliper/)

**Local copy:** download the repository (*Code → Download ZIP*), unzip it and double-click `index.html`. Your own files open fine this way. Only the two example buttons need a web server, because browsers block a page opened from disk from reading the files next to it:

```bash
python -m http.server 8000
```

then go to `http://localhost:8000`.

## Video formats

The browser decodes the video, so what works depends on it. H.264 MP4 plays everywhere. Phone videos are often HEVC (H.265): Chrome and Edge read it on Windows when the graphics card can, Firefox often cannot. Convert with ffmpeg if needed:

```bash
ffmpeg -i input.mov -c:v libx264 -crf 16 -an output.mp4
```

Recent phones film in HDR. The browser converts HDR video to standard range before measuring, so grey levels are not the same as in OpenCV or ffmpeg, and refined edges can differ from another tool by a tenth of a pixel or two. Compare measurements made with the same tool.

The rotation stored by phones is applied by the browser. Use the rotation buttons if the edges you want to measure are not vertical.

## Tests

Node.js 18+, no dependencies:

```bash
node --test "tests/*.test.js"
```

The example files and the figures are generated by `tools/make_example.py` and `tools/make_figure.py` (NumPy, Pillow, Matplotlib, ffmpeg).

## License

[MIT](LICENSE)
