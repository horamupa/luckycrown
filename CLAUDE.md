# luckycrown.vip

Marketing site for two casino slot games that run on a watch: 88 Blessings (Apple Watch, App Store) and Lucky Crown (Wear OS, Google Play). "Lucky Crown" is also the name of the site itself. Static HTML, built by `build.ts`, published to GitHub Pages at https://luckycrown.vip.

## Deploy

- Push to `main` → `.github/workflows/pages.yml` runs `node build.ts` on Node 24 and publishes `dist/` to Pages. About a minute.
- Pages source is "GitHub Actions"; the domain `luckycrown.vip` and HTTPS live in the repo's Pages settings, `static/CNAME` mirrors it.
- `dist/` is never committed (`.gitignore`). Never commit built pages to the repo root: Pages does not serve the branch.
- Changing Pages settings needs admin rights on `horamupa/luckycrown`; collaborators only push.

## Layout

| Path | What |
| --- | --- |
| `site.json` | base URL, store links, contact email, site locales (order = language switcher order), guide order |
| `content/lang/<code>.json` | home page text per locale; every key of `en.json` must exist in every locale |
| `content/guides/<slug>.html` | English guide body; frontmatter in the first HTML comment: `title`, `description`, `date` |
| `src/templates/home.html` | home page, rendered once per locale |
| `src/templates/guide.html` | guide pages and `/guides/` index |
| `src/templates/privacy.html`, `terms.html` | legal pages, English only |
| `src/style.css` | shared CSS, inlined into every page; `{{root}}` works in it too (font URLs) |
| `static/` | copied to the site root as is: `assets/` icons, `assets/fonts/` self-hosted Alfa Slab One and Spline Sans (Latin only), `shots/<locale>/` screenshots, `CNAME` |
| `build.ts` | the whole build; no dependencies, no `package.json` |

## Output URLs

- `/` English home, `/<locale>/` other locales (e.g. `/de/`, `/pt-BR/`, `/zh-Hans/`), with `hreflang` alternates and `x-default` → `/`.
- `/guides/`, `/guides/<slug>/`, `/privacy/`, `/terms/`.
- `sitemap.xml`, `robots.txt`, `llms.txt`, `404.html` are generated in `build.ts`.
- English home redirects first-time visitors to their browser's locale; a click on a language link stores the choice in `localStorage.siteLang` and stops the redirect.

## Templates

- `{{key}}` is replaced from the locale JSON or from values set in `build.ts`. An unknown key fails the build.
- Links inside templates are relative and start with `{{root}}` (`""` on `/`, `../` on `/<locale>/`, `../../` in a guide). Never hard-code `/` paths: the same template renders at different depths.
- Guides may use `{{appstore}}` and `{{googleplay}}` in their body.

## Rules

- Guides: no em dash (—); the build fails with the line numbers. En dash (–) in ranges is fine.
- New guide: add the file and its slug to `site.json` → `guides`. The home list, `/guides/`, sitemap and `llms.txt` follow.
- Merged guide: delete the file, move its slug from `guides` to `redirects` in `site.json` (old slug → main guide). The build writes a redirect page that stays out of the sitemap.
- New locale: add `content/lang/<code>.json`, `static/shots/<code>/` with the files named in `build.ts` → `SHOTS` (four PNG screenshots and the hero as WebP: `cwebp -q 85 -m 6 02-wild-diamonds.png -o 02-wild-diamonds.webp`; the PNG stays for link previews), and the code to `site.json` → `locales`. Missing screenshots fail the build.
- New key on the home page: add it to every `content/lang/*.json`.
- Legal pages state facts about the apps (data collected, purchase handling). Change them only together with the apps' behaviour; bump the effective date.
- Names: the Apple Watch game is 88 Blessings, the Wear OS game is Lucky Crown. There is no Android phone version.
- Game features: state only what the live store listings say. No piggy bank, bonus wheel, missions, free-spin multipliers or Mini/Minor/Major jackpots. Do not quote RTP or claim independent spins for our own games.
- Every page states virtual coins only, no real-money gambling, 18+. Keep it.

## Local check

`node build.ts` (Node ≥ 22.18 or 23.6, type stripping) writes `dist/`. Preview with any static server from `dist/`, e.g. `python3 -m http.server -d dist`.
