# Reel Maker (Phase 1)

Local, browser-only beat-reactive music video tool. Nothing is uploaded.

    npm install
    npm run dev       # development
    npm run build     # static site in dist/
    npm run preview   # serve the built site
    npm test          # unit tests

Dev pages: `/#controls` (slider/dial gallery), `/#layouts` (all layouts, both ratios), `/spike.html` (render-time spike).
Use Chrome or Edge on Windows.

## Analysis

Tempo, beats, drum hits and sections are detected in a Web Worker from the mix. `npm run analyze:samples` runs the detector on the tracks in `Docs/Sample Tracks` (needs `ffmpeg` on the PATH) and prints BPM, hits and sections; the audio is read in place and is never committed.
