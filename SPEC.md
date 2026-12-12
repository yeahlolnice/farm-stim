# Sprout Rush — build spec (shared contract for all builders)

A cute, stim-maxing **idle farming game**. Static site, no build step, no dependencies, plain ES2020
in classic `<script>` tags (no modules, no bundler). It is served by nginx from a Raspberry Pi 3 B+,
but everything runs in the player's browser, mostly on phones. Must feel great on a phone in portrait,
also work on desktop. Saves to localStorage. Original game: do not copy any existing game's name, art or look.

## The game in one paragraph
A small fenced field of soil plots. Tap an empty plot to plant the selected seed, tap a growing plot to
give it a boost (Green Thumb), tap a ripe plot to harvest it for coins. Drag a finger across the field to
do all of that in one swipe; consecutive harvests in one swipe build a **combo** (rising pitch, bigger
numbers). Little **pixel farmhands** walk around on their own, harvesting ripe plots and replanting them.
Coins buy upgrades (more farmhands, faster farmhands, bigger field, faster growth, better prices, golden
crops, double harvests) and unlock new crops worth more. Each crop has a permanent **mastery** level that
rises with how many you have harvested. A **lucky bee** sometimes buzzes across; tap it for a buff.
Later you can **sell the farm** (prestige) for **stars** that buy permanent perks. While you are away,
farmhands keep earning (offline progress). All fun is in the grind: numbers going up, things unlocking,
bars filling, juicy feedback on everything.

