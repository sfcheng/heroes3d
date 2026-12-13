# Hero upgrade icons

The built-in imagegen tool generated the original artwork. The game uses `src/art/upgrades.webp`, a 1024 × 768 sheet of 256 px squares. The order is defined in `src/ui/illustrations.ts`.

| Column 1 | Column 2 | Column 3 | Column 4 |
| --- | --- | --- | --- |
| Offense | Archery | Defense skill | Logistics |
| Leadership | Luck | Sorcery | Enlightenment |
| Attack | Defense stat | Spellpower | Knowledge |

## Generation prompt

```text
Make an original polished high fantasy strategy game skill icon sprite atlas, one landscape 4:3 image with EXACTLY 12 SQUARE illustrations, strict 4 columns by 3 rows, equal size no margins. No frames, dividers, gaps, graphic labels, numbers, letters, text or watermarks. Each square an independent hand-painted premium fantasy game inventory icon with one distinct centered large symbolic object filling 80% of square, bold silhouette readable small, realistic richly detailed materials, gleaming gold accents, deep painterly shadows, brilliant colored magical rim light and atmospheric motes, contrasting dark backgrounds unique to each cell. No humans. Exact row-major order:
TOP ROW of four: 1 Two crossed silver knight swords gleaming in fiery red sparks. 2 Elegant golden archer's bow with a single feathered arrow against an emerald forest glow. 3 Magnificent heraldic royal blue kite shield with a sculpted golden lion and a golden rim, cool blue light. 4 Worn leather traveling boot with tiny white feathered wings and a swirling amber dust trail.
MIDDLE ROW of four: 1 Waving crimson royal standard with golden lion heraldry, glorious sun rays. 2 A single luminous four-leaf green clover on dark green, flecks of gold. 3 Dark gold wizard's staff with a radiant amethyst orb and curling violet lightning. 4 Glowing open ancient book, illuminated gold-edged parchment pages, bright golden-white star of knowledge above it with radiating golden light against dark teal.
BOTTOM ROW of four: 1 A single upright ornate steel broadsword with ruby hilt in orange light. 2 A polished full silver knight greathelm with a royal blue plume against steel blue. 3 A blazing bright blue electric arcane orb floating inside a magic circle. 4 A beautiful gold feather quill and inkwell on a rolled parchment scroll in warm ivory light.
Keep every object fully inside its own square and separate. Cell boundaries must line up exactly at 25%, 50%, 75% horizontally, 33.33%, 66.66% vertically.
```
