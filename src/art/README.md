# Realms of Valor art

The elemental skill icons use `elements.webp`, a 2 × 2 atlas made with built-in ImageGen. The level-up and hero screens share the same row order of Fire, Water, Air and Earth.

The underground floor uses `cave-floor.webp`, an original top-down ImageGen scan-style texture of worn slate-grey limestone with calcite seams, grit and accumulated silt. The generator supplied a single square image. It is stored as WebP and loaded for two-level campaigns. The renderer blends the margins and derives relief from the image. The cave shader rotates two exposures and mixes rock, damp sediment, ice and molten basalt in world space. Cliffs, crystal growths and fungi are procedural 3D meshes.

The campaign results use `epilogue.webp`, a two-row panoramic atlas made with ImageGen for this game. The upper half depicts the capital at sunrise after victory. The lower half shows the same realm at dusk after defeat. The two halves share a blue banner bearing a gold sun. The results panel selects the appropriate half with CSS. Text, campaign statistics and controls are live interface elements.

The four original texture sheets were made with built-in ImageGen and are stored in this directory as WebP. The renderer reads surfaces in a 4 by 4 grid, terrain and branches in 2 by 2 grids and portraits in a 5 by 5 grid. The cell order is part of the asset format. See [Spell and building artwork](spellbook-and-town.md) for the additional atlases and resource strip.

The shipyard icon `boat.webp` is an orthographic render of the game's own `sailingShip` model in its moored colors.

## Generation prompts

**Adventure spells** (`travel.webp`, built-in ImageGen)

A landscape 3:2 game icon sprite sheet of six polished fantasy adventure magic icons. EXACTLY THREE columns by TWO rows of equal square images. Crisp seams at exact thirds horizontally and half vertically, NO frames NO margins NO gutters NO text. Each square a single bold legible centered shape with rich hand painted fantasy lighting, jewel tones against a dark background, big subject in the middle 80%, readable at 60px. Top left: magical tiny wooden sailboat with brilliant glowing blue sails riding a curling wave. Top middle: gold castle with three bright spires emerging from a luminous green portal. Top right: oval violet dimensional portal with swirling purple starlight and dark center. Bottom left: a single feathered white wing soaring through turquoise sky. Bottom middle: single gold leather boot walking on top of luminous deep blue water with concentric ripples. Bottom right: gold compass rose on dark parchment. No people, no text, no borders or separators.

**Elemental magic**

Generate a square 2x2 game icon sprite atlas, no gutters no borders no text. EXACT four equal squares with seams at 50%, each has one very bold distinct centered readable magical elemental glyph rendered as realistic fantasy elemental matter, high contrast on dark near black backgrounds, exquisite game art. Top left brilliant orange red flame with golden core, top right single rich sapphire blue water droplet rising from a turquoise splash, bottom left silvery white twisting air tornado on smoky dark teal sky, bottom right mossy jagged rock mountain peak erupting with emerald green crystals and vines. Fill the individual squares, silhouettes legible at 48 pixels. No frames, no lettering, no characters.

### Factions and title screen

The title landscape in `realms.webp` leaves a dark forest on the left for the menu. The artwork is anchored on the right to keep the mounted rider in view.

The new ImageGen portrait sheets use row-major order. In `champions.webp` the four columns and three rows hold six Haven heroes followed by six Inferno heroes. The original eight heroes remain in `portraits.webp`.

Each of `sylvan.webp`, `necropolis.webp` and `academy.webp` has five columns and five rows. Cells 0–9 are heroes, 10–16 are creatures by tier, 17–23 are their dwellings, and 24 is the faction skyline. The layout is used by `render/portraits.ts`, `ui/illustrations.ts` and `ui/menu.css`.

### artifacts.webp

Original transparent ImageGen sheet with twelve individually painted relics in a four-column grid. The silhouettes, materials and gemstones distinguish each item at map scale. Bounds in `artifacts.ts` are shared by the hero screen, pickup, hover and map pedestal.

### basalt.webp

Original square ImageGen albedo of a volcanic plain seen directly overhead in overcast light. Angular charcoal basalt shelves emerge from winding channels of windblown taupe ash, with fine cinder gravel, iron oxide streaks and dark fissures. The renderer blends the margins, derives the normal map, and layers rotated samples at two scales on volcanic maps and battlefields.

### branches.webp

