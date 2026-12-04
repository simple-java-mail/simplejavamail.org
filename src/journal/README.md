# Engineering Journal authoring

The Journal contains personal project history, engineering decisions and maintainer
perspectives. Worked company designs live separately in [Case studies](../case-studies/README.md).
Both sections reuse the same long-form layout and authoring features below.

Write each journal entry as a Markdown file in this directory, prefixed with a sorting date in `YYYY-MM-DD` format. This keeps the files in reading order when Typora or a file browser sorts them alphabetically:

```text
src/journal/2026-08-26-what-belongs-in-simple-java-mail.md
-> /journal/what-belongs-in-simple-java-mail.html
```

Use the full article title in lowercase kebab-case after the date. Drop apostrophes and turn other punctuation between words into hyphens. Eleventy automatically removes the date prefix from `page.fileSlug`, so the date does not appear in the permanent URL. Changing only that prefix is safe; changing the words after it changes the URL.

The filename date is for sorting files. The `date` in front matter remains the publication date used by the website and feed.

## Editorial baseline

Apply the [article editorial workflow](../../content-plan/article-editorial-workflow.md) to improve an outline or draft through a structured first pass. It covers the article's point, information order, examples, evidence, voice and rendered presentation, including the micro-narrative told by headings, visuals, code and captions when readers skim. The workflow is reusable across article types and does not prescribe a fixed story structure.

## Writing in Typora

Open this directory as a folder in Typora, then create a new `YYYY-MM-DD-your-article-title.md` file for each entry. Copy and fill in the front matter example below, and leave `draft: true` until the entry is ready to publish.

Keep these two Typora-only settings in each entry:

```yaml
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/your-article-slug
```

`typora-root-url` lets Typora preview site-root image paths such as `/assets/journal/articles/your-article-slug/example.png`. Set `typora-copy-images-to` to that article's asset folder, replacing `your-article-slug` with the slug from its filename. Images pasted or dragged into the document then stay with the article instead of accumulating in a shared folder. These settings are authoring metadata only and are not rendered into the website.

### Asset organization

Keep Journal assets grouped by their purpose:

```text
src/assets/journal/
├── articles/
│   ├── origin-story/
│   ├── the-library-i-keep-coming-back-to/
│   ├── set-phasers-to-synchronize/
│   ├── staple-and-sons/
│   ├── polar-meridian/
│   │   ├── personas/
│   │   └── examples/
│   └── relaydesk/
│       ├── personas/
│       ├── nodes/
│       └── examples/
├── common/
└── company-logos/
```

Each article folder holds its screenshots, illustrations and chart data, with optional `personas`, `nodes` and `examples` subfolders. Use `common` for reusable artwork such as SJM branding, and `company-logos` for company identities shared by articles, the Case studies page and the homepage. An article-specific asset remains in its article folder even when another page features it; reference it rather than copying it. Articles without assets do not need an empty folder checked into Git. Existing non-Journal website and documentation assets remain outside this tree.

Move files without changing their bytes, and update their article links, Mermaid image declarations, front matter, styles, tests and download instructions together. Corel Auto-Preserve backups are ignored and must not be checked in.

Once in Typora, open **Preferences → Editor → Image Insert**, enable **Allow copy images to given folder** and **Use relative path if possible**, and leave **Ensure `./` prefix** disabled. This is a one-time application preference; the target folder itself comes from each article's front matter. Typora documents this workflow in [Images in Typora](https://support.typora.io/Images/).

Saving in Typora only changes the local Markdown file. Use Git when you actually want to record a revision.

For unresolved notes inside an article, use an HTML comment with the `TODO:` prefix:

```markdown
<!-- TODO: verify when this happened and add the source -->
```

These markers are allowed while `draft: true`. Removing `draft` or setting it to `false` makes any remaining TODO marker a build error that identifies the article and line number. TODO syntax shown inside inline or fenced code remains available for examples and does not block publication.

## Front matter

