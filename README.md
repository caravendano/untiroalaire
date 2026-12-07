# Un tiro al aire…

Carlos’s blog. Plain pages, no ads, no trackers. The writing is Markdown files in this repository. Change a file on GitHub and Vercel publishes the site again.

## Add a post

1. On GitHub, open the `posts` folder.
2. Click **Add file**, then **Create new file**.
3. Name the file with the date and a short name, for example `2026-12-07-mi-nota.md`.
4. Paste this at the top, then write the post underneath. Leave a blank line after the second `---`.

```markdown
---
title: "The title readers will see"
date: "2026-12-07"
slug: "mi-nota"
---

The first paragraph of the post.
```

5. Click **Commit changes**.

A minute later the post is on the home page, newest first. The address is the site plus the slug, for example `https://untiroalaire.vercel.app/mi-nota`.

Use lowercase letters, numbers, and hyphens in the slug. If you leave `slug` out, the site uses the words after the date in the filename.

To keep a draft off the site, start the filename with an underscore: `_2026-12-07-borrador.md`.

## Add a picture

1. Put the image in the `images` folder (folders by year and month are fine, for example `images/2026/12/photo.jpg`).
2. In the post, on its own line:

```markdown
![A short description of the picture](../images/2026/12/photo.jpg)
```

The description is for people who cannot see the picture. Commit the image and the post together.

## Edit a post

Open the file in `posts`, click the pencil, change the text, and commit. The date at the top is the date shown on the site. Write it as `2026-12-07`.

The **About** page is `pages/2012-04-12-about.md`. Its text is also the short line under the title on the home page. Leave the line of three dashes (`---`) just above that text. If that line is shortened, the site will not publish.

## Publish on Vercel (free Hobby plan)

1. Create a free account at [vercel.com](https://vercel.com). The Hobby plan is enough.
2. Click **Add New…**, then **Project**.
3. Import this GitHub repository.
4. Leave the settings as they are. This repo already says how to build the site.
5. Click **Deploy**.

The site is at [untiroalaire.vercel.app](https://untiroalaire.vercel.app). Every later commit on `main` updates it.

The RSS feed is [untiroalaire.vercel.app/feed.xml](https://untiroalaire.vercel.app/feed.xml). That address is `url` in `site.json`. If you add your own domain later (**Settings → Domains** in the Vercel project), change `url` to the new address, with no slash at the end, and commit.

You do not need to install anything to write. Vercel builds the pages for you.

## Preview on your own computer

Only if you want to read the site before it goes live. You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm run build
npm run preview
```

Open http://127.0.0.1:4321