A perfectly square, transparent PNG texture atlas for realistic 3D game foliage cards. EXACTLY four separate single botanical branch cutouts arranged as two rows, two columns, 2x2 evenly divided square grid. No borders, no visible cells, no labels. Each of the four branches fits inside its own quadrant with 4 percent transparent margins, no overlaps between assets. All have a SHORT stem at the bottom center of their quadrant pointing toward the TOP of their quadrant and spreading into an irregular upward fan, shown directly from above, bright natural soft diffuse studio light, no cast shadows. They should fill most of their quadrant. LEFT COLUMN TWO ASSETS: A spruce branch, one flat outward spreading triangular deep pine green bough with 13 or more distinct side branchlets along a central woody leafy twig. Natural air gaps between branches, with dense sharp tiny individual evergreen needles, forest green with yellow green tips. Top left darker blue-green spruce, bottom left lighter warm pine green. RIGHT COLUMN TWO ASSETS: Two realistic broadleaf oak tree leafy branch sprays, each a rounded branching cloud of about 100 individually visible clustered small vivid green leaves, irregular silhouette, summer foliage, tip light, dense overlapping leaves, natural gaps and bare edges. Top right warm green oak leaves, bottom right slightly darker mixed olive and green. Only four individual branch sprays on real alpha transparency. No trees, no scenery. True photographic texture detail, sharp focus throughout, full color, clean cutout.

### terrain.webp

Make a perfectly square 2048x2048 full-bleed 2 by 2 texture atlas of FOUR distinct realistic photographic game-ready natural ground textures, each quadrant precisely 50% width/height. Absolutely NO borders, no gaps, no text, NO gradients/vignetting. All four directly vertical orthographic downward scans of four-meter by four-meter patches, even neutral diffuse daylight, all seamless tileable high detail PBR albedo. Top left = luscious irregular sunlit late spring meadow grass, moss and micro clover intermingled with warm olive highlights and deeper forest-green, natural varied grass lengths and tiny pale flecks of seed heads, fine micro details, no dirt patches or flowers. Top right = warm earthy tawny packed trail soil mottled fine gravel, dust, scattered tiny chips of sandstone, scuffs, tasteful muted sandy brown and ochre, no plants. Bottom left = hand-laid weathered medieval light warm grey limestone cobblestone paving, ca 14 uneven worn blocks across, in roughly staggered horizontal rows, broken corners, earthy grout, moss in cracks, variation of sizes and tones. Bottom right = weathered craggy grey slate mountainside rock fissures, pale quartz veins, patches of pale lichen, muted moss, natural clefts, high frequency fractured rocky character. Make each quadrant one single consistent texture tile with no objects sticking up, no directional shadows, no perspective, no frame, identical scale across textures. Full bleed, sharp AAA fantasy world art quality.

### surfaces.webp

Generate a square 2048x2048 texture atlas sheet for a realistic medieval fantasy 3D game. 4 columns by 4 rows of EXACTLY 16 equal squares edge-to-edge, each 25% width & 25% height, no gaps, no borders, NO text. Each square contains a separate greyscale seamless physical material sample scanned flat and evenly lit, diffuse albedo map for tinting, brilliant silver to light grey with fine darker relief texture. Extremely high definition artisan detail with light and dark value variation inside each realistic material sample. Straight down orthographic, NO perspective, NO vignette. Follow this exact order reading across.
ROW ONE: 1. weathered horizontal wood planks, fine grain; 2. deeply grooved vertical oak bark; 3. ashlar limestone wall masonry in staggered rows of uneven weathered rectangular stones with mortar; 4. polished brushed steel armour panel with elegant silver engraved curling acanthus, subtle battle scratches, sparse engraved ornamental edging along top and bottom.
ROW TWO: 1. luxurious woven brocade cloth tapestry, delicate scrolling floral damask textile, densely woven trim band along bottom hem; 2. pebbled worn leather with two fine stitched seams along edges; 3. pale subtle skin pores with almost no contrast; 4. light shaggy moss.
ROW THREE: 1. roof of overlapping rounded medieval clay shingles in horizontal rows with sharp curved relief; 2. ornate goldsmith's embossed precious metal filigree and beaded edging, bright greyscale; 3. pale softly mottled bleached bone; 4. one elegant long feather straight vertical macro texture, central shaft and fine rows of down-pointing barbs covering whole tile.
ROW FOUR: 1. grey wolf fur growing DOWN in fine organic clumps, sharp detail; 2. interlocking dragon hide, overlapping reptile scales pointing downward, convex glints, about 10 scales across; 3. finely veined leathery membranous skin like bat wing, elegant raised branching veins; 4. fine linked metal chainmail textile.
Keep values mostly bright, greyscale only. No objects, no tokens, no lettering, no numbers and no mockup -- only 16 separate square texture swatches as seamless as possible.

