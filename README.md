# luckycrown.vip

Push to `main` and GitHub Actions builds the site and publishes it to https://luckycrown.vip in about a minute. Nothing to install or run locally.

## Where things are

| What | File |
| --- | --- |
| Home page text, one file per language | `content/lang/<code>.json` |
| Guides (English) | `content/guides/<slug>.html`, frontmatter `title`, `description`, `date` in the first comment |
| Guide order, languages, store links | `site.json` |
| Page layouts | `src/templates/home.html`, `guide.html`, `privacy.html`, `terms.html` |
| Styles | `src/style.css` |
| Images, screenshots, domain | `static/` (copied as is) |

## Rules

- A new guide needs its file in `content/guides/` and its slug in `site.json` → `guides`.
- A new language needs `content/lang/<code>.json` with every key of `en.json`, screenshots in `static/shots/<code>/`, and the code in `site.json` → `locales`.
- No em dash (—) in guides: the build fails and names the line.
- `{{key}}` in templates is replaced from the language file or the build; an unknown key fails the build.

## Preview locally (optional)

`node build.ts` (Node 24+) writes the site to `dist/`.
