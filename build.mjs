import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Marked } from "marked";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, "dist");
const POSTS_DIR = path.join(ROOT, "posts");
const PAGES_DIR = path.join(ROOT, "pages");
const IMAGES_DIR = path.join(ROOT, "images");

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const site = JSON.parse(fs.readFileSync(path.join(ROOT, "site.json"), "utf8"));
const HEADER_SRC = "/images/header/peter-beard.jpg";
const HEADER_ALT = "Peter Beard photograph of a man writing beside a crocodile";

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function unquote(value) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"');
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/\\'/g, "'");
  }
  return value;
}

function parseFrontMatter(raw, file) {
  const text = raw.replace(/^\uFEFF/, "");
  if (!text.startsWith("---\n") && !text.startsWith("---\r\n")) {
    throw new Error(`${file}: missing front matter (the file must start with ---)`);
  }
  const end = text.search(/\r?\n---\r?\n/);
  if (end < 0) throw new Error(`${file}: front matter is not closed with ---`);
  const yaml = text.slice(text.indexOf("\n") + 1, end);
  const body = text.slice(text.indexOf("\n---", end) + 4).replace(/^\r?\n/, "");
  const data = {};
  let listKey = null;
  for (const line of yaml.split(/\r?\n/)) {
    if (listKey && /^\s+-\s+/.test(line)) {
      data[listKey].push(unquote(line.replace(/^\s+-\s+/, "").trim()));
      continue;
    }
    listKey = null;
    if (!line.trim()) continue;
    const match = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!match) throw new Error(`${file}: cannot read front-matter line: ${line}`);
    const key = match[1];
    const rawValue = match[2].trim();
    if (rawValue === "[]") {
      data[key] = [];
      continue;
    }
    if (rawValue.startsWith("[") && rawValue.endsWith("]")) {
      const inner = rawValue.slice(1, -1).trim();
      data[key] = inner
        ? inner.split(",").map((part) => unquote(part.trim())).filter(Boolean)
        : [];
      continue;
    }
    if (rawValue === "" && key === "tags") {
      data[key] = [];
      listKey = key;
      continue;
    }
    data[key] = unquote(rawValue);
  }
  return { data, body };
}

function calendarParts(value, file) {
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) throw new Error(`${file}: date must look like 2026-12-07 (got ${value})`);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`${file}: date is not a real calendar day (${value})`);
  }
  return { year: match[1], month, day };
}