Every article starts with YAML front matter:

```yaml
---
title: "What belongs in Simple Java Mail?"
description: "How a mature library decides when to expand, when to stabilize, and where application responsibility begins."
date: "2026-08-26"
category: "Maintainer practice"
draft: true
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/what-belongs-in-simple-java-mail
---
```

Required fields:

- `title`
- `description`
- `date`, formatted as `YYYY-MM-DD`
- `category`

The complete date is retained for feed metadata and chronological ordering. Journal pages show readers only the month and year.

Optional fields:

- `subtitle`, shown directly below the title; supports inline Markdown such as `~~strikethrough~~`
- `lede`, the opening paragraph below the title. It defaults to `description`.
- `description-image`, a decorative image beside the article description. Use a path starting with `/assets/`, or leave the field empty.
- `author`, which defaults to the journal author in `src/_data/site.json`
- `updated`, formatted as `YYYY-MM-DD`
- `draft`, which defaults to `false`
- `banner-type`, `banner-header` and `banner-body`, together defining an article banner
- `mermaid`, set to `true` when the article contains Mermaid diagrams
- `theme`, optionally set to `cyberpunk` for the terminal-style article layout and palette or `dark` to default to dark mode. Use `theme-locked: true` to keep the default palette on the site and disable the theme button. Workbench palette changes keep the article's authored layout.
- `article-style`, optionally set to `lovecraftian` for the backstage art direction used by *Set Phasers to Synchronize*.
- `series`, with a shared `title` and numeric `part`; add `total` when the final number of parts is known
- `caseStudy`, with a `company`, short `label`, `description` and numeric `order` for the Case studies index

The banner fields are optional as a group. Leave all three out for no banner; there is no automatic authorship disclosure. Choose `note` for amber, `info` for blue or `tip` for green:

```yaml
banner-type: note
banner-header: "AI-Assisted"
banner-body: >-
  This article began as an AI-assisted draft, then was reviewed and edited by me.
```

The header is uppercased by CSS, so its original wording stays intact in the Markdown file. Header and body are plain text, not HTML or Markdown. Banners can contain any article-specific notice, not just information about AI use.

For a diagram that Typora and the website can both render, set `mermaid: true` and use a fenced `mermaid` block. The website loads its local Mermaid renderer only for articles carrying that flag.

For a tall diagram, keep the fence's language as just `mermaid` so Typora recognizes it, and add `%% journal: compact` on a line inside the block:

```mermaid
%% journal: compact
flowchart TB
    A --> B
```

Typora treats that line as an ordinary Mermaid comment. The website caps the diagram's height at 900px on desktop, or 600px at viewport widths of 980px and below, and scales it proportionally to fit narrower screens. Captions work the same way as for other diagrams.

For a sequence actor's headshot, keep its normal `actor` declaration and add
`%% journal-portrait: admin /assets/journal/articles/relaydesk/personas/relay-desk-anika-portrait.jpg`
inside the fence, where `admin` is that actor's identifier. The website replaces
the stick figure with the local portrait, keeping the name and lifeline in place;
Typora still shows the ordinary actor. Only local `*-portrait.jpg` assets in the
article's `personas` directory are accepted. If the image fails to load, the stick figure returns.
Flowchart person labels can use a `diagram-person` span containing a 56-by-56
`img` and a text span, as shown in RelayDesk's setup diagram.

Flowchart system icons use native Mermaid image nodes, with an 85px height and a
separate text label; keep the original proportions using `constraint: "on"`.
For sequence participants, keep the normal `participant` declaration and add
`%% journal-node: registry /assets/journal/articles/relaydesk/nodes/relaydesk-cyberpunk-route-manager-node.png`
inside the fence. Reserve a 125px sequence-header height for the icon and label.
The website replaces the participant box with the local icon, keeping its name,
lifeline and messages. Icons use their source proportions at 85px tall, reduced
only if the participant header is too narrow or short. Other viewers retain the
ordinary box. Only local
`relaydesk-cyberpunk-*-node.png` assets in RelayDesk's `nodes` directory are accepted; failed images restore the box.

