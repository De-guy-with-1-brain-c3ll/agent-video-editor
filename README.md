# Agent Video Editor

A local video editing CLI for Codex, Claude Code, OpenCode, and other agents that can run shell commands. It stores a single-track timeline as JSON and uses FFmpeg to render it.

## Quick start

Install Node.js 20+ and put FFmpeg and FFprobe on your PATH. Use FFmpeg 7.1 or newer with the libx264 encoder.

```sh
node editor.mjs init ./footage ./rough.timeline.json
node editor.mjs list ./rough.timeline.json
node editor.mjs trim ./rough.timeline.json CLIP_ID 2.5 8
node editor.mjs move ./rough.timeline.json CLIP_ID 1
node editor.mjs render ./rough.timeline.json ./preview.mp4 preview
node editor.mjs render ./rough.timeline.json ./final.mp4
```

Use the clip ID from `list`. Trim points are seconds from the start of the source clip. The out point is exclusive. Move positions start at 1. Initialization imports supported videos directly inside the folder in natural filename order.

Keep the timeline JSON beside your project so its relative source paths resolve. Save a copy or track it separately before making edits you may want to undo. The CLI writes changes to the timeline and leaves source media intact. Render to a new filename for each revision.

Previews are 640 × 360. Final renders are 1920 × 1080. Both use 30 fps, preserve aspect ratio with padding, and output stereo audio, adding silence for clips with no audio track.

This first version covers assembly, trims, reordering, and MP4 rendering. Footage search, a visual timeline, and multi-track editing are future work.
