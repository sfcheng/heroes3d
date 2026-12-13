# Mine portraits

The built-in imagegen tool created the original location portraits. The game uses `src/art/mines.webp`, a 4 × 2 sheet of 224 px squares. The first row contains the sawmill, ore pit, gold mine and alchemist’s lab. The second contains the sulfur dune, crystal cavern and gem pond. The last square is unused.

The portraits appear in the map tooltips. The 3D sites are modeled separately in `src/render/models.ts` to support camera rotation, lighting and animation.

## Generation prompt

```text
Create a single original high-end fantasy strategy game location portrait atlas. Wide landscape 2:1 canvas with exactly 4 columns x 2 rows of equal square, full-bleed illustrations, no borders, no labels, text, letters, numbers, watermarks, or people. Each square is an independent painted miniature architectural landscape, richly textured, sunlit with dramatic shadows, readable at small size. Three-quarter elevated isometric views, focus tightly on the featured structure, bold silhouette filling the square, glints and atmospheric perspective. Old-world handcrafted engineering and magic. No flags.
TOP ROW from left to right:
1. Sawmill, a woodland timber workshop with steep russet shingle gable and large wooden waterwheel on left and stacked cut logs, mossy forest in sunlight.
2. Iron ore pit, a deep open stepped slate grey quarry with tall angular black timber lifting derrick, hanging metal ore bucket and iron ore, cool grey mountain setting.
3. Gold mine, a black tunnel mouth with ornate gold trimmed masonry arch in a rugged ochre mountain, bright veins of gold, minecart full of sparkling gold nuggets on rails.
4. Mercury alchemist laboratory, a round ivory stone tower with a patinated teal copper dome, brass pipes, distilling silver liquid into blue glass vessels.
BOTTOM ROW left to right:
1. Sulfur dune, a barren hill of sulfur with bright yellow mineral spires, glowing amber volcanic fumaroles and a few wisps of steam, dark basalt ground.
2. Crystal cavern, natural dramatic dark rocky cave with very large luminous crimson faceted ruby crystal spires growing from rock, magenta rim light.
3. Gem pond, beautiful turquoise pool encircled by tall clusters of emerald green, violet and blue cut precious gems, mossy stones and small waterfall.
4. A medieval wooden treasure chest trimmed in gold brimming with colorful precious stones near an oak stump in a forest.
Precisely aligned grid cuts at 25%, 50%, 75% width and 50% height. Each cell clearly separate; same painterly art direction across all cells.
```