function formatDate(value, file) {
  const { year, month, day } = calendarParts(value, file);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function isoDate(value, file) {
  const { year, month, day } = calendarParts(value, file);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function rfc822(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Cannot turn this date into an RSS date: ${value}`);
  }
  return parsed.toUTCString();
}

function slugFromFilename(name) {
  const match = name.match(/^\d{4}-\d{2}-\d{2}-(.+)\.md$/);
  return match ? match[1] : name.replace(/\.md$/, "");
}

function readCollection(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith(".md") && !name.startsWith("_") && !name.startsWith("."))
    .sort()
    .map((name) => {
      const file = path.join(dir, name);
      const { data, body } = parseFrontMatter(fs.readFileSync(file, "utf8"), name);
      const slug = String(data.slug || slugFromFilename(name)).trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw new Error(`${name}: slug "${slug}" should be lowercase words separated by hyphens`);
      }
      if (!data.title || !String(data.title).trim()) throw new Error(`${name}: add a title`);
      if (!data.date) throw new Error(`${name}: add a date`);
      return {
        file: name,
        path: file,
        slug,
        title: String(data.title).trim(),
        date: String(data.date).trim(),
        iso: isoDate(data.date, name),
        displayDate: formatDate(data.date, name),
        tags: Array.isArray(data.tags) ? data.tags : [],
        body,
      };
    });
}

function originOf() {
  const configured = String(site.url || process.env.SITE_URL || "").trim().replace(/\/$/, "");
  if (configured) return configured;
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (production) {
    return "https://" + production.replace(/^https?:\/\//, "").replace(/\/$/, "");
  }
  return "http://localhost:4321";
}

function filenameish(title, href) {
  const base = decodeURIComponent(String(href).split("/").pop() || "").replace(/\.[a-z0-9]+$/i, "");
  const text = title.trim();
  if (!text) return true;
  if (text.toLowerCase() === base.toLowerCase()) return true;
  return /^[\w.-]+$/.test(text);
}

function resolveImage(markdownFile, href) {
  if (!href) return { src: "", missing: true };
  if (/^https?:\/\//i.test(href)) return { src: href, missing: false };
  if (href.startsWith("/images/")) {
    const local = path.join(ROOT, href.slice(1));
    return { src: href, missing: !fs.existsSync(local) };
  }
  const fromFile = path.normalize(path.join(path.dirname(markdownFile), href));
  if (fromFile.startsWith(ROOT) && fs.existsSync(fromFile)) {
    const rel = path.relative(ROOT, fromFile).split(path.sep).join("/");
    return { src: "/" + rel, missing: false };
  }
  return { src: href, missing: true };
}

function makeMarked(markdownFile, missing) {
  const marked = new Marked({ gfm: true, breaks: false });
  marked.use({
    renderer: {
      image({ href, title, text }) {
        const resolved = resolveImage(markdownFile, href || "");
        if (resolved.missing) missing.push({ file: path.basename(markdownFile), href });
        const caption = title && !filenameish(title, href || "") ? title : "";
        const alt = esc(text || caption || "");
        const src = esc(resolved.src);
        if (caption) {
          return `<figure><img src="${src}" alt="${alt}"><figcaption>${esc(caption)}</figcaption></figure>`;
        }
        return `<img src="${src}" alt="${alt}">`;
      },
    },
  });
  return marked;
}

function renderMarkdown(entry, missing) {
  let source = entry.body.replace(/^={5,}\s*$/gm, "---");
  const html = makeMarked(entry.path, missing).parse(source);
  return String(html).replace(/<p>\s*(<figure>[\s\S]*?<\/figure>)\s*<\/p>/g, "$1");
}

function plainText(html) {
  return html
    .replace(/<figcaption>[\s\S]*?<\/figcaption>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function unescapeAttr(value) {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function imageSize(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length >= 24 && buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 10 && buf.toString("ascii", 0, 3) === "GIF") {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        i += 2;
        continue;
      }
      const len = buf.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  return null;
}

function pictureFromSrc(src, alt) {
  const local = src.startsWith("/images/")
    ? path.join(ROOT, decodeURIComponent(src.slice(1)))
    : "";
  const size = local && fs.existsSync(local) ? imageSize(local) : null;
  return {
    src,
    alt: alt || "",
    width: size ? size.width : 0,
    height: size ? size.height : 0,
  };
}

function headerPicture() {
  return pictureFromSrc(HEADER_SRC, HEADER_ALT);
}

function contentImage(html) {
  const match = String(html).match(/<img src="([^"]*)" alt="([^"]*)"/);
  if (!match) return null;
  const src = unescapeAttr(match[1]);
  if (!src) return null;
  return pictureFromSrc(src, unescapeAttr(match[2]));
}

function absoluteUrl(origin, src) {
  if (/^https?:\/\//i.test(src)) return src;
  return String(origin).replace(/\/$/, "") + (src.startsWith("/") ? src : `/${src}`);
}

function socialTags({ title, description, image, origin }) {
  const url = absoluteUrl(origin, image.src);
  const lines = [
    `<meta property="og:site_name" content="${esc(site.title)}">`,
    `<meta property="og:image" content="${esc(url)}">`,
  ];
  if (image.width && image.height) {
    lines.push(`<meta property="og:image:width" content="${image.width}">`);
    lines.push(`<meta property="og:image:height" content="${image.height}">`);
  }
  if (image.alt) lines.push(`<meta property="og:image:alt" content="${esc(image.alt)}">`);
  lines.push(
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(url)}">`,
  );
  if (image.alt) lines.push(`<meta name="twitter:image:alt" content="${esc(image.alt)}">`);
  return `\n  ${lines.join("\n  ")}`;
}

function excerpt(html) {
  const text = plainText(html);
  if (text.length <= 180) return text;
  return text.slice(0, 179).replace(/\s+\S*$/, "") + "…";
}

function pageShell({ title, description, canonical, heading, body, origin, image }) {
  const picture = image && image.src ? image : headerPicture();
  const canonicalTag = canonical
    ? `\n  <link rel="canonical" href="${esc(canonical)}">`
    : "";
  const ogUrl = canonical
    ? `\n  <meta property="og:url" content="${esc(canonical)}">`
    : "";
  const preview = socialTags({ title, description, image: picture, origin });
  const feedHref = origin && !String(origin).startsWith("http://localhost")
    ? `${origin}/feed.xml`
    : "/feed.xml";
  return `<!DOCTYPE html>
<html lang="und">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="author" content="${esc(site.author)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="article">${ogUrl}${preview}
  <meta name="theme-color" content="#fbfaf7" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#171614" media="(prefers-color-scheme: dark)">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="alternate" type="application/rss+xml" title="${esc(site.title)}" href="${esc(feedHref)}">
  <link rel="stylesheet" href="/style.css">${canonicalTag}
</head>
<body>
  <a class="skip" href="#content">Skip to content</a>
  <div class="wrap">
    <img class="masthead" src="/images/header/peter-beard.jpg" alt="Peter Beard photograph of a man writing beside a crocodile" width="1640" height="345" fetchpriority="high" decoding="async">
    ${heading}
    <main id="content">
${body}
    </main>
    <footer><p>${esc(site.author)}</p></footer>
  </div>
</body>
</html>
`;
}

function homeHeading(dek) {
  return `<header class="site">
      <h1><a href="/">${esc(site.title)}</a></h1>
      <p class="dek">${esc(dek)}</p>
      <nav><a href="/about">About</a><a href="/feed.xml">RSS</a></nav>
    </header>`;
}

function innerHeading() {
  return `<header class="site">
      <p class="banner"><a href="/">${esc(site.title)}</a></p>
      <nav><a href="/about">About</a><a href="/feed.xml">RSS</a></nav>
    </header>`;
}

function writeFile(rel, contents) {
  const dest = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, contents);
}