Keep the shared flowchart spacing unless a diagram needs a specific adjustment. Use the compact comment to reduce its displayed size rather than squeezing its `rankSpacing`. A longer arrow such as `--->` can reserve extra room for a label where a connection enters a group.

Series metadata adds an editorial line above the article title and its Journal-index entry without changing the article's permanent URL:

```yaml
series:
  title: "Twenty Years of Simple Java Mail"
  part: 1
  total: 3
```

A series occupies the chronological position of Part 1 and remains together. Use Part 1's publication date for every article in the set; the individual `part` values follow the Journal's oldest-to-newest reading order. The RSS feed remains newest first for feed readers.

For alphabetical file sorting, give the parts consecutive filename dates while keeping their shared publication date in front matter. For example, all three of these entries have `date: "2026-09-01"`:

```text
2026-09-01-the-early-days-of-simple-java-mail.md
2026-09-02-im-a-hack-the-libraries-behind-simple-java-mail.md
2026-09-03-the-library-i-keep-coming-back-to.md
```

### Case studies

Case studies are independent articles in `src/case-studies`, published under
`/case-studies/` and listed on `/case-studies.html`. See the
[case-study authoring reference](../case-studies/README.md). Their metadata remains:

```yaml
caseStudy:
  company: "Staple & Sons"
  label: "Self-managed SMTP"
  description: "A small company secures its self-managed mail setup after a troll farm abuses it."
  order: 1
```

`label` is the short badge identifying the kind of setup, such as "Self-managed SMTP" or "Enterprise integration". `order` controls the Case studies index and its article navigation. The company profile is separate from the article's title and description; the index links to the company's case-study URL. Case studies appear in both preview and production builds. They never enter the Journal index or RSS feed.

RelayDesk also has a `caseStudy.spotlight` object with a local `/assets/` image, `heading` and `description`. It selects the wide cyberpunk card on the Case studies page and the matching homepage feature; both use the same article metadata and URL. Other case studies keep their ordinary cards.

### Categories

Use one of these exact values:

- `Project history` — origins, milestones, old decisions, abandoned directions, and later pivots
- `Maintainer practice` — project direction, working methods, library ethics, and stewardship
- `Library design` — API choices, module boundaries, compatibility, and when the library should expand or stabilize
- `System design` — end-to-end designs that combine multiple mail and infrastructure concerns
- `Security` — threat models and whole-system security, including authentication, transport, content, and operational controls

The category describes the entry's main lens, not its tone. For a personal account of how Simple Java Mail began in 2006 and why it became a library, use `Project history`.

The page template provides the article title, so begin the Markdown body with prose or an `##` heading. Any Markdown construct that produces an `h1` fails the build. Headings from `h2` through `h6` receive permalinks; only top-level article sections (`##` / `h2`) appear in the table of contents.

Fenced code blocks, tables, blockquotes, lists, links, and raw HTML are supported. Raw HTML is trusted and is not sanitized, so only use content maintained in this repository. Put article images in `src/assets/journal/articles/<article-slug>/`. Absolute site paths such as `/assets/journal/articles/staple-and-sons/example.png` and document-relative paths such as `../assets/journal/articles/staple-and-sons/example.png` both resolve to the same published asset.

For an image without a border or padding and with normal paragraph spacing, add `class="journal-paragraph-image"` to its `<img>` tag. Images remain centered by default. Add `image-align-left` or `image-align-right` to align any journal image, independently of its other styling. Combine them with, for example, `class="journal-paragraph-image image-align-right"`.

### Code size and spacing

Add `code-small` after the fence's language to render that block at 75% of the normal code font size on the website. Syntax highlighting, copying and captions still work; captions and the Copy button keep their normal size. Other blocks are unchanged.

