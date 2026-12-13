# Truong Tan Duong — Unity Developer Portfolio

A small point-and-click game is the portfolio: fix 3 build errors in Duong's studio and explore
his experience, skills, education and playable ads on the way. Served with GitHub Pages, no build step.

- `index.html` — the game (Studio, Arcade, Rice field scenes)
- `profile.html` — plain reading version, same content
- Edit text (CV content, playable titles/descriptions/order): `assets/data/content.js`
- Scene art (SVG drawn in code): `assets/js/scenes.js`
- Game logic, quest, panels, Duckie: `assets/js/game.js`
- Rice-field FPS demo: `assets/js/field.js` · sound effects (WebAudio, no files): `assets/js/sound.js`
- Videos: `assets/videos/*.mp4`, thumbnails: `assets/posters/*.jpg`

Run locally: `python3 -m http.server 8765` in this folder, then open http://localhost:8765
(ES modules don't load from `file://`).
