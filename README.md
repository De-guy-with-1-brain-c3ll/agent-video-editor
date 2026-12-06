# Agent Video Editor

A local video editing CLI for Codex, Claude Code, OpenCode, and other agents that can run shell commands. It stores a single-track timeline as JSON and uses FFmpeg to render it.

## Graphical editor

Run `npm start` and open [the local editor](http://127.0.0.1:4173). The app does not open your browser automatically. Use an authenticated Codex CLI on PATH for AI edits.

1. Fill in the questionnaire with your footage folder, goal, target length, pacing, and anything to keep or remove.
2. Watch the activity panel while Codex plans the rough cut and FFmpeg renders it.
3. Watch the cut, pause near the moment you want to change, and submit feedback. The next revision opens on the edited section, with a button to switch to the full cut. Repeat as needed.

The UI sends the questionnaire, timestamps, and sampled frames from up to 12 source clips to the configured Codex model. The editor does not transcribe audio yet. Source footage stays in place, and timelines and previews are written to `.editor-runs/`. The live review session is held in memory. Restart the server to start a new project.

For a custom agent adapter, set `EDITOR_AGENT_SCRIPT` to the path of a Node script. It receives the editor prompt on standard input and returns a JSON object with a `summary` string and a `clips` array. Each clip specifies a source `id`, `in`, and `out`. The built-in sampled frame attachments are specific to the Codex integration.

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

The CLI covers assembly, trims, reordering, and MP4 rendering. The graphical editor shows a segment list, activity log, and video previews.