````markdown
```text code-small
INFO  Mail configuration: SMTP connection:
  simplejavamail.smtp.password = <redacted> (source: secret store)
```

*Check the configuration without printing its passwords.*
````

Use it sparingly for dense output. For raw HTML examples, the equivalent is `<pre class="code-small">`; for Mermaid diagrams, use the compact-diagram option above instead.

For a code block that belongs closely with the surrounding prose, add `code-compact` to use normal paragraph spacing above and below it, including its caption. This changes spacing, not font size. Combine both options as `text code-small code-compact` when needed; neither changes other blocks.

For a longer inline code example, add `code-expandable` after the language in the fence, as in `java code-expandable`. The first ten lines stay visible and the reader can expand the full, copyable example. Code blocks of ten lines or fewer display in full.

### Image, code, diagram and table captions

Put an italic-only paragraph immediately after a standalone image, a fenced code block (including Mermaid) or a Markdown table. Separate it from the item above with a blank line. Typora displays ordinary italic text. The website groups the pair into a `<figure>` with a styled `<figcaption>`. Alt text remains separate from the visible caption.

```markdown
![Example quotation email](/assets/journal/articles/staple-and-sons/example-email.png)

*The quotation is just an excuse to deliver the personal note.*
```

This works with Markdown images and standalone `<img>` tags, including their size and alignment classes. Use the same italic line after a code fence or Mermaid diagram; flowcharts and sequence diagrams both support it. Captions can contain links and inline code. Ordinary paragraphs, inline images, lists and blockquotes are unchanged, as are diagrams without a caption.

### Enlarging screenshots

Link a Markdown image to its own file in `/assets/journal/` to open it in a lightbox, with fit-to-screen and actual-size views. Other image links keep their normal destination. Without JavaScript, the link opens the image directly. Captions still work:

```markdown
[![Dashboard showing urgent mail continuing during a newsletter run](/assets/journal/articles/polar-meridian/dashboard.png "Mail dashboard")](/assets/journal/articles/polar-meridian/dashboard.png)

*The bulk queue fills while urgent mail keeps moving; click to enlarge.*
```

### Expandable source examples

To show a complete downloadable example without repeating its source in the article, add `templateEngineOverride: hbs,md` to that article's front matter and include the existing Handlebars component:

```handlebars
{{> components/journal-code-disclosure (journalCodeExample "polar-meridian/examples/PolarMeridianDispatcher.java") title="Dispatcher"}}
```

Paths are relative to `src/assets/journal/articles/` and must select a file inside an article's `examples` directory. Eleventy reads and escapes the file at build time; the page shows a short faded preview with a native expand/collapse control, and the expanded code has the usual Copy button. No browser fetch is needed. Typora shows the include expression rather than the full example; use the website preview to inspect it. Only articles opting into the override process Handlebars expressions; escape literal `{{` sequences in those articles with a backslash if needed.

Java import blocks at the start of a file are omitted from both the preview and the expanded display. The downloadable source file keeps its imports.

## Citing archived sources

### Google Code

Google Code's readable archive pages redirect moved projects instead of showing their old issues. Keep a copy of the issue's machine-readable archive in `src/_data/google-code-issues/`, named `<project>-<issue>.json`, and link to the locally rendered source:

```markdown
[the relevant text](/sources/google-code/vesijama/issue-1.html#comment-1)
```

Comment `0` is the original report. The remaining numbers match Google Code's comment numbers. The normal link opens a standalone recovered issue page; on a Journal page, JavaScript progressively enhances the same link into the contained issue viewer. The archived JSON source follows this pattern:

```text
https://storage.googleapis.com/google-code-archive/v2/code.google.com/<project>/issues/issue-<issue>.json
```

Keep snapshots unchanged. Their contents are treated as untrusted and rendered with raw HTML disabled.

Recovered project records and `Manual` wiki pages live in `src/_data/google-code-projects/` and `src/_data/google-code-wikis/`. Use their local project and wiki routes when an archived post links further into Google Code:

