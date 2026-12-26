# جولة افتراضية 360° – شقة نموذجية 120 م²

Static site: HTML + CSS + vanilla JS + Three.js (CDN). Photoreal 360° panoramas rendered offline in Blender.

- **Edit** company name / WhatsApp number / unit info in `config.js`.
- **Run locally:** `python3 -m http.server` here, open http://localhost:8000
- `panos/` – rendered panoramas (`<id>.jpg`), `dollhouse.jpg/.json`, `plan.jpg`
- `js/tour.js` – viewer (look around, hotspots, dollhouse, minimap, WhatsApp) · `js/rooms.js` – floor plan
- Re-render (needs Blender + `_source/`, kept out of git):
  `RES=75 SAMPLES=128 Blender -b -P _source/scene.py -- final` then `-- dollhouse` and `-- plan`
