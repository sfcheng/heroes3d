# Realms of Valor

A single-player fantasy strategy game for desktop browsers. Choose a starting hero from five factions, build towns, explore sixteen maps and fight up to three computer rivals. The larger maps add ships, islands and underground passages.

## Dominion

Choose **New Game → Dominion** for three scenarios with a second path to victory. Hold a majority of beacons for five consecutive dawns or defeat all rivals. Losing the majority immediately breaks the streak. Each captured beacon pays 350 gold per day. Click a gem to focus the camera on that site.

| Map | Players | Strategy |
| --- | --- | --- |
| Winter Rift | 2 | Contest two of three passes. The central crossing is heavily guarded. |
| Cinderwheel | 3 | Use the ash road around the crater to contest two rival fronts. |
| The Five Reeds | 4 | Secure three of five beacons. Take the central crossroads or follow the outer marsh roads. |

In new games of either mode, warbands with mixed troops guard selected artifacts, gold mines and beacons. Right-click the guard to scout its army. A defeated warband awards either 1,000 gold or rescued troops from the victor’s faction. Surviving guards keep their losses between fights.

### Extra-large campaigns

Each of these maps has two 128 × 128 layers, ten harbors, eight paired passages and two towns on each layer. Switch layers in the New Game preview to compare starting positions. Blue marks your town.

- **Corsair Reach** — Sail between trading islands or take the smugglers’ tunnels under the lagoon.
- **Ember Strait** — Race along the southern peninsula or cross the lava trench to challenge the underground rivals.
- **Sunken Throne** — Start underground. Fight for the central vault or climb to the harbor and raid the surface kingdoms.

## Run locally

Use Node.js 22.12 or newer in the Node 22 series, or a compatible newer Node release. Use a browser with WebGL 2 enabled. From the project root run

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. The in-game guide is available from the title screen or with **F1** or **?** during play.

## Play

| Action | Control |
| --- | --- |
| Plan a route | Click a destination |
| Travel or cancel | Click again or press **M** to travel. **Backspace** cancels |
| Redirect | Click during travel to pause after the current step and preview a new route |
| Inspect a unit or upgrade | Hold the right mouse button for a popup near the cursor. **Shift+F10** keeps details open. |
| Replay visible enemy movements | **V** or **Replay** below the minimap. **Esc** or **Stop** returns to your previous view. |
| Open hero, town, spellbook or kingdom | **H**, **T**, **B**, **K** |
| Town in the side panel | Click to center the map. Click a centered town to enter |
| Cycle or center heroes | **N**, **C** |
| View the other map level | **U** on two-level maps |
| End day | **E** |
| Quick save on the adventure map | **Ctrl+S** or **⌘S** |
| Arrange a formation | Select a friendly stack and a highlighted square. Arrow keys fine-tune a focused stack |
| Wait, defend, cast or automate in battle | **W**, **D**, **S**, **A** |
| Open the menu or close a panel | **Escape** |

New Game shows starting troop ranges in gold. Select a portrait to inspect its base stats. During battle, hover an initiative portrait to see the stack's current stats. The Kingdom screen tracks campaign totals.

**Battle Trials** on the main menu offers three one-action puzzles. Aim at different sides of an enemy to change the attack angle. Use Hint for a clue or Escape to leave. Completion stars are stored in this browser separately from campaign saves.

**Flanking** grants +30% melee damage when an ally touches the enemy from the opposite side, including oblique angles wider than 90°. A teal tile marks the supporting ally. The preview shows the first hit before luck and estimates retaliation from the surviving defenders.

Field and naval battles have two mirrored pairs of runes. The terrain determines which kinds appear. Either army can use them. Hold a Blade for +25% melee damage, including retaliation, or a Ward for 35% less damage from shooters. Move a wounded stack onto a Spring to recover up to 20% of its starting HP, including lost creatures. Each Spring works once, even on the way into a melee strike. Passing through it leaves it intact.

Heroes can leave during deployment or on a friendly turn. **Flee** abandons the entire army. Rehire the hero for 2,500 gold at any friendly tavern with ten new local troops. **Surrender** pays half the surviving army’s recruitment gold, rounded up. The hero returns through a friendly tavern for free with those survivors. Both options preserve level, skills, spells and artifacts. A hero whose departure would end the campaign cannot pay for a return.