```markdown
[Vesijama](/sources/google-code/vesijama/project.html)
[the old manual](/sources/google-code/vesijama/wiki/manual.html)
```

Known links inside those snapshots are rewritten to another recovered source, a pinned GitHub revision, or the static Google Code download store. Unsupported dead Google Code links remain readable text rather than becoming misleading links.

### Project Nibble posts

Recovered posts from Benny's old blog live in `src/_data/project-nibble-posts/`. Link to the locally rendered post and add the original WordPress comment ID when citing a response:

```markdown
[the naming complaint](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-1305)
```

The local source contains the complete archived post and surviving discussion, with the Wayback capture linked in its footer. Journal links open it in the same recovered-source viewer used for Google Code; the URL remains a standalone fallback without JavaScript. Snapshot HTML is allow-listed before rendering, and these pages are excluded from search and the sitemap.

### SourceForge

Historical SourceForge project records, discussions, tickets, and mailing-list messages live in `src/_data/sourceforge-sources/`. Each wrapper records its original URL, capture source, and local permalink. Link to the local route, including the original post, ticket, or message identifier when the claim points to a particular part of the record:

```markdown
[the published fix](/sources/sourceforge/dkim-javamail/discussion/error-sending-to-yahoo.html#a7cd/57b5/60e8)
[the old header bug](/sources/sourceforge/javamail-crypto/bugs/3.html#ticket-3)
```

The standalone pages reproduce the compact SourceForge project UI and open in the same progressive-enhancement viewer from Journal entries. Discussion and ticket text is rendered as Markdown with raw HTML disabled; recovered mail is rendered as escaped preformatted text.

## Preview and publish

### Discussion

Every rendered Journal article and case study includes the discussion section and makes one
attempt to connect to the Remark42 service in `src/_data/journalComments.json`.
There are no launch, development-mode, draft, article opt-out or page-origin
visibility gates. Network errors, HTTP failures and a widget that fails to
initialize leave "Comments unavailable." visible. There is no retry button or
automatic retry. The article stays readable.

The default service URL is `https://comments.simplejavamail.org`, whose DNS alias
points to the dedicated CloudFront distribution after deployment. API requests,
widget assets and authentication use that URL rather than the article site's
root. A relative `host` is resolved against the current page, but requires a
server-side proxy serving the complete Remark42 service at that path; a redirect
alone does not provide that routing. Local pages attempt the same configured
service. Server embedding policy and browser authentication rules still apply.

To use a separate local Remark42 instance, set `JOURNAL_COMMENTS_HOST` to
`http://localhost:8082` in the process launching `npm run dev`, and open the
website at `http://localhost:3000` or `http://127.0.0.1:3000`. A configured
loopback service uses the page's loopback hostname so HTTP guest authentication
does not cross between `localhost` and `127.0.0.1`. Other service hosts are used
as configured. This changes the endpoint only; every article
still renders its discussion. Unset the override before a production build.
The local Compose recipe and start instructions live in the private infrastructure
repository at `infra/aws-static-sites/comments/README.md`.

The thread identity remains the article's full canonical URL, including when
viewed locally. If an article is
renamed after receiving comments, retain its previous thread explicitly:

```yaml
commentsUrl: https://www.simplejavamail.org/journal/previous-article-name.html
```

Thread overrides must stay on the canonical Journal origin and have no query
string or fragment. Overrides can also use canonical `/case-studies/` URLs.
The commenting and privacy notice lives at `/commenting.html`.

### Publishing

`npm run dev` includes draft entries in the local journal index and adds `noindex` metadata to their pages. `npm run build` excludes drafts from HTML, the journal index, the RSS feed, and the sitemap.

To publish an entry, remove `draft` or set it to `false`, then run:

```text
npm run check
npm run build
npm run verifyLinks:internal
```

The build writes static HTML only. No Markdown rendering or application server is needed in production.