### masonry.webp

Original 2×2 architectural texture sheet. The top row contains stone and roof tiles. The lower row contains timber and decorative metal. The town renderer packs luminance into red and relief slopes into green and blue, then applies faction colors to the modeled surfaces.

### armory.webp

Built-in image generation, transparent background. Final prompt

Single transparent game UI asset, tall portrait canvas. Create an original realistic dark fantasy armory mannequin for the equipment screen of a strategy RPG. One adult human figure facing EXACTLY straight forward, upright neutral stance, head to toe entirely in frame, arms slightly away from the body with empty relaxed hands near the upper thighs, feet shoulder-width apart, well separated legs, symmetrical and anatomically proportioned. Beautiful anonymous closed steel great helm with a narrow dark visor, no exposed skin, engraved blued steel pauldrons, elegant fitted plate cuirass, gauntlets, tan leather waist belt with central brass buckle, short split leather tassets over dark trousers, articulated knee guards, greaves and steel boots. Delicate aged gold trim on gunmetal and silver. Readable contours, crisp painted metal highlights and ambient shadows, dramatic rim light, detailed lush painterly medieval fantasy inventory illustration, legible at a small size. No cape, no weapons, no shield, no horns, no scenery, no UI, no text, no markings or callouts, no pedestal or floor. Isolated on true transparent background. Center the figure and fill 94 percent of image height with narrow margins over helmet and below boots.

### portraits.webp

A single full bleed perfectly square 2048 x 2048 fantasy game portrait atlas. EXACTLY 5 columns by 5 rows, 25 equal-sized square portrait cells. No margins, no gutters, no borders, NO letters, text or numbers. Each portrait is an INDIVIDUAL head and shoulders of a different original medieval fantasy character. Tight bust framing, ultra-detailed realistic oil-painted high fantasy RPG character illustrations with dramatic rim light, collectible card art quality, battle worn, elegant design, serious, realistic anatomy, richly rendered skin and patinated textures, sparkling eyes, live expressions. Every head centered, fills the cell, looking slightly towards the viewer. Faces well lit against deep smoky jewel tone backgrounds, blue dusk for human knights and holy creatures, red ember glow for infernal creatures. Be rigorous about the following grid placement. Each row exactly one fifth of image height.
ROW 1 from left: 1. imposing knight wearing CLOSED ornate gold-and-steel full face helmet with narrow shadowed eyeslit and dark blue plume, deep blue tabard. 2. fair platinum blonde adult lady knight, gold circlet with sapphire, rose red cloak, engraved armor. 3. older wise man with ivory beard and rich golden yellow hood, priestly white armor. 4. adult female forest captain, dark hair, dark green hood, gold clasps. 5. scarlet skinned middle-aged male demon king with massive curling black horns, amber eyes, tusks, black goatee.
ROW 2: 1. purple-armored female sorceress with dark violet hair, reddish skin and arching black horns, pink glowing jewel. 2. terrifying male horned demon in black iron mask over lower face with glowing scarlet eyes. 3. red skinned demon queen, golden hair, horns, diadem. 4. weathered brown bearded human farmer in a broad brim straw hat. 5. young male ranger in dark green hood, leather armor.
ROW 3: 1. silver knight in closed steel medieval helmet with bright red crest plume. 2. majestic griffin with white eagle head, hooked gold beak. 3. mature silver bearded priest in white and golden robes with yellow cowl. 4. mounted knight in steel helm with tall blue horsehair plume next to white horse head. 5. androgynous adult golden haired angel with gold halo and snow-white wings.
ROW 4: 1. tiny snarling bright red bat-winged imp with big pointed ears and horns. 2. muscular red bull demon with thick curved horns. 3. black wolf hellhound with fiery orange eyes and embers. 4. adult pale rose female demon with burgundy hair, black horns and crimson high collar armor. 5. black nightmare horse with blazing orange fire mane.
ROW 5: 1. maroon horned elder demon with long ash beard and purple robe. 2. towering horned male devil, crimson and charcoal armor and leathery bat wings. 3. realistic wild grey wolf, amber eyes, thick grey fur. 4. hulking fantasy grey stone golem with craggy angular stone head and glowing cyan eyes. 5. obsidian black DRAGON's scaled long reptile head, dark violet spines and red eyes.
Maintain 25 separate portraits, 5 by 5 exactly, all depicted in their own square. No typographic content of any kind.
