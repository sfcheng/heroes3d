# Spell and building artwork

The built-in imagegen tool produced the three original sheets below. The game uses local WebP versions. Artwork order is fixed in `src/ui/illustrations.ts`. Haven and Inferno each use the first 19 cells of their own sheet. The final fountain cell is unused.

The 6 × 6 ImageGen sheet `src/art/faction-buildings.webp` depicts Sylvan, Necropolis and Academy in that order. Each faction occupies two rows. The first shows four hall upgrades, the tavern and the market. The second shows the three fortifications and three guild levels. Dwellings use the separate faction portrait sheets documented in `README.md`.

`src/art/resources.webp` is a separate strip rendered from the seven game models in `src/render/models.ts` in resource order, from gold to gems.

## Generation prompts

### src/art/spells.webp

Original fantasy strategy RPG spell icon atlas. One landscape 4:3 image, a PERFECT EDGE TO EDGE RECTANGULAR GRID of 4 columns by 3 rows, exactly twelve SQUARE painted icons, no margins, no cell frames, no gutters, no letters, no numbers, no words. Deep dark contrasting backgrounds. Each icon a single very large centered magical symbol or magical object filling 80% of its square, epic realistic hand painted high fantasy oil illustration, brilliant intricate effects and focused lighting, beautiful textures and bold silhouette readable small. No motifs cross between squares. Precise order left to right:
TOP ROW: (1) brilliant icy cyan arrow of light streaking diagonally up right in dark blue sky, (2) single golden winged boot flying in golden speed trails, (3) ancient hourglass in icy blue slowing mist, (4) upright holy silver broadsword radiating golden sunrays.
MIDDLE ROW: (1) massive clenched craggy granite fist with glowing cracks in brown dust, (2) sinister purple spectral skull in violet smoke, (3) forked white lightning bolt striking stormy blue ground, (4) luminous emerald healing hands cupping a radiant leaf in green light.
BOTTOM ROW: (1) blazing orange fireball with flame trail against black and red, (2) brilliant golden angel wings rising around a radiant human silhouette, (3) black hole swirling implosion of hot magenta cosmic energy sucking in fragments, (4) richly bound closed deep midnight blue medieval spellbook with gold filigree and sapphire centerpiece. Clean hand-painted premium game art. Keep boundaries precisely at quarter widths and one third heights.

### src/art/haven-buildings.webp

Original premium fantasy strategy game building portrait atlas. A landscape 5:4 image of EXACTLY 20 distinct architecture paintings, in a strict regular 5 COLUMN x 4 ROW grid of equal square cells, edge-to-edge absolutely no margins or gutters, no frames, NO TEXT, numbers or signs. Each square is an independent detailed full bleed portrait of ONE different building in the same sunlit green hill kingdom, pale limestone and half timbered houses, slate blue steep roofs, royal blue banners, golden trim, daylight clouds. Beautiful realistic high fantasy painterly game concept art, strong rim lighting, crisp texture, cinematic rich saturated color. Slightly elevated three quarter view of each exterior, strong clear silhouette of building fills 80% of EACH cell, distinctly recognizable at thumbnail size. No people, no characters or portraits. Evenly spaced EXACT order left to right:
Row 1: small rustic village hall, larger town hall with clock tower, grand city hall with columns and central dome, massive luxurious royal capitol palace with grand stairs, cozy timber tavern with warm lanterns and barrel.
Row 2: colorful tented market stalls, low defensive fort with palisade, twin battlement towers of a citadel, enormous many-towered formidable castle, lone small stone wizard tower glowing blue.
Row 3: taller arcane wizard observatory with violet crystal, majestic three spired grand mage guild with giant floating magical orb, thatched peasant huts, archery range with round red and white targets, military barracks with training courtyard and blue shields.
Row 4: tall mountain griffin tower with giant eagle statue, serene monastery chapel with stained glass, jousting tournament arena with striped tents and heraldry, celestial marble altar of light with enormous angel wings and rays of sun, and finally a stone fountain. Ensure five paintings in EACH of the four horizontal rows.

### src/art/inferno-buildings.webp

Original premium fantasy strategy game building portrait atlas. A landscape 5:4 image of EXACTLY 20 distinct architecture paintings, in a strict regular 5 COLUMN x 4 ROW grid of equal square cells, edge-to-edge absolutely no margins or gutters, no frames, NO TEXT, numbers or signs. Each square is an independent detailed full bleed portrait of ONE different building in the same volcanic infernal kingdom, obsidian basalt, sharp gothic spires, black iron, scarlet silk, glowing molten orange light, copper and dark purple twilight skies. Beautiful realistic high fantasy painterly game concept art, strong rim lighting, crisp texture, cinematic rich saturated color. Slightly elevated three quarter view of each exterior, strong clear silhouette of building fills 80% of EACH cell, distinctly recognizable at thumbnail size. No people, no characters or portraits. Evenly spaced EXACT order left to right:
Row 1: small rustic village hall, larger town hall with clock tower, grand city hall with columns and central dome, massive luxurious royal capitol palace with grand stairs, cozy timber tavern with warm lanterns and barrel.
Row 2: colorful tented market stalls, low defensive fort with palisade, twin battlement towers of a citadel, enormous many-towered formidable castle, lone small stone wizard tower glowing blue.
Row 3: taller arcane wizard observatory with violet crystal, majestic three spired grand mage guild with giant floating magical orb, imp crucible with huge glowing cauldron, horned demon summoning gateway with red portal, hellhound kennels with barred cages and chains.
Row 4: luxurious purple palace of temptation with silk drapes, hell stables with black horse emblem in flames, sacrificial pit with fiery round arena and stone spikes, colossal devil spire with glowing crimson crystal and curved horns, and finally a stone fountain. Ensure five paintings in EACH of the four horizontal rows.
