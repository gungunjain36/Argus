# Demo video

The Codegeist demo video, made from code so it can be regenerated when the app changes.

| Step | Command | Makes |
|---|---|---|
| 1. Narration | `python tts.py` | `out/audio/*.mp3`, one clip per scene, with a Microsoft neural voice (needs `pip install edge-tts` and internet) |
| 2. Pictures | `node capture.mjs [scene ids]` | `out/frames/`, every frame Chrome paints while it plays each scene of the app preview |
| 3. Video | `node compose.mjs` | `out/argus-demo.webm`: frames and narration on one timeline, with captions and crossfades |

- **Script:** `script.json` holds each scene's narration, what to click, and its caption. Title cards are drawn by `card.html`.
- **Before step 2:** start the board preview (`npm run dev:ui` in the repo root, at http://localhost:5173).
- **Re-recording one scene:** pass its id, for example `node capture.mjs pr`. The other scenes are kept.
- **Requirements:** Chrome and Node 22 or later. No ffmpeg is needed: Chrome records the video itself.
