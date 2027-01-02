import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

type Dict = Record<string, string>

const ROOT = import.meta.dirname
const OUT = join(ROOT, "dist")

const config: {
  baseUrl: string
  appStoreUrl: string
  googlePlayUrl: string
  contactEmail: string
  locales: string[]
  guides: string[]
  redirects: Dict
} = JSON.parse(readFileSync(join(ROOT, "site.json"), "utf8"))

const BASE = config.baseUrl
const SHOTS = ["02-wild-diamonds.png", "02-wild-diamonds.webp", "08-wild-crown.png", "05-bottom-bells.png", "06-diamond-vault.png"]

const read = (path: string) => readFileSync(join(ROOT, path), "utf8")

const write = (path: string, content: string) => {
  const file = join(OUT, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

const render = (template: string, values: Dict) =>
  template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in values)) throw new Error(`missing template value: ${key}`)
    return values[key]
  })

const homePath = (code: string) => (code === "en" ? "" : `${code}/`)

const parseGuide = (slug: string) => {
  const raw = read(`content/guides/${slug}.html`)

  const dashLines = raw.split("\n").flatMap((line, i) => (line.includes("—") ? [i + 1] : []))
  if (dashLines.length) throw new Error(`em dash (—) in ${slug}.html, lines ${dashLines.join(", ")}`)

  const match = raw.match(/^\s*<!--\n([\s\S]*?)-->\n/)
  if (!match) throw new Error(`no frontmatter in ${slug}.html`)

  const meta: Dict = {}
  for (const line of match[1].trim().split("\n")) {
    const at = line.indexOf(":")
    meta[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }

  return { ...meta, slug, content: raw.slice(match[0].length) } as Dict
}

const gameJsonLd = (t: Dict, canonical: string) => ({
  "@type": ["VideoGame", "MobileApplication"],
  url: canonical,
  description: t.meta_desc,
  applicationCategory: "GameApplication",
  genre: "Casino",
  isAccessibleForFree: true,
  contentRating: "18+",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
})

const homeJsonLd = (t: Dict, canonical: string, ogImage: string, code: string) =>
  JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        ...gameJsonLd(t, canonical),
        name: "88 Blessings",
        image: ogImage,
        operatingSystem: "watchOS",
        installUrl: config.appStoreUrl,
      },
      {
        ...gameJsonLd(t, canonical),
        name: "Lucky Crown",
        operatingSystem: "Wear OS",
        installUrl: config.googlePlayUrl,
      },
      {
        "@type": "FAQPage",
        inLanguage: code,
        mainEntity: [1, 2, 3, 4, 5, 6].map((i) => ({
          "@type": "Question",
          name: t[`q${i}`],
          acceptedAnswer: { "@type": "Answer", text: t[`a${i}`] },
        })),
      },
    ],
  })

const guideJsonLd = (g: Dict, canonical: string, ogImage: string) =>
  JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: g.title,
        description: g.description,
        image: ogImage,
        datePublished: g.date,
        mainEntityOfPage: canonical,
        author: { "@type": "Organization", name: "Lucky Crown" },
        publisher: {
          "@type": "Organization",
          name: "Lucky Crown",
          logo: { "@type": "ImageObject", url: `${BASE}/assets/icon-180.png` },
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Lucky Crown", item: `${BASE}/` },
          { "@type": "ListItem", position: 2, name: "Guides", item: `${BASE}/guides/` },
          { "@type": "ListItem", position: 3, name: g.title, item: canonical },
        ],
      },
    ],
  })

const langScript = (code: string) => {
  const redirect =
    code === "en"
      ? `var L=${JSON.stringify(config.locales)};var s=null;try{s=localStorage.getItem("siteLang")}catch(e){}if(!s){var n=navigator.languages||[navigator.language||"en"];for(var i=0;i<n.length;i++){var l=n[i],b=l.split("-")[0],c=L.indexOf(l)>=0?l:b==="zh"?"zh-Hans":b==="pt"?"pt-BR":L.indexOf(b)>=0?b:null;if(c){if(c!=="en")location.replace(c+"/");break}}}`
      : ""

  return `<script>${redirect}document.querySelectorAll(".langs a").forEach(function(a){a.addEventListener("click",function(){try{localStorage.setItem("siteLang",a.getAttribute("hreflang"))}catch(e){}})})</script>`
}