Outmatched computer heroes can flee in quick or live battles. They can offer gold to surrender between actions on the live battlefield. Accept to win the battle and collect their payment. Refuse to resume the fight.

The Settings panel controls graphics, battle speed, rival movement, first-day tips, master volume and town music. Try Performance on devices that struggle with detailed shadows.

## Elemental magic

After learning a spell, a hero can be offered its school at level-up. Basic, Advanced and Expert add 2, 4 and 6 Spellpower respectively to that school's spells. The bonus increases damage, healing and enchantment duration. Stoneskin also grants more Defense. Sorcery applies to damage after the school bonus, and enemy magic resistance reduces the final hit.

| School | Spells |
| --- | --- |
| Fire | Divine Strength, Fireball |
| Water | Slow, Cure, Resurrection |
| Air | Magic Arrow, Haste, Lightning Bolt |
| Earth | Stoneskin, Weakness, Implosion |

Open the spellbook with **B** to see learned spells and effective values. Hold the right mouse button on a skill at level-up to compare ranks.

## Adventure spells

Visit a Mage Guild to learn travel magic alongside its regular spell selection. Press **B** on the adventure map, choose a learned spell, then click a marked destination. Town Portal offers a list of free friendly gates. Cancel with **Esc** before picking a destination to spend nothing.

| Guild | Spell | Mana | Effect |
| --- | --- | ---: | --- |
| I | Summon Boat | 5 | On sailing maps, call the nearest discovered empty boat in range to open water next to you. Build the boat at a harbor first. |
| II | Water Walk | 8 | Cross open water from shore to shore for half a movement point per tile. |
| III | Fly | 12 | Cross obstacles to explored land for one movement point per tile. |
| III | Dimension Door | 15 | Teleport within the current layer for three movement points, independently of map portals. |
| III | Town Portal | 15 | Return to a free friendly gate on either layer for five movement points, reduced by one per Earth rank. |

Air Magic extends Fly and Dimension Door. Water Magic extends Water Walk and Summon Boat. Flight and walking are single crossings with a clear landing. Teleporting off a ship leaves it moored.

## Capitols

Each player can own one Capitol. If you capture a Capitol and already own one, the captured building becomes a City Hall. Otherwise you keep the Capitol. Recapture leaves a downgraded City Hall in place. Rebuilding costs 10,000 gold and uses that town’s construction for the day. Older saves keep the first Capitol per player in saved town order.

## Elite troops

Each faction has seven dwelling upgrades. Open a dwelling or the main hall and select **Upgrade**. Each project uses the town’s construction for the day. A green check beside the town’s portrait marks it until the next day. Hold the right mouse button on the icon, use **Shift+F10** or choose **ⓘ** to compare ranks.

Replays show only enemy positions visible during the last AI turn. Fog, portals and changes of map layer split the recording into separate sightings. Saves retain the most recent turn even with instant enemy movement enabled.

Only the Hell Hound, Sprite and Vampire lines prevent enemy retaliation in melee. Cinder Imps gain Magic Resistance, Silver Wolves gain Rend, Wraiths gain Piercing and Djinn Sultans gain Giant Slayer.

Recruits join the visiting hero, then the stationed hero if the gate is empty. With neither hero present, troops join the town garrison. In the upgraded dwelling, choose the standard or elite portrait. Both ranks draw on the same weekly supply. **Recruit all** uses the selected ranks, defaulting to elite where available.

Once the matching dwelling is upgraded, click the **gold chevrons** on a troop portrait in either town army row, or choose **Upgrade** in the dwelling. Set the quantity and confirm the gold difference. Garrison troops can train without a hero. Training leaves the dwelling’s stock intact. A partial upgrade needs a free army slot or a matching elite stack. A whole stack can upgrade in place. Existing campaigns can use these upgrades.

**Divine Grace** lets each Seraph stack spend one action per battle to heal or resurrect a friendly stack. On its turn, choose **Heal** or press **H**. The picker previews the actual healing and units raised. Each living Seraph restores up to 100 HP, capped at the target’s starting strength. No hero mana is needed. Fallen troops return to their old position or the nearest free space that fits.

