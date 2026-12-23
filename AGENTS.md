# Game UI design

- Use recognizable icons and short labels throughout the game. Keep essential values such as rank, cost and availability visible. Save explanations for inspection.
- Reuse the same icon for a skill, stat or upgrade wherever it appears.
- Make detailed icons recognizable at normal zoom. Aim for 48–56 px for primary stats on detail screens. Reflow the layout on narrow screens before shrinking artwork, and keep values and labels clear of the image.
- Right-clicking an upgrade icon opens its details. Show the effect and the current and proposed values when relevant. Left-click selects an available upgrade.
- Inspecting or closing details must preserve the pending choice and spend nothing. Support Escape to return, Shift+F10 for keyboard inspection and an info control on touchscreens.
- Separate automatic rewards from choices. Give available choices equal visual weight unless there is a meaningful distinction.

The level-up screen in `src/ui/levelUp.ts` and `src/ui/levelUp.css` illustrates this pattern.
