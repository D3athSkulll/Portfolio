# Themes

One folder per theme. Folders are discovered automatically.

| File | What to edit there |
|---|---|
| `meta.json` | switcher label, order, base layout, boot-loader colours and text |
| `theme.css` | colour tokens, fonts, background and any extra CSS |
| `theme.ts` | all wording: menu labels, headings, status bar, ticker, optional background component |

Each folder is self-contained; nothing is shared between themes. `types.ts` documents every setting.
The blog does not use these themes: it has its own in [`../blog/`](../blog/).

## Add a theme

1. Copy a folder, e.g. `vim/` to `mytheme/`.
2. Set `id` in `meta.json` to the folder name, and change `label` and `order`.
3. In `theme.css`, rename every `data-theme="vim"` to `data-theme="mytheme"`.
4. Restart the dev server if the boot loader still shows the old colours.
