# Realms of Valor • Playtest review

## Underground revision · December 15, 2026

Hollow Crown and Frostfire now generate different gallery networks. New campaigns use new terrain and site placements. Existing saves keep their tile arrays. The earlier desktop review and its 84-turn balance figures below predate this change.

- A separate flood fill restricted to each lower level reached every walkable tile, all underground sites and eight stairways per map. Frostfire had 3,671 connected tiles and Hollow Crown had 4,639. This check examines physical access before accounting for enemies.
- Chrome verified the Hollow Crown descent, switching levels, saving underground, reloading and fighting a manual battle. Edge loaded a save made by the earlier generator for each map and returned the hero to the surface in one step.
- A 35-turn simulation covered the first hero of all five factions at each difficulty on both maps. All 30 passed their checks, including weekly saves while active. Five games ended within the limit. Longer balance comparisons remain open.
- The production build and smoke suite passed. The deferred game bundle still triggers the Vite size warning. The new 501 kB WebP texture loads for two-level campaigns.

## December 15, 2026 · Desktop release review

**Verdict** — Ready for a desktop playtest. The clearest gains are the shorter startup, recoverable saves and control over the opening battle formation. Commercial release still needs human balance tests, a device matrix and a review of the asset rights.

### What changed in play

| Finding | Change | Check |
| --- | --- | --- |
| Players waited for the whole game before reaching the title. | Load the renderer when a game starts. Load audio by scene and keep saves accessible independently. | Local Chrome production build requested approximately 564 kB before interaction, down from 9,610 kB. The setup screen fetched just the click sound. |
| A single bad autosave could strand a campaign. | Two rotating backups, quick save, a visible checkpoint history and automatic recovery. | A corrupt day-three checkpoint recovered day two. Manual JSON export and import preserved state. A damaged import kept the running game open. |
| Hero selection concealed the starting army and abilities. | Display starting ranges and open creature, skill and spell details from the selection screen. Reuse the creature card in army and town views. | Opened every faction roster and creature card. All five rosters showed ten unique portrait images. |
| The opening battle position was fixed. | Place troops before committing to combat. Display real obstacles and fortifications and honor large units' full footprint. | A changed formation survived rejecting the quick simulation. A defending Griffin occupied four tiles in its chosen position. |
| Turn order and troop growth were hard to read. | Add a round and actor indicator, inspectable initiative portraits, a scrollable combat log and a weekly report with direct town links. | The four dwellings in an Academy test added 64 troops, matching the report and the town inventory. |
| Campaign endings offered little feedback. | Illustrated results, eight campaign totals, original starting choices on replay and fastest victories by map and difficulty. | Controlled victory and defeat scenarios verified replay, the seven-day defeat explanation and difficulty-specific records. |
| Reloading repeatedly retained map resources. | Release baked scenery, mine flags, battle geometry and shadow targets when leaving a view. | On Crown Isle, four town visits and reloads held steady at 69 geometries and 23 textures after warm-up. Previously each reload added seven geometries. |
| Slower machines and new players needed more control. | Offer three graphics presets, battle and enemy movement speeds, contextual F1 help and dismissible first-day tips. | Switched presets at 1.5 device scale. Camera tracking stopped when an enemy left explored ground. |

### Progression and balance

The pre-tuning run covered 10 maps × 50 starting heroes × 3 difficulties. All 1,500 runs completed their checks. 1,389 reached an outcome within 84 turns. Of the 111 still playing, 90 were on Frostfire or Hollow Crown. Every active campaign checked its save and restore state weekly.

On Twin Fords two heroes could repeatedly pass one another and retake the same empty town. A simulated player on Shattered Sea could also plan a boat purchase without the necessary resources. The revised planner routes around unaffordable crossings and prioritizes intercepting nearby invaders once rivals go on the offensive.

| Matched starts | Original unfinished | Hold every captured gate | Hold and intercept | Intercept without mandatory hold |
| --- | ---: | ---: | ---: | ---: |
| Twin Fords · 150 | 1 | 62 | 6 | 0 |
| Shattered Sea · 150 | 13 | 46 | 29 | 2 |

All three alternatives include the boat affordability correction. A separate all-map rerun with hero indices 0 and 5 covered 300 starts. The original planner left 16 unresolved. The revised planner left 12, all on the two largest maps. These samples overlap the two-map comparison. The original Farid / Twin Fords / Easy case ended on day 107 when extended, and on day 43 with interception.

The simulations use the same planning code for the human seat and all rivals. The starting resources, geography, faction and turn order differ. Outcomes measure progression and highlight balance questions. High Pass favored the starting seat and Shattered Sea remained challenging. Human win rates and perceived difficulty remain unknown.

### Verification and limits

- **Browser runs.** Local headless Chrome and Edge with software WebGL. Tested the main desktop flows and compact 800 × 540 layouts. Edge saved a route, reloaded, walked to the chest, collected 1,000 gold and ended the day. A simulated WebGL failure still allowed save export. Phone-width setup received a layout check only.
- **Measurements.** Resource sizes use summed decoded resource body sizes recorded before interaction, excluding the HTML document. These figures do not estimate internet transfer times. Nearby route queries on the largest starting map fell from about 6.8 ms to 0.4 ms in a local Node microbenchmark. Full-map AI searches still explore all reachable tiles.
- **Automated checks.** The suite covers 1,444 creature matchups, 80 hero battles, ten maps and six additional seeds. New checks cover storage failure, legacy snapshots, weekly growth, deployment overlap, turn order, quick battle determinism and route consistency. Reproduction commands are in [README.md](README.md).
- **Before selling.** Playtest with new and experienced players. Check sustained frame times on physical low-end and high-density devices, real touch controls, Safari and Firefox, long campaigns with multiple AI rivals and audio mixes. Verify rights and credits for distributed art, fonts and sound. The deferred application bundle still triggers Vite's size warning. Saves and records are local to the browser.

