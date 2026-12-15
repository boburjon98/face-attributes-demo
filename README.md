# face-attributes-demo

**[Live demo](https://boburjon98.github.io/face-attributes-demo/)** · Age · sex · race · mood in one project

Single webcam demo that estimates four face attributes on-device with **[@vladmandic/human](https://github.com/vladmandic/human)**:

| Attribute | Output |
|-----------|--------|
| **Age** | Approximate age in years |
| **Sex** | Gender label + confidence |
| **Race** | Top race/ethnicity score |
| **Mood** | Top emotion (happy, sad, angry, …) |

Camera frames never leave the browser.

## Features

- Live bounding box + face mesh overlay
- Side panel cards for all four attributes
- WebGL backend when available
- GitHub Pages deploy workflow

## Stack

| Piece | Choice |
|-------|--------|
| Runtime | `@vladmandic/human` (TensorFlow.js) |
| UI | Vanilla HTML / CSS / JS modules |

## Run locally

Needs camera + localhost or HTTPS:

```bash
python -m http.server 5173
```

Open `http://localhost:5173`

## Notes

Model outputs are approximate and intended for learning / portfolio demos — not identity verification or demographic ground truth.

## Deploy

Push to `main` runs `.github/workflows/pages.yml`.  
Repo **Settings → Pages → Source = GitHub Actions**.

## License

MIT
