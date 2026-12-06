# Agent Video Editor

A local video editing CLI for Codex, Claude Code, OpenCode, and other agents that can run shell commands. It stores a single-track timeline as JSON and uses FFmpeg to render it.

## Graphical editor

With Node.js 22.12+ installed, run `npm ci` and then `npm start` to launch the Electron desktop editor. Use an authenticated Codex CLI on PATH for AI edits. For the browser development version, run `npm run web` and open [the local editor](http://127.0.0.1:4173).

1. Add your footage folder, then choose an edit type, pacing, and target length. Add optional notes and a YouTube music link. **Skip** uses the default rough-cut settings.
2. The editor scans for shot changes and dark sections. Codex uses those findings and sampled frames to decide what to cut. Inspect the source clips in the media bin or follow the activity panel.
3. Use the side chat to ask for edits or inspection. The agent can ask a clarifying question before changing the timeline. Timeline clips animate as the agent applies edits. Use the ruler and zoom to navigate. Drag video clips to reorder them, drag audio or music to reposition it in time, and turn off **Link A/V** to reorder video while leaving clip audio in place. Select a video clip to trim, split, or remove it.
4. Choose **Export MP4** and download the 1080p result.

Install yt-dlp on PATH to import a YouTube audio track you have permission to use. The track loops under the clip audio at your chosen level and is included in previews and exports.

## Progress and model settings

The monitor shows the active stage, the media being inspected, elapsed time, and recent activity. Import and analysis show item counts. FFmpeg renders report encoded duration, frames, throughput, and stage percentage.

Use **Model settings** to select Codex CLI sign-in or an OpenAI API key, enter the model ID, and choose reasoning effort. Available effort levels depend on the model. API mode sends the edit request and image attachments to the OpenAI Responses API. The desktop app stores preferences and API keys using OS-backed encryption when available. The browser development server keeps credentials in memory.

The editor samples each source clip at evenly spaced timestamps and combines up to nine screenshots in one contact sheet. It sends the sheets and their timestamp maps to the configured model so the model can look at the footage before deciding where to cut. Open the clip's **Contact sheet** in the media bin to inspect the same image. The agent can request additional frames from any source or the current timeline. It can also extract a playable WAV range and detect silence. Automatic transcription is unavailable.

Source footage stays in place. The desktop app writes timelines and previews under its application data folder. The browser development server uses `.editor-runs/`. The live review session is held in memory. Restart to start a new project.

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
node editor.mjs audio ./final.mp4 12 20 ./dialogue.wav
node editor.mjs stills ./contact.jpg ./final.mp4 2.5 ./final.mp4 8 ./footage/clip.mov 4
```

Use the clip ID from `list`. Trim points are seconds from the start of the source clip. The out point is exclusive. Move positions start at 1. Initialization imports supported videos directly inside the folder in natural filename order.

Keep the timeline JSON beside your project so its relative source paths resolve. Save a copy or track it separately before making edits you may want to undo. The CLI writes changes to the timeline and leaves source media intact. Render to a new filename for each revision.

Previews are 640 × 360. Final renders are 1920 × 1080. Both use 30 fps, preserve aspect ratio with padding, and output stereo audio, adding silence for clips with no audio track.