const build = () => {
  const langs: Record<string, Dict> = {}
  for (const code of config.locales) langs[code] = JSON.parse(read(`content/lang/${code}.json`))

  const styleTpl = read("src/style.css")
  const css = (root: string) => render(styleTpl, { root })
  const homeTpl = read("src/templates/home.html")
  const guideTpl = read("src/templates/guide.html")
  const privacyTpl = read("src/templates/privacy.html")
  const termsTpl = read("src/templates/terms.html")
  const guides = config.guides.map(parseGuide)
  const stores = { appstore: config.appStoreUrl, googleplay: config.googlePlayUrl }
  const en = langs.en

  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })

  const hreflang = [
    ...config.locales.map((c) => `<link rel="alternate" hreflang="${c}" href="${BASE}/${homePath(c)}">`),
    `<link rel="alternate" hreflang="x-default" href="${BASE}/">`,
  ].join("\n")

  for (const code of config.locales) {
    const t = langs[code]
    const root = code === "en" ? "" : "../"
    const canonical = `${BASE}/${homePath(code)}`
    const ogImage = `${BASE}/shots/${code}/02-wild-diamonds.png`

    const langLinks = config.locales
      .map(
        (c) =>
          `<li><a href="${root + homePath(c) || "./"}" hreflang="${c}" lang="${c}"` +
          (c === code ? ' aria-current="page"' : "") +
          `>${langs[c].lang_name}</a></li>`,
      )
      .join("\n      ")

    const guideLinks = guides
      .map((g) => `<li><a href="${root}guides/${g.slug}/">${g.title}</a></li>`)
      .join("\n      ")

    write(
      `${homePath(code)}index.html`,
      render(homeTpl, {
        ...en,
        ...t,
        ...stores,
        lang: code,
        root,
        home: "./",
        canonical,
        hreflang,
        og_image: ogImage,
        jsonld: homeJsonLd(t, canonical, ogImage, code),
        css: css(root),
        lang_buttons: langLinks,
        guide_links: guideLinks,
        lang_redirect: langScript(code),
      }),
    )
  }

  const ogImage = `${BASE}/shots/en/02-wild-diamonds.png`

  for (const g of guides) {
    const canonical = `${BASE}/guides/${g.slug}/`
    write(
      `guides/${g.slug}/index.html`,
      render(guideTpl, {
        ...stores,
        title: g.title,
        description: g.description,
        canonical,
        og_image: ogImage,
        jsonld: guideJsonLd(g, canonical, ogImage),
        content: render(g.content, stores),
        css: css("../../"),
        root: "../../",
        disclaimer: en.disclaimer,
      }),
    )
  }

  for (const [from, to] of Object.entries(config.redirects)) {
    const target = guides.find((g) => g.slug === to)
    if (!target || config.guides.includes(from)) throw new Error(`bad redirect: ${from} -> ${to}`)
    const url = `${BASE}/guides/${to}/`
    write(
      `guides/${from}/index.html`,
      `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${target.title}</title>` +
        `<link rel="canonical" href="${url}"><meta http-equiv="refresh" content="0; url=${url}"></head>` +
        `<body><p><a href="${url}">${target.title}</a></p></body></html>\n`,
    )
  }

  const cards = guides
    .map((g) => `<article class="card"><h3><a href="${g.slug}/">${g.title}</a></h3><p>${g.description}</p></article>`)
    .join("\n")

  write(
    "guides/index.html",
    render(guideTpl, {
      ...stores,
      title: "Lucky Crown Guides: Casino Slots on Apple Watch and Wear OS",
      description:
        "Guides on playing free casino slots on Apple Watch and Wear OS watches: setup, offline play, symbols, free spins, RTP and more.",
      canonical: `${BASE}/guides/`,
      og_image: ogImage,
      jsonld: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Lucky Crown Guides",
        url: `${BASE}/guides/`,
        hasPart: guides.map((g) => ({ "@type": "Article", headline: g.title, url: `${BASE}/guides/${g.slug}/` })),
      }),
      content:
        "<h1>Lucky Crown Guides</h1>\n" +
        '<p class="sub">How to play casino slots on Apple Watch and on Android watches with Wear OS, how slot machines work, ' +
        "and what the symbols mean.</p>\n" +
        `<div class="guide-cards">${cards}</div>`,
      css: css("../"),
      root: "../",
      disclaimer: en.disclaimer,
    }),
  )

  write("privacy/index.html", render(privacyTpl, { css: css("../"), root: "../", canonical: `${BASE}/privacy/`, og_image: ogImage }))
  write("terms/index.html", render(termsTpl, { css: css("../"), root: "../", canonical: `${BASE}/terms/`, og_image: ogImage }))

  cpSync(join(ROOT, "static"), OUT, { recursive: true })

  for (const code of config.locales) {
    for (const shot of SHOTS) {
      readFileSync(join(OUT, "shots", code, shot))
    }
  }

  const today = new Date().toISOString().slice(0, 10)
  const urls = [
    ...config.locales.map((c) => `${BASE}/${homePath(c)}`),
    `${BASE}/guides/`,
    ...guides.map((g) => `${BASE}/guides/${g.slug}/`),
    `${BASE}/privacy/`,
    `${BASE}/terms/`,
  ]

  write(
    "sitemap.xml",
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls.map((u) => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${today}</lastmod>\n  </url>\n`).join("") +
      "</urlset>\n",
  )

  write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\n`)

  write(
    "llms.txt",
    "# Lucky Crown\n\n" +
      "> Two free casino slot games that run on a smartwatch: 88 Blessings for Apple " +
      "Watch and Lucky Crown for Android watches with Wear OS. There is no Android " +
      "phone version. Both are classic slots with 3 reels, 5 paylines, wilds, scatters, " +
      "free spins and a daily bonus that grows with a streak. Both are standalone: no " +
      "phone needed, they work offline, no ads, no accounts. Virtual coins only, no " +
      "real-money gambling, 18+. " +
      `The website is available in ${config.locales.length} languages.\n\n` +
      "## Pages\n\n" +
      `- [Home](${BASE}/)\n` +
      `- [Guides](${BASE}/guides/)\n` +
      `- [Privacy Policy](${BASE}/privacy/)\n` +
      `- [Terms of Service](${BASE}/terms/)\n\n` +
      "## Guides\n\n" +
      guides.map((g) => `- [${g.title}](${BASE}/guides/${g.slug}/): ${g.description}\n`).join(""),
  )

  write(
    "404.html",
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>404 — Lucky Crown</title><meta name="robots" content="noindex">' +
      "<style>body{font-family:sans-serif;background:#0a0c17;color:#f5ecd7;display:grid;" +
      "place-items:center;min-height:100vh;margin:0;text-align:center}a{color:#f2c14e}</style>" +
      "</head><body><div><h1>🎰 404</h1><p>No luck on this spin.</p>" +
      `<p><a href="${BASE}/">Back to Lucky Crown</a></p></div></body></html>\n`,
  )

  console.log(`Built ${config.locales.length} home pages, ${guides.length} guides, privacy, terms → dist/`)
}

build()
