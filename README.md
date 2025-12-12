# Neon Orbit

Canvas-based orbit dodger built with Vite (vanilla JS). The game uses a full-screen, DPR-aware canvas with a simple state machine, orbiting player, hazards, and score tracking.

## Development

- Install dependencies: `npm install`
- Run dev server: `npm run dev`
- Build for production: `npm run build`

## Deployment (GitHub Pages)

- Vite is configured with `base: "/neonorbit/"` so assets resolve correctly at `https://andypants.xyz/neonorbit/`.
- The GitHub Actions workflow at `.github/workflows/deploy.yml` builds via `npm run build` and publishes `dist` to the `gh-pages` branch using GitHub Pages.
- `dist` is not committed to `main`; it is generated during the deploy workflow.
