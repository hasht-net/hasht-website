# Website translations

`locales/en.json` is the source catalog. For a new translation, copy it to the
matching filename and translate values, not keys:

| Language | File |
| --- | --- |
| German | `locales/de.json` |
| Spanish | `locales/es.json` |
| French | `locales/fr.json` |
| Portuguese (Brazil) | `locales/pt-BR.json` |
| Japanese | `locales/ja.json` |

Keep placeholders such as `{language}` and `{version}` in the translated text.
Numbered placeholders such as `<1>linked text</1>` preserve existing HTML
elements. Translate their text and move entire placeholders where needed, but
keep their numbering and nesting. Keep stand-alone placeholders such as
`<2/>` intact. In English, the catalog matches the static HTML so pages remain
usable without JavaScript.

Run `node --test tests/*.test.cjs`, then serve the repository root and visit a
page with `?lang=<tag>` to preview. Missing, incomplete, or invalid catalogs
fall back to English. Available non-English translations show an AI beta notice
and a switch back to the original English site.