function copyImages() {
  const exts = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"]);
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!exts.has(path.extname(entry.name).toLowerCase())) continue;
      const rel = path.relative(IMAGES_DIR, full);
      const dest = path.join(DIST, "images", rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(full, dest);
    }
  }
  if (fs.existsSync(IMAGES_DIR)) walk(IMAGES_DIR);
}

function absoluteHtml(html, origin) {
  return html.replace(/(src|href)="\/(?!\/)/g, `$1="${origin}/`);
}

function cdata(value) {
  return value.replace(/]]>/g, "]]]]><![CDATA[>");
}

function buildFeed(posts, origin, description) {
  const items = posts.map((post) => {
    const link = `${origin}/${post.slug}`;
    const tags = post.tags.map((tag) => `      <category>${esc(tag)}</category>`).join("\n");
    return `    <item>
      <title>${esc(post.title)}</title>
      <link>${esc(link)}</link>
      <guid isPermaLink="true">${esc(link)}</guid>
      <pubDate>${esc(rfc822(post.date))}</pubDate>
      <dc:creator>${esc(site.author)}</dc:creator>
${tags ? tags + "\n" : ""}      <description>${esc(post.excerpt)}</description>
      <content:encoded><![CDATA[${cdata(absoluteHtml(post.html, origin))}]]></content:encoded>
    </item>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${esc(site.title)}</title>
    <link>${esc(origin)}/</link>
    <atom:link href="${esc(origin)}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>${esc(description)}</description>
    <language>und</language>
    <lastBuildDate>${esc(new Date().toUTCString())}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

function buildSitemap(posts, pages, origin) {
  const urls = [
    { loc: origin + "/", lastmod: posts[0]?.iso },
    ...pages.map((page) => ({ loc: `${origin}/${page.slug}`, lastmod: page.iso })),
    ...posts.map((post) => ({ loc: `${origin}/${post.slug}`, lastmod: post.iso })),
  ];
  const body = urls.map((url) => `  <url>
    <loc>${esc(url.loc)}</loc>
    <lastmod>${esc(url.lastmod)}</lastmod>
  </url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

function assertUnique(entries) {
  const seen = new Map();
  for (const entry of entries) {
    if (seen.has(entry.slug)) {
      throw new Error(`Slug "${entry.slug}" is used by both ${seen.get(entry.slug)} and ${entry.file}`);
    }
    seen.set(entry.slug, entry.file);
  }
}

function main() {
  const missing = [];
  const posts = readCollection(POSTS_DIR);
  const pages = readCollection(PAGES_DIR);
  assertUnique([...posts, ...pages]);

  for (const entry of [...posts, ...pages]) {
    entry.html = renderMarkdown(entry, missing);
    entry.excerpt = excerpt(entry.html);
  }

  if (missing.length) {
    const lines = missing.map((item) => `  ${item.file}: ${item.href}`);
    throw new Error("These images are linked but not in the images folder:\n" + lines.join("\n"));
  }

  posts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)));

  const about = pages.find((page) => page.slug === "about");
  if (!about) throw new Error("pages/about is missing");
  const dek = plainText(about.html);

  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  fs.copyFileSync(path.join(ROOT, "assets", "style.css"), path.join(DIST, "style.css"));
  const fontsDir = path.join(ROOT, "assets", "fonts");
  for (const name of fs.readdirSync(fontsDir)) {
    if (!name.endsWith(".woff2")) continue;
    const dest = path.join(DIST, "fonts", name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(fontsDir, name), dest);
  }
  fs.copyFileSync(path.join(ROOT, "assets", "favicon.svg"), path.join(DIST, "favicon.svg"));
  copyImages();

  const origin = originOf();
  const publicOrigin = origin.startsWith("http://localhost") ? "" : origin;

  const byYear = new Map();
  for (const post of posts) {
    const year = post.iso.slice(0, 4);
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(post);
  }
  const indexBody = [...byYear.entries()].map(([year, items]) => {
    const lis = items.map((post) => `        <li>
          <time datetime="${esc(post.iso)}">${esc(post.displayDate)}</time>
          <a href="/${esc(post.slug)}">${esc(post.title)}</a>
        </li>`).join("\n");
    return `      <section class="year">
        <h2>${esc(year)}</h2>
        <ol class="index">
${lis}
        </ol>
      </section>`;
  }).join("\n");

  writeFile("index.html", pageShell({
    title: site.title,
    description: dek,
    canonical: publicOrigin ? publicOrigin + "/" : "",
    heading: homeHeading(dek),
    body: indexBody,
    origin,
  }));

  for (const post of posts) {
    const tags = post.tags.length
      ? `\n      <p class="tags">${esc(post.tags.join(", "))}</p>`
      : "";
    const body = `      <article>
        <h1>${esc(post.title)}</h1>
        <p class="meta"><time datetime="${esc(post.iso)}">${esc(post.displayDate)}</time></p>${tags}
        <div class="post">
${post.html}
        </div>
        <p class="back"><a href="/">← All posts</a></p>
      </article>`;
    writeFile(path.join(post.slug, "index.html"), pageShell({
      title: `${post.title} — ${site.title}`,
      description: post.excerpt || post.title,
      canonical: publicOrigin ? `${publicOrigin}/${post.slug}` : "",
      heading: innerHeading(),
      body,
      origin,
      image: contentImage(post.html) || headerPicture(),
    }));
  }

  for (const page of pages) {
    const body = `      <article>
        <h1>${esc(page.title)}</h1>
        <div class="post">
${page.html}
        </div>
        <p class="back"><a href="/">← All posts</a></p>
      </article>`;
    writeFile(path.join(page.slug, "index.html"), pageShell({
      title: `${page.title} — ${site.title}`,
      description: plainText(page.html) || page.title,
      canonical: publicOrigin ? `${publicOrigin}/${page.slug}` : "",
      heading: innerHeading(),
      body,
      origin,
    }));
  }

  writeFile("404.html", pageShell({
    title: `Not found — ${site.title}`,
    description: "That page is not on this site.",
    canonical: "",
    heading: innerHeading(),
    body: `      <article>
        <h1>Not found</h1>
        <div class="post"><p>That page is not here.</p></div>
        <p class="back"><a href="/">← All posts</a></p>
      </article>`,
    origin,
  }));

  writeFile("feed.xml", buildFeed(posts, origin, dek));
  writeFile("sitemap.xml", buildSitemap(posts, pages, origin));
  writeFile("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);

  const problems = [];
  for (const post of posts) {
    const html = fs.readFileSync(path.join(DIST, post.slug, "index.html"), "utf8");
    if (!html.includes(esc(post.title))) problems.push(`${post.file}: title missing from the page`);
    if (!html.includes(`datetime="${post.iso}"`)) problems.push(`${post.file}: date ${post.iso} missing from the page`);
    const expected = contentImage(post.html) || headerPicture();
    const ogImage = (html.match(/property="og:image" content="([^"]*)"/) || [])[1];
    const wanted = absoluteUrl(origin, expected.src);
    if (ogImage !== wanted) problems.push(`${post.file}: og:image is ${ogImage || "missing"}, expected ${wanted}`);
    if (!html.includes('name="twitter:card" content="summary_large_image"')) {
      problems.push(`${post.file}: missing twitter:card`);
    }
    if (!html.includes('property="og:site_name"')) problems.push(`${post.file}: missing og:site_name`);
    if (html.includes("untiroalaire.files.wordpress.com") || html.includes("wp-content/uploads")) {
      problems.push(`${post.file}: still links to a WordPress image`);
    }
    for (const src of html.matchAll(/<img[^>]+src="([^"]+)"/g)) {
      const url = src[1];
      if (!url.startsWith("/images/")) continue;
      if (!fs.existsSync(path.join(DIST, url.slice(1)))) problems.push(`${post.file}: built page links to missing ${url}`);
    }
  }
  const home = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
  const headerUrl = absoluteUrl(origin, HEADER_SRC);
  for (const [label, file] of [["home", "index.html"], ["about", path.join("about", "index.html")]]) {
    const html = fs.readFileSync(path.join(DIST, file), "utf8");
    const ogImage = (html.match(/property="og:image" content="([^"]*)"/) || [])[1];
    if (ogImage !== headerUrl) problems.push(`${label}: og:image is ${ogImage || "missing"}, expected ${headerUrl}`);
  }
  for (const post of posts) {
    if (!home.includes(`href="/${post.slug}"`)) problems.push(`home page is missing /${post.slug}`);
  }
  const feed = fs.readFileSync(path.join(DIST, "feed.xml"), "utf8");
  const feedItems = (feed.match(/<item>/g) || []).length;
  if (feedItems !== posts.length) problems.push(`RSS has ${feedItems} items, expected ${posts.length}`);
  if (!fs.existsSync(path.join(DIST, "about", "index.html"))) problems.push("About page was not written");

  if (problems.length) {
    throw new Error("Build checks failed:\n" + problems.map((line) => "  " + line).join("\n"));
  }

  const imageCount = posts.reduce((n, post) => n + (post.html.match(/<img /g) || []).length, 0);

  console.log(`Built ${posts.length} posts and ${pages.length} page.`);
  console.log(`${imageCount} images in posts. RSS: ${feedItems} items. Origin: ${origin}`);
  for (const post of posts) console.log(`  ${post.iso}  /${post.slug}`);
}

main();
