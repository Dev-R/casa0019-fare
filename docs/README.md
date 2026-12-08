# Docs

Published to GitHub Pages by `.github/workflows/deploy-pages.yml`.

| Path | What it is |
|------|------------|
| `index.html` | Leaflet page: a one-page summary of the device; the ticket QR code opens it with `?v=<venue>` |
| `twin/` | Built digital twin, written by `npm run build` in `src/twin` (not kept in the repository: the GitHub Action builds it on each push, so do not edit it by hand) |
| `images/` | Photos and screenshots |
| `enclosure/` | Enclosure files (not added yet) |
| `svg/` | Diagrams (not added yet) |

The site goes live at https://dev-r.github.io/casa0019-fare/. In the repository's
Settings > Pages, the source must be set to **GitHub Actions**.
