# Record a Beltbreakers playtest

Use the development server from a fixed revision. Install the project dependencies, the matching Chromium build with `npx playwright install chromium`, FFmpeg and ffprobe. The recorder uses the game tab and the final sound mix from `?capture=1`. It never requests microphone or desktop access. Keep the server files unchanged during the session. A page reload ends the audio stream.

## Interactive play

Start `npm run dev` and use the printed URL in a second terminal. Choose a new output name for each run.

```sh
node scripts/capture-session.mjs http://localhost:5173/ .local/pilot.webm 1280x720
```

Keep the terminal open. The first JPEG shows the viewport. Choose inputs from the picture. The game runs in real time while you decide. The terminal takes one line at a time. Separate actions with `;`. End a line with `view; key Escape` to take a picture before you pause solo play. Multiplayer keeps running during a pause.

| Command | Action |
|---|---|
| `click X Y`, `move X Y` | Click or move to a screen pixel |
| `look DX DY` | Move the mouse by signed pixel offsets in flight |
| `key Escape` | Press and release a Playwright key |
| `hold w+left 800` | Hold both inputs for 800 ms. Use `left` and `right` for mouse buttons |
| `down Tab`, `up Tab` | Hold a key or button until a later release |
| `wait 350` | Let 350 ms pass |
| `type NAME` | Enter text in the focused field |
| `view` | Save a full viewport JPEG. Each line without `view` gets one at the end |
| `mark text` | Add a timestamped note to the command log |
| `finish` | Save the recording and close Chromium |

Use a key or click at least once to start game audio. Keep the initial attempt, pauses, deaths and retries in the same recording. Wait for the terminal to print the output path after `finish`. Chromium records the tab directly and the script copies its video in small chunks at the end. `pilot.webm` contains the complete viewport at up to 30 fps with stereo Opus audio. `pilot.json` contains timestamps in seconds, the actual capture rate and input notes.

Check `audioClock` in the JSON file when you review timing. With `first block`, Chromium supplies a timestamp for the first block of game audio. With `video`, a second video track supplies the clock. The recorder discards that track after use. With `recorder`, the timestamp was unavailable and the script used the recording start time. The game audio stays on its original track in each case. The delay between a key press and a visible frame can vary.

For Playwright scripts, navigate to the dev server with `?capture=1`. Import `startCapture` from `scripts/capture.mjs`, call `const take = await startCapture(page, '.local/pilot.webm')`, log decisions with `take.mark('...')` and call `await take.finish({ closePage: true })` before closing the browser. Omit `closePage` to leave the page open.

## Review

Watch the full take at normal speed and listen to the mix. These commands produce a synchronized eight-second extract, the same sound alone, and a frame strip from the same interval. Replace `12` with the start time in seconds.

```sh
ffmpeg -n -ss 12 -i .local/pilot.webm -t 8 -c:v libx264 -crf 17 -c:a aac -b:a 192k .local/view.mp4
ffmpeg -n -ss 12 -i .local/pilot.webm -t 8 -vn -c:a pcm_s16le .local/hear.wav
ffmpeg -n -ss 12 -i .local/pilot.webm -vf 'fps=2,scale=480:-2,tile=4x4' -frames:v 1 .local/strip.png
```

## Camera reel

Use hardware WebGL for this separate presentation. The game runs at 1920 × 1080 with the HUD hidden. The script cuts between the game's camera presets.

For a fixed-step presentation, use a local production build or development server. This mode sets graphics to High in a new browser profile. It advances the game's animation loop by one 60 Hz tick per frame. Chromium encodes the canvas directly and renders the game's sound mix to a 48 kHz stereo buffer. FFmpeg copies the H.264 stream into MP4 and encodes the audio as AAC.

```sh
node scripts/capture-reel.mjs --fixed http://localhost:5173/ .local/presentation.mp4
```

The JSON file lists the frame count, camera cuts and elapsed recording time. The machine can take longer than one second to produce 60 frames. Use the independent playtest recording to assess live performance.

For a smaller distribution copy, preserve the frame timestamps and copy the original AAC audio. Check that the number of unique decoded frames matches the frame count in the JSON file.

```sh
ffmpeg -n -filter_threads 1 -threads 1 -i .local/presentation.mp4 -map 0:v:0 -map 0:a:0 -fps_mode passthrough -c:v libx264 -preset medium -threads 2 -crf 16 -c:a copy -movflags +faststart .local/release.mp4
ffmpeg -v error -threads 1 -i .local/release.mp4 -an -fps_mode passthrough -f framemd5 - | awk -F, '/^[^#]/{print $6}' | sort -u | wc -l
```

For a live take with the same cameras, omit `--fixed` and use the development server. This mode converts the live recording to 60 fps. Check the actual capture rate and longest gap in the adjacent JSON.

```sh
node scripts/capture-reel.mjs http://localhost:5173/ .local/reel.mp4
```
