# Themes

One folder per theme. Folders are discovered automatically.

| File | What to edit there |
|---|---|
| `meta.json` | switcher label, order, base layout, boot-loader colours and text |
| `theme.css` | colour tokens, fonts, background and any extra CSS |
| `theme.ts` | wording: menu labels, headings, status bar, optional background component |

Shared pieces live in `base/`: `vim.css` (layout rules for `"base": "vim"`) and
`strings.ts` (default wording). `types.ts` documents every setting.

## Add a theme

1. Copy a folder, e.g. `vim/` to `mytheme/`.
2. Set `id` in `meta.json` to the folder name, and change `label` and `order`.
3. In `theme.css`, rename every `data-theme="vim"` to `data-theme="mytheme"`.
4. Restart the dev server if the boot loader still shows the old colours.
