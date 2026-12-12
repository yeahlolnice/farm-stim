# Sprout Rush

A cute pixel-art idle farming game. Tap or swipe across a field to plant, boost and harvest crops, build combos, hire farmhands, unlock new crops, then sell the farm for stars and permanent perks. Static site: plain ES2020 scripts, no build step, no dependencies, saves to `localStorage`. Built for phones, works on desktop.

## Run locally

```bash
node tools/serve.js        # http://localhost:8090/
node tools/serve.js 3000   # another port
```

The dev server sends the same CSP and security headers as the Pi's nginx, so CSP problems show up locally. It refuses path traversal and dotfiles and sends `Cache-Control: no-cache`.

## Files

See `SPEC.md` for the full contract.

| File | What |
|---|---|
| `index.html`, `style.css`, `ui.js` | HUD, tabs, shop panels, modals, toasts, settings |
| `data.js` | crops, upgrades, perks, constants, shared formulas (`window.SR_DATA`) |
| `sprites.js` | pixel art drawn from string maps |
| `audio.js` | synthesized WebAudio sound effects |
| `game.js` | state, saves, offline progress, simulation, farmhand AI, rendering, input |
| `analytics.js` | loads Google Tag Manager (the shared yeahlolnice container; own container id goes in the marked spot) |
| `favicon.svg` | pixel sprout icon |
| `tools/serve.js` | local dev server |
| `tools/sim.js` | pacing simulator |
| `deploy/` | `deploy.sh`, `install.sh`, `nginx.conf` |

## Balance

`node tools/sim.js` simulates play against `data.js` and prints pacing. Tune the numbers in `data.js`, rerun, repeat.

## Debug hooks

In the browser console: `window.__sr = { state, give(n), speed(x), ripe(), bee() }` (add coins, time multiplier, ripen every plot, summon the bee). Use it on a local copy, not the live site. The save lives in localStorage under the key `sproutrush.save`.

## Deploying

Run from this folder in Git Bash:

```bash
bash deploy/deploy.sh
```

It checks every served file exists, stages them, stamps `?v=<md5 8 chars>` on every local `.js` and `.css` URL in the staged `index.html` (Cloudflare caches those for hours), copies everything over SSH to `yeahlolnice@192.168.1.186` and runs `deploy/install.sh` with sudo. That installs the files, the nginx site and its symlink, runs `nginx -t`, reloads nginx and curls each file on IPv4 and IPv6.

Pi details:

- nginx listens on `127.0.0.1:8085` and `[::1]:8085`
- web root `/var/www/sprout.yeahlolnice.com`
- nginx site file `sprout.yeahlolnice.com` (`/etc/nginx/sites-available/`, symlinked into `sites-enabled/`)
- `server_name` is `farm.yeahlolnice.com`. **The hostname is still to be confirmed**; if it changes, edit `server_name` in `deploy/nginx.conf` and redeploy.

### Cloudflare step (manual, once)

In the Cloudflare Zero Trust dashboard, open the existing tunnel, then Public Hostnames, then **Add a public hostname**: subdomain/domain = the confirmed hostname (e.g. `farm.yeahlolnice.com`), service type `HTTP`, URL `http://localhost:8085`. Nothing is public until this is done.

### Analytics

`analytics.js` loads only the shared container `GTM-W5SZSFFV`. To add this site's own container, put its id in the marked spot in `analytics.js`.