### Production package

The production output occupied roughly 14 MiB on disk, including 22 WebP images and 55 MP3 clips. Chrome decoded every image and sound from the local production server. All 55 sound names matched the game's cue list and each clip had a non-silent signal. This checks for missing or unreadable files. Listening tests are still needed for perceived volume and repetition.

### Repeating the desktop checks

Run `npm run build` followed by `npm run preview`. Start with a fresh browser profile so that the test does not replace a player's autosave. Use the same local address for every reload.

| Try this | Expected result |
| --- | --- |
| From the title, open Load Game, Settings and How to play in turn. Click each heading and press Escape. | Each panel closes and focus returns to its own title-screen button. Clicking the dimmed area keeps the volume slider focused. |
| In a test profile, choose Performance, 4× battle speed, Instant rival movement and tips Off. With the volume slider focused, press Home, then Right twice. Reload and open Settings. | Home mutes the game. All four preferences and 2% volume survive the reload. A new campaign opens without the first-day tip. |
| Start on Crown Isle, plan a route to a visible chest, quick save, reload and continue. Press M. | The route is still selected. Travel opens the reward choice once. Inspect the treasury before and after choosing gold. |
| Open Kingdom with K. Expand Campaign totals and open a town from its row. Close the town and use the hero row. | Eight totals fit at 800 × 540 for the starting kingdom. Both links navigate and the map accepts input again. |
| Note available recruits at the end of day seven. Open the town from the weekly report, inspect a troop and return. | The increase matches the report for each dwelling. Inspection spends no resources. |
| Move a stack before combat, request a quick battle, then fight manually. Inspect the turn order and use W on a fresh stack. | The chosen position carries into battle. The preview has spent no troops. The waiting stack moves to the back of the round and cannot wait again that round. |

For the next human playtest, give new players just the goal of capturing a rival town. Record where they first ask for help, when they discover troop recruitment and which losses they cannot explain. On the two largest maps, ask experienced players to note turns spent searching for the final rival and whether they have meaningful choices during the pursuit.

## Earlier review

### Verdict

The game is strongest when a location suggests a decision. From the first castle, the player can see a chest, resources and roads branching into the fog. The town carries that idea further. Its buildings are both scenery and controls. The weakest moments came when decisions depended on information scattered across several screens, or when the game demanded a full tactical encounter for a nearly certain victory.

The revision concentrates on keeping consequential decisions visible and making routine turns shorter.

### Findings and changes

| Area | Playtest finding | Revision |
| --- | --- | --- |
| Exploration | Route markers showed today's limit but left arrival and interception unclear. Reloading lost the destination. | Show the destination, estimated arrival, remaining movement and visible guard threat. Green markers show today's progress and amber marks later travel. Recompute routes from saved destinations. |
| Commitment | Clicking an enemy gate could send a hero into combat on the first click. | Enemy gates now preview a route before travel. An empty friendly gate still sends the hero straight into town. |
| Strategy | On larger maps, checking recruits, construction and hero readiness required repeated town visits. Losing the last town started a deadline with little feedback. | Kingdom shows daily income, available troops, garrisons, building status, field heroes and surviving rivals. Town and hero rows navigate directly. The map warns when the seven-day deadline is running. |
| Recruitment | Recruit all concealed the total bill. This could consume resources needed for construction. | Quote the affordable count and price before purchase. The calculation shares the purchase order and respects army slots. Hover for the troop mix. |
| Battle pacing | Even a heavily outmatched guard required loading the battlefield or watching automated turns. | A pre-battle comparison offers manual combat or a Quick Battle simulation. Inspect losses, XP and mana before committing. Choosing manual combat preserves the initial state and random sequence. |
| Tactics | The unit panel displayed base stats even with a hero and buffs. Splash attacks could damage allies without a clear warning. | Show effective attack and defense, retaliation availability, secondary breath targets and area damage by stack. Move the panel away from the pointer. |
| Opponents | An early loss of the last town could leave an AI waiting for its normal offensive date past the elimination deadline. | Displaced armies prioritize reachable towns and take greater risks as the deadline approaches. Armies can intercept weaker invaders near home earlier. Breath attacks account for allied losses. |
| Controls and sound | At 800 × 540 the adventure actions fell below the screen and combat portraits covered the bottom row. Map scrolling and the spellbook shared S. Sound was all-or-nothing. | Compact layouts, a scrollable roster, distinct shortcuts, a cancelable quit dialog and a saved volume slider. |

## Controls

Use **K** for Kingdom and **B** for the adventure spellbook. **S** pans south on the map and opens the spellbook in combat. **M** follows a route. **Backspace** cancels it. In a battle briefing, **Fight** enters the battlefield immediately. **Quick battle** opens a proposed result. **Fight manually** discards that simulation.

### Evidence from the earlier build

Chrome playtests covered Crown Isle and Kingsfall, including town navigation, recruitment, route saving and loading, the spellbook, enemy turns, both Quick Battle choices, combat controls and volume persistence. A controlled encounter showed 300 XP and four mana spent. Accepting left the hero with six of ten mana and 300 XP. Starting manual combat instead preserved all ten mana.

The automated suite exercised 289 creature matchups, 80 hero battles, all seven scenarios and six additional seeds. The 13 simulated campaigns ended between days 25 and 49. These runs check progression and rules. They cannot establish competitive balance.

The next review should measure player win rates across starting heroes and difficulties, especially after the AI changes. The force bar estimates army strength and omits siege terrain. The production build still has a large initial JavaScript bundle. Cold-load performance on slower devices, phone layouts and subjective sound quality need separate testing.
