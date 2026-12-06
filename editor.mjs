#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { linkSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const usage = `agent-video-editor
  init <media-folder> <project>
  list <project>
  trim <project> <clip-id> <source-in> <source-out>
  move <project> <clip-id> <position>
  render <project> <output.mp4> [preview]
  audio <input> <start> <end> <output.wav>
  stills <output.jpg> <input> <time> [<input> <time> ...]
  contact-sheet <output.jpg> <input> <stream-index> <time> [<time> ...]
`;

function run(command, args, capture = true) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr?.trim() || `${command} failed.`);
  return result.stdout;
}

function save(path, project, create = false) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temporary, JSON.stringify(project, null, 2) + '\n', { flag: 'wx' });
  try {
    if (create) linkSync(temporary, path);
    else renameSync(temporary, path);
  } finally {
    try { unlinkSync(temporary); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

function initialize(folder, path) {
  const files = readdirSync(folder, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(mp4|mov|mkv|webm|m4v)$/i.test(entry.name))
    .map(entry => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const clips = [];
  for (const [index, name] of files.entries()) {
    if (process.env.EDITOR_PROGRESS === '1') {
      console.log(JSON.stringify({ name, current: index, total: files.length }));
    }
    const source = resolve(folder, name);
    let probe;
    try {
      probe = run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', source]);
    } catch (error) {
      if (error.code) throw error;
      continue;
    }
    const media = JSON.parse(probe);
    const streams = media.streams ?? [];
    const video = streams.find(stream => stream.codec_type === 'video' && !stream.disposition?.attached_pic);
    const duration = [video?.duration, media.format?.duration].map(Number)
      .find(value => Number.isFinite(value) && value >= 1 / 30);
    if (!video || duration === undefined) continue;
    const [numerator, denominator] = (video.avg_frame_rate ?? '').split('/').map(Number);
    const frameRate = numerator / denominator;
    clips.push({
      id: randomUUID(), source: relative(dirname(path), source),
      video: video.index, audio: streams.find(stream => stream.codec_type === 'audio')?.index ?? null,
      duration, in: 0, out: duration, frameRate: Number.isFinite(frameRate) && frameRate > 0 ? frameRate : undefined,
    });
  }
  if (!clips.length) throw new Error('No usable video clips found in the footage folder.');
  save(path, { version: 1, clips }, true);
}

function readProject(path) {
  const project = JSON.parse(readFileSync(path, 'utf8'));
  if (project.version !== 1 || !Array.isArray(project.clips) || !project.clips.length) {
    throw new Error('Expected a version 1 project with at least one clip.');
  }
  const ids = new Set();
  for (const clip of project.clips) {
    if (!clip || typeof clip.id !== 'string' || ids.has(clip.id) ||
        typeof clip.source !== 'string' || !clip.source ||
        !Number.isInteger(clip.video) || clip.video < 0 ||
        (clip.audio !== null && (!Number.isInteger(clip.audio) || clip.audio < 0))) {
      throw new Error('Invalid clip metadata.');
    }
    validateRange(clip.in, clip.out, clip.duration);
    ids.add(clip.id);
  }
  return project;
}

function validateRange(start, end, duration) {
  if (![start, end, duration].every(Number.isFinite) ||
      start < 0 || end > duration || end - start < 1 / 30) {
    throw new Error('Trim must stay within the source and span at least 1/30 second.');
  }
}

function render(path, clips, output, preview, music, audioTracks) {
  const [width, height] = preview ? [640, 360] : [1920, 1080];
  const inputs = [];
  const filters = [];
  const segments = [];
  for (const [index, clip] of clips.entries()) {
    const start = clip.in.toFixed(9);
    const length = (clip.out - clip.in).toFixed(9);
    inputs.push('-ss', start, '-i', resolve(dirname(path), clip.source));
    filters.push(`[${index}:${clip.video}]setpts=PTS-STARTPTS,trim=duration=${length},fps=30,scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p[v${index}]`);
    const audio = audioTracks || clip.audio === null
      ? 'anullsrc=r=48000:cl=stereo'
      : `[${index}:${clip.audio}]asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,apad`;
    filters.push(`${audio},atrim=duration=${length}[a${index}]`);
    segments.push(`[v${index}][a${index}]`);
  }
  const mix = music || audioTracks?.length;
  const audioLabel = mix ? 'dialogue' : 'a';
  filters.push(`${segments.join('')}concat=n=${clips.length}:v=1:a=1[v][${audioLabel}]`);
  const mixInputs = ['[dialogue]'];
  for (const [index, track] of (audioTracks ?? []).entries()) {
    if (typeof track.source !== 'string' || !Number.isInteger(track.stream) || track.stream < 0 ||
        ![track.in, track.out, track.at].every(Number.isFinite) ||
        track.in < 0 || track.out <= track.in || track.at < 0) throw new Error('Invalid audio clip.');
    const input = clips.length + index;
    inputs.push('-ss', String(track.in), '-i', resolve(dirname(path), track.source));
    filters.push(`[${input}:${track.stream}]asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,atrim=duration=${track.out - track.in},adelay=${Math.round(track.at * 48000)}S:all=1[track${index}]`);
    mixInputs.push(`[track${index}]`);
  }
  if (music) {
    if (typeof music.source !== 'string' || !Number.isFinite(music.offset) || music.offset < 0 ||
        !Number.isFinite(music.volume) || music.volume < 0 || music.volume > 1 ||
        !Number.isFinite(music.at ?? 0) || (music.at ?? 0) < 0) {
      throw new Error('Invalid music settings.');
    }
    inputs.push('-stream_loop', '-1', '-ss', String(music.offset), '-i', resolve(dirname(path), music.source));
    filters.push(`[${clips.length + (audioTracks?.length ?? 0)}:a:0]asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=${music.volume},adelay=${Math.round((music.at ?? 0) * 48000)}S:all=1[music]`);
    mixInputs.push('[music]');
  }
  if (mix) {
    const total = clips.reduce((sum, clip) => sum + clip.out - clip.in, 0);
    filters.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:normalize=0,alimiter=limit=0.95:level=0:latency=1,atrim=duration=${total}[a]`);
  }
  const temporary = resolve(dirname(output), `.${randomUUID()}.mp4`);
  try {
    run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
      ...(process.env.EDITOR_PROGRESS === '1' ? ['-progress', 'pipe:1', '-stats_period', '0.35', '-nostats'] : []),
      ...inputs,
      '-filter_complex', filters.join(';'), '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264', '-preset', preview ? 'ultrafast' : 'medium',
      '-c:a', 'aac', '-movflags', '+faststart', temporary,
    ], false);
    linkSync(temporary, output);
  } finally {
    try { unlinkSync(temporary); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

function extractAudio([input, from, to, output]) {
  const start = Number(from);
  const end = Number(to);
  if (!from.trim() || !to.trim() || !Number.isFinite(start) || !Number.isFinite(end) ||
      start < 0 || end <= start || !/\.wav$/i.test(output)) throw new Error(usage);
  run('ffmpeg', [
    '-v', 'error', '-nostdin', '-n', '-ss', String(start), '-i', resolve(input),
    '-t', String(end - start), '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', resolve(output),
  ], false);
}

function extractStills(output, samples) {
  if (!/\.jpg$/i.test(output) || !samples.length || samples.length > 9) {
    throw new Error(usage);
  }
  const inputs = [];
  const filters = [];
  const tiles = [];
  for (const [index, { input, time, stream = 'v:0' }] of samples.entries()) {
    if (!time.trim() || !Number.isFinite(Number(time)) || Number(time) < 0) throw new Error(usage);
    inputs.push('-threads', '1', '-ss', String(Number(time)), '-i', resolve(input));
    filters.push(`[${index}:${stream}]setpts=PTS-STARTPTS,scale=320:180:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=320:180:(ow-iw)/2:(oh-ih)/2,setsar=1[s${index}]`);
    tiles.push(`${index % 3 * 320}_${Math.floor(index / 3) * 180}`);
  }
  if (tiles.length > 1) {
    const labels = tiles.map((_, index) => `[s${index}]`).join('');
    filters.push(`${labels}xstack=inputs=${tiles.length}:layout=${tiles.join('|')}:fill=black:shortest=1[sheet]`);
  }
  run('ffmpeg', [
    '-v', 'error', '-nostdin', '-n', ...inputs, '-filter_complex_threads', '2', '-filter_complex', filters.join(';'),
    '-map', tiles.length > 1 ? '[sheet]' : '[s0]', '-frames:v', '1', '-pix_fmt', 'yuvj420p',
    '-color_range', 'pc', '-update', '1', resolve(output),
  ], false);
}

function main([command, ...args]) {
  const arities = { init: [2], list: [1], trim: [4], move: [3], render: [2, 3] };
  if (!command || command === '--help') return console.log(usage);
  if (command === 'audio' && args.length === 4) return extractAudio(args);
  if (command === 'stills') {
    const [output, ...pairs] = args;
    if (pairs.length % 2 !== 0) throw new Error(usage);
    return extractStills(output, pairs.flatMap((input, i) => i % 2 === 0 ? [{ input, time: pairs[i + 1] }] : []));
  }
  if (command === 'contact-sheet') {
    const [output, input, stream, ...times] = args;
    if (!/^\d+$/.test(stream ?? '')) throw new Error(usage);
    return extractStills(output, times.map(time => ({ input, time, stream })));
  }
  if (!Object.hasOwn(arities, command) || !arities[command].includes(args.length)) throw new Error(usage);
  if (command === 'init') return initialize(args[0], resolve(args[1]));

  const path = resolve(args[0]);
  const project = readProject(path);
  if (command === 'list') return console.log(JSON.stringify(project, null, 2));
  if (command === 'render') {
    if (!/\.mp4$/i.test(args[1]) || (args.length === 3 && args[2] !== 'preview')) throw new Error(usage);
    return render(path, project.clips, resolve(args[1]), args[2] === 'preview', project.music, project.audio);
  }

  const index = project.clips.findIndex(clip => clip.id === args[1]);
  if (index < 0) throw new Error(`Unknown clip ID: ${args[1]}`);
  const clip = project.clips[index];
  if (command === 'trim') {
    const [start, end] = args.slice(2).map(value => value.trim() ? Number(value) : NaN);
    validateRange(start, end, clip.duration);
    clip.in = start;
    clip.out = end;
  } else {
    const position = Number(args[2]);
    if (!Number.isInteger(position) || position < 1 || position > project.clips.length) {
      throw new Error('Position must be a 1-based index in the timeline.');
    }
    project.clips.splice(index, 1);
    project.clips.splice(position - 1, 0, clip);
  }
  save(path, project);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