## Look and feel
- Pixel art, chunky and cute: dark plum outlines (#2b1d2e), soft saturated colours, rosy cheeks on the farmhands.
- UI font: **Pixelify Sans** (Google Fonts, weights 400–700). Fallback `system-ui, sans-serif`.
- UI palette: cream panels `#fff6e0`, panel border/plum ink `#3b2a3f`, grass `#7fd36b`, dark grass `#4fa84a`,
  soil `#8a5634`, gold `#ffd23f` (gold shadow `#c9961a`), pink accent `#ff7eb6`, sky/teal accent `#7fe9ff`.
- Stim: floating numbers, particles, bouncing ripe crops, sparkles on golden crops, screen-space pops,
  coin counter that ticks up smoothly and bumps when it grows, affordable buttons gently glowing,
  level-up toasts, rising pitch on combos and on rapid purchases. Respect `prefers-reduced-motion`
  (fewer particles, no shake) and the in-game "Calm" setting.

## Files and owners
| File | Owner | What |
|---|---|---|
| `data.js` | lead (numbers tuned by balance builder) | crops, upgrades, perks, constants, shared formulas: `window.SR_DATA` |
| `sprites.js` | art builder | all pixel art, drawn from string maps into canvases: `SR.sprites` |
| `audio.js` | audio builder | synthesized WebAudio sound effects: `SR.audio` |
| `game.js` | core builder | state, save/offline, simulation, farmhand AI, canvas rendering, input, bee, buffs: `SR.game` |
| `ui.js`, `index.html`, `style.css` | UI builder | HUD, tabs, shop panels, modals, toasts, settings: `SR.ui` |
| `tools/sim.js` | balance builder | Node pacing simulator that loads `data.js` |
| `tools/serve.js`, `deploy/*`, `analytics.js`, `favicon.svg`, `README.md`, `.gitignore` | deploy builder | local dev server, Pi deploy |

Only edit files you own. If you need something from another module that is not in this spec, code
defensively (check it exists) and mention it in your final report instead of editing their file.

Script order in `index.html` (all `defer`, in this order): `data.js`, `sprites.js`, `audio.js`, `game.js`, `ui.js`.
`analytics.js` is loaded `async` in the head. Every module starts with
`window.SR = window.SR || {};` and assigns its own key. `SR.data = window.SR_DATA` (game.js sets it).
`ui.js` boots everything on `DOMContentLoaded`: `SR.game.init(document.getElementById('farm'))`, then builds the UI.

CSP on the server: no inline scripts, no inline event handlers, no eval. Inline `style` attributes and
`<style>` are allowed. Images: `'self'` and `data:` only. Fonts from fonts.googleapis.com / fonts.gstatic.com.

## data.js (exists — read it)
`SR_DATA` has `CROPS`, `CROP[id]`, `UPGRADES`, `UPGRADE[id]`, `PERKS`, `PERK[id]`, `FIELD_STEPS`, constants,
and functions: `upgradeCost(def, level, count)`, `maxAffordable(def, level, coins)`, `derive(upg, perks)`,
`masteryNeed(level)`, `masteryLevel(harvests)`, `masteryMult(level)`, `starsFor(runCoins)`, `fmt(n, frac)`, `fmtTime(s)`.
Never hard-code a number that lives in data.js; read it.

Crop ids (in order): carrot, radish, potato, corn, tomato, pumpkin, strawberry, watermelon, sunflower,
starfruit, crystal, goldapple. Upgrade ids: hand, speed, expand, fert, market, thumb, lucky, bumper.
Perk ids: power, soil, head, vault, nap, charm, bees. Bee buff ids: gold, grow, rush, windfall.

## SR.sprites (sprites.js)
All functions return an `HTMLCanvasElement` at native pixel size (1 canvas pixel = 1 art pixel), cached.
Transparent background. Designs are authored as arrays of strings with a palette map (`.` = transparent).
- `crop(id)` — ripe produce, about 9×10 px, readable at 2–4× scale. One per crop id.
- `cropGold(id)` — the same sprite recoloured to shiny gold (luminance-mapped to gold ramp + white glints).
- `sprout(stage, id)` — stage 0 (tiny seedling ~3×2), 1 (leafy ~5×4), 2 (almost ripe ~7×6, with a small bud in the crop's colour).
- `cropColor(id)` — CSS colour string of the crop's main colour (for particles and text).
- `plot()` — 16×16 tilled soil tile with furrows and a lighter rim. `plotEmpty()` may equal plot().
- `worker(variant, frame)` — ~8×11 farmhand with straw hat, rosy cheeks, overalls. `variant` 0..7 changes shirt
  (and some hat) colours. frame 0 and 1 = walk cycle, frame 2 = working (arms up / crouch). Faces right;
  game flips horizontally for left.
- `bee(frame)` — ~9×7 cute lucky bee, frame 0/1 wing flap.
- `barn()` — ~30×26 red barn with white trim; `silo()` ~10×28 optional; `tree()` ~14×18; `bush()` ~8×6.
- `fence(kind)` — kind `'h'` (16×5 horizontal rail segment), `'v'` (3×16 vertical segment), `'post'` (3×6).
- `sign()` — ~10×10 little "for sale" sign for unbought land.
- `background(w, h, seed)` — grass field canvas w×h with speckles and a few tiny flowers (deterministic for a seed).
- `icon(name)` — UI icons ~9×9: `hand, bolt, expand, fert, coins, drop, clover, basket, star, soil, head, vault,
  moon, bee, coin, gear, sound, mute, sprout, lock` plus every crop id (returns the crop sprite).
- `toDataURL(canvas, scale)` — PNG data URL upscaled by integer `scale` with no smoothing (for `<img>` in the UI).
- `PALETTE` — the palette object.

## SR.audio (audio.js)
Synthesized with WebAudio only (no files). Cute, short, bright, never harsh. A master gain and a compressor.
- `unlock()` — create/resume the AudioContext; call on the first user gesture (game/ui call it on pointerdown).
- `setEnabled(bool)`, `enabled` (bool).
- `play(name, opts)` — names:
  `plant`, `harvest` (opts `{combo, auto}`: pitch rises with combo; `auto:true` = farmhand harvest, much quieter),
  `gold` (sparkly arpeggio), `boost` (watery bloop), `buy` (opts `{streak}`: pitch rises with streak),
  `deny` (soft low bonk), `unlock` (fanfare, new crop), `levelup` (mastery level up), `expand` (whoosh + chime),
  `bee` (soft buzz when a bee appears), `beeCatch` (magic sweep), `buff_end`, `prestige` (big fanfare),
  `coin` (small tick), `tab` (tiny click), `offline` (welcome-back jingle).
- Must rate-limit itself: at most ~1 sound per 25 ms per name, `auto` harvests at most ~6/s total, and cap
  simultaneous voices (~12). Missing names must not throw.

## SR.game (game.js)
Owns `state`, the simulation, rendering into `<canvas id="farm">` and pointer input on it.
- `init(canvas)` — load save (or new game), apply offline progress, start `requestAnimationFrame` loop.
  Canvas fills its parent element (`#stage`); keep it sized to parent × devicePixelRatio via ResizeObserver.
- `state` — the live state object (shape below). UI reads it but never writes it directly.
- `derived()` — `SR_DATA.derive(state.upg, state.perks)` (cache until something is bought).
- `perSec()` — smoothed coins per second over roughly the last 20 s (all sources).
- `cropValue(id)` — coins per harvest for that crop right now (value × market × mastery × stars × active gold buff).
- `upgradeLevel(id)`, `upgradeCost(id, count)`, `maxAffordable(id)` → `{count, cost}`.
- `buyUpgrade(id, count)` → number of levels bought (0 if unaffordable). `count` may be `'max'`.
- `unlockCrop(id)` → bool; auto-selects the new crop. `selectCrop(id)`.
- `perkCost(id)`, `buyPerk(id)` → bool.
- `prestigeGain()` → stars you would get now. `prestige()` → resets the run (keeps perks, stars, mastery,
  stats, settings; keeps seed unlocks if perk vault). Head Start applies to the new run.
- `buffs()` → `[{id, name, left}]` active timed buffs (seconds left).
- `setSetting(key, value)` — keys `sound`, `haptics`, `calm`. `save()`. `resetAll()` (wipe save, reload page).
- `on(event, fn)` — events, each with a payload object:
  `harvest {crop, coins, gold, combo, auto, x, y}`, `gold {crop, coins}`, `combo {n}` (fired at 5, 10, 25, 50, 100),
  `mastery {crop, level}`, `unlock {crop}`, `buy {id, level}`, `perk {id, level}`, `bee {}` (appeared),
  `buff {id, name, desc, dur, coins}` (caught; `coins` set for windfall), `buffEnd {id}`,
  `offline {coins, seconds}` (fired after init if away > 60 s and earned > 0), `prestige {stars}`,
  `expand {cols, rows}`, `save {}`.
- Debug: `window.__sr = { state, give(n), speed(x) /* time multiplier */, ripe() /* ripen all */, bee() }`.

### State shape (saved as JSON under `SR_DATA.SAVE_KEY`)
```js
{
  v: 1,
  coins: 0, runCoins: 0, totalCoins: 0,     // runCoins resets on prestige; totalCoins never does
  stars: 0, starsEarned: 0,                  // unspent stars, lifetime stars
  upg:   { hand: 0, speed: 0, expand: 0, fert: 0, market: 0, thumb: 0, lucky: 0, bumper: 0 },
  perks: { power: 0, soil: 0, head: 0, vault: 0, nap: 0, charm: 0, bees: 0 },
  crops: { carrot: { unlocked: true, harvests: 0 }, radish: { unlocked: false, harvests: 0 }, ... }, // harvests = permanent mastery count
  selected: 'carrot',
  plots: [ { crop: null | id, p: 0 /* growth 0..1 */, gold: false } ],  // MAX_COLS*MAX_ROWS, index r*MAX_COLS+c; p>=1 means ripe
  buffs: [ { id, until /* Date.now() ms */ } ],
  settings: { sound: true, haptics: true, calm: false },
  stats: { harvests: 0, golds: 0, taps: 0, played: 0, prestiges: 0, bestCombo: 0, bees: 0 },
  autoRate: 0,          // smoothed coins/s earned by farmhands alone (for offline progress)
  lastSave: 0,          // Date.now()
}
```
Missing keys in an old save are filled from defaults (merge), so adding fields later is safe.

### Simulation rules
- Plot growth per second: `dt * growMult * (grow buff) / crop.grow`. When `p` reaches 1 it is ripe; roll golden once
  (`goldChance`) at that moment and keep the flag. Ripe crops bounce gently; golden ones shimmer and sparkle.
- Harvest value: `cropValue(id)` × (golden ? GOLD.mult : 1) × combo multiplier (player swipes only); bumper chance doubles it.
  Increment `crops[id].harvests`, emit `mastery` on level up.
- Tap a growing plot: `p += tapPower` (cap just below 1 so the next tap harvests? no — allow ripening). Once per plot per swipe.
- Tap empty plot: plant `state.selected`.
- Farmhands: count = `hands`; each picks the nearest unreserved ripe plot (priority) or empty plot, walks there at
  `WORKER.walk * speed * rush` px/s, works for `WORKER.action / (speed * rush)` s; on a ripe plot it harvests then
  replants in the same visit (two actions). Reserve the plot while walking. Idle farmhands wander near the barn.
  Farmhand harvests are `auto:true` and never combo.
- Bee: appears every `rand(minGap, maxGap) / beeRate` s, flies a wobbly path across the field for `life` s; tap within a
  generous radius (~26 css px) to catch: weighted random buff from `BEE.buffs`; timed buffs last `dur * beeDur`.
  Windfall gives `max(50, perSec * seconds)` coins.
- Offline: on load, `elapsed = min(now - lastSave, offlineHours*3600)`; if > 60 s, `coins += autoRate * elapsed * OFFLINE.rate`,
  ripen all growing plots, emit `offline`.
- Autosave every 5 s and on `visibilitychange` (hidden) / `pagehide`.
- Analytics: push to `window.dataLayer` (create if missing): `{event:'sr_unlock', crop}`, `{event:'sr_prestige', stars}`,
  `{event:'sr_expand', step}`.

### Rendering
- Draw the world into an offscreen low-res canvas at native art pixels (field at max size 8×8 plots of 16 px plus
  margins and a barn strip on top ≈ 160×190), then draw a **view rectangle** of it onto the main canvas scaled up with
  `imageSmoothingEnabled = false`. The view rectangle tightly frames the currently owned field + barn + a margin and
  lerps smoothly when the field expands (satisfying zoom-out). Unowned land is grass with a fence line and a sign.
- Floating numbers and text popups are drawn on the main canvas (crisp, Pixelify Sans, dark outline), in world→screen
  coordinates. Pixel particles (dirt, leaves, coins, sparkles) are drawn in world space.
- Keep it cheap: a Pi-served phone game must hold 60 fps on a mid phone. Pre-render static layers, cap particles (~300).

## SR.ui (ui.js + index.html + style.css)
Layout, phone portrait first (`100dvh`, no page scroll, `touch-action: manipulation`; only the shop list scrolls):
1. **HUD** (top): big coin counter with pixel coin icon (smoothly ticks toward `state.coins`, bumps on increase),
   `+X/s` under it, selected seed chip, stars count (when > 0), gear button (settings).
2. **Stage** `#stage` holding `<canvas id="farm">` (about 45–55% of height on phones). Over it: active buff chips
   (icon + seconds left) and a toast stack.
3. **Tabs**: Farm (upgrades), Seeds, Stars. Small dot badge on a tab when something in it is affordable.
4. **Panel**: scrollable list of cards. Each card: pixel icon (`SR.sprites.toDataURL(icon, 4)`), name, level,
   short description, effect preview ("now → next"), and a chunky buy button with the cost. Affordable buttons
   glow/pulse; unaffordable are dimmed; maxed shows MAX. A buy-amount toggle `x1 / x10 / Max` for the Farm tab.
   - Seeds tab: every crop in order; locked ones show cost and an Unlock button (only the next locked crop is
     buyable/visible in full, later ones shown as "???" silhouettes); unlocked ones show value per harvest, grow time,
     mastery level with a progress bar to the next level, and a Plant button / "Planting" state for the selected one.
   - Stars tab: before first prestige is possible, a teaser ("Earn 10M coins in one farm to sell it for stars").
     Otherwise: "Sell the farm for N ★" button with a confirm modal explaining what resets and what stays, then perk cards.
- Desktop/landscape (min-width ~900px): stage left, panel right, HUD on top.
- Modals: settings (Sound, Vibration, Calm mode toggles; stats; "Wipe save" with confirm), welcome-back (offline earnings
  with a coin shower feel), prestige confirm.
- Toasts for: mastery level up, crop unlocked, bee buff, combo milestones, expand. Keep them short and cute.
- Refresh card texts/disabled states ~5×/s, not every frame. Coin counter animates every frame.
- Calls `SR.audio.play('buy'|'deny'|'tab'|...)` for UI actions and `navigator.vibrate` (if haptics on) on buys.
- Buttons ≥ 44 px tall. Visible focus styles. All controls are real `<button>`s.