## Along the road

Each starting region has a striped **Marketplace** and two **habitats**. Visit the stalls to trade without building a town market. Hire archers, wolves, sprites, griffins or golems directly into a visiting hero’s army. Each habitat offers one creature type. All players share its stock, which increases every week.

**Dimension Doors** marked ↔ in blue allow return trips. Amber → marks a one-way entrance and ⇥ marks its exit. Select an entrance, then click again or press **M**. Crossing costs one movement point. Both ends must be clear of other heroes. After both ends are explored, the route planner can include the shortcut automatically.

Start a new game to generate these sites. Existing campaigns keep their map layouts.

Entering a town plays its faction’s theme. On the map, the selected hero hears nearby shores, mines, sawmills and markets. At sea, listen for the rigging and the wake.

### Underground routes

Start **Hollow Crown** to explore the flooded caldera or **Frostfire** to cross the ice galleries and volcanic rifts. Select a violet arch to travel through it. **U** changes the view while your hero stays in place. The underground pools and lava block travel. Look for dry crossings that link the galleries. Foundries provide the same weekly resource reward as surface windmills.

Existing saves keep their original routes and sites with updated rendering. Start a new campaign for the redesigned geography.

## Saves

The game autosaves after each completed day. Quick save and Save and quit also update the current checkpoint. **Load Game** lists up to two earlier automatic checkpoints when storage allows. **Continue** falls back to a valid backup if the current checkpoint is damaged.

Named slots, preferences and fastest victories live in the current browser profile and site origin. To move a campaign or keep an independent backup, use **Save game → Download file** and later **Load Game → Load file**. Browsing and exporting existing saves works without initializing the 3D renderer. The JSON file contains the campaign, selected hero and route destinations. Older version 1 saves start tracking totals on the day they resume.

## Build and verify

```sh
npm run typecheck
npm run smoke
npm run build
npm run preview
```

Publish the entire generated `dist/` directory at the root of a static site. Include the hashed assets and the `sfx/` and `music/` folders. Serve the site over HTTP or HTTPS. For a source-based Vite build use the lockfile, build command `npm run build` and output directory `dist`. The game uses bundled local artwork and sound. No generation credentials are needed to build or play.

The original town scores can be rendered offline with `python scripts/town-score.py` using NumPy, SciPy and FFmpeg. Running `node scripts/generate-sfx.mjs` lists missing effects. Adding `--generate` requests missing clips from ElevenLabs and consumes credits. Keep `ELEVENLABS_API_KEY` in the shell environment.

To rebuild the short battle victory cue from the included ElevenLabs brass recording, run this FFmpeg command from the project root. Only the finished MP3 ships with the game.

```sh
ffmpeg -y -i scripts/samples/victoryBrass.mp3 -af "asetrate=37084,aresample=44100,atempo=1.41,lowpass=f=1100,lowpass=f=2400,afade=t=in:d=0.055,afade=t=out:st=1.1:d=0.67" -t 1.78 -b:a 192k public/sfx/battleVictory.mp3
```

## Campaign diagnostics

```sh
npm run playtest -- river 84 0
npm run playtest -- all 84 0
npm run playtest -- all 84 all
```

The arguments select a map ID, a turn limit and a zero-based hero index within each faction. See `MAPS` in [mapgen.ts](src/game/mapgen.ts) for IDs. The first example runs 15 starts, the second 150 and the third 1,500. The last can take many minutes. Use `npm run --silent playtest` when redirecting the output to a JSON Lines file.

The test drives the player seat with the AI planner, checks weekly save round trips and emits a row per campaign. A null winner means the limit was reached. A campaign that completes 84 turns can report the start of day 85. The `idle` field counts the longest consecutive run of unchanged hero positions. The `quiet` field counts days since the last detected change to town owners, object count or hero experience at the end of the run.

See [the playtest review](REVIEW.md) for findings and remaining release risks, [art notes](src/art/README.md) for asset details and [the UI guide](AGENTS.md) for interaction conventions.
