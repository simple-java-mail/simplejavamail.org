import MarkdownIt from "markdown-it";
import markdownItAnchor from "markdown-it-anchor";
import { journalCaptions } from "./journal-captions.mjs";

function journalHeadingPermalink(slug, options, state, index) {
  const heading = state.tokens[index + 1];
  const children = heading.children || (heading.children = []);
  const title = options.getTokensText(children);
  const linkOpen = new state.Token("link_open", "a", 1);
  linkOpen.attrSet("class", "journal-heading-anchor");
  linkOpen.attrSet("href", `#${slug}`);
  linkOpen.attrSet("aria-label", `Link to ${title}`);
  const symbol = new state.Token("text", "", 0);
  symbol.content = "#";
  children.unshift(linkOpen, symbol, new state.Token("link_close", "a", -1));
}

export function createMarkdownLibrary() {
  const markdown = new MarkdownIt({ html: true, linkify: false, typographer: false });
  const defaultFenceRenderer = markdown.renderer.rules.fence;
  markdown.renderer.rules.fence = (tokens, index, options, env, renderer) => {
    const token = tokens[index];
    const [language, ...modifiers] = token.info.trim().split(/\s+/u);
    if (language !== "mermaid") {
      const code = defaultFenceRenderer(tokens, index, options, env, renderer);
      const classes = ["code-small", "code-compact"].filter((modifier) => modifiers.includes(modifier)).join(" ");
      const fullCode = classes ? code.replace(/^<pre>/u, `<pre class="${classes}">`) : code;
      if (!modifiers.includes("code-expandable")) return fullCode;

      const previewLimit = 10;
      const lines = token.content.replace(/\n$/u, "").split("\n");
      if (lines.length <= previewLimit) return fullCode;

      const preview = markdown.utils.escapeHtml(lines.slice(0, previewLimit).join("\n"));
      return `<details class="journal-code-disclosure journal-code-disclosure--fence">
<summary data-pagefind-ignore>
<code class="journal-code-preview language-${markdown.utils.escapeHtml(language)}" aria-hidden="true">${preview}</code>
<span class="journal-code-action"><span class="journal-code-expand">Show all ${lines.length} lines <span aria-hidden="true">↓</span></span><span class="journal-code-collapse">Show first ${previewLimit} lines <span aria-hidden="true">↑</span></span></span>
</summary>
${fullCode}</details>
`;
    }
    const compactClass = /^\s*%% journal: compact\s*$/mu.test(token.content) ? " mermaid-compact" : "";
    const loading = '<span class="mermaid-loading" role="progressbar" aria-label="Rendering diagram"></span>';
    const diagram = `<pre class="mermaid${compactClass}">${loading}<span hidden>${markdown.utils.escapeHtml(token.content)}</span></pre>`;
    // The caption plugin supplies the enclosing figure when a caption is present.
    if (token.meta?.journalCaptioned) return `${diagram}\n`;
    return `<figure class="journal-diagram" data-pagefind-ignore>${diagram}</figure>\n`;
  };
  markdown.use(markdownItAnchor, {
    level: [2, 3, 4, 5, 6],
    slugify: slugifyHeading,
    uniqueSlugStartIndex: 2,
    tabIndex: false,
    permalink: journalHeadingPermalink,
  });
  markdown.use(journalCaptions);
  return markdown;
}

export function hasMarkdownHeading(markdown, content, level) {
  return markdown.parse(String(content), {}).some((token) => token.type === "heading_open" && token.tag === `h${level}`);
}

const journalTodoPattern = /<!--\s*TODO(?:\s*\([^)]*\))?\s*:/i;

function lineOffset(value, index) {
  return String(value).slice(0, index).split("\n").length - 1;
}

export function findUnresolvedJournalTodo(markdown, content) {
  const tokens = markdown.parse(String(content), {});

  for (const token of tokens) {
    if (token.type === "html_block") {
      const match = journalTodoPattern.exec(token.content);
      if (match) return { line: (token.map?.[0] || 0) + lineOffset(token.content, match.index) + 1 };
    }

    if (token.type !== "inline") continue;
    let cursor = 0;
    for (const child of token.children || []) {
      if (child.type !== "html_inline") continue;
      const childStart = token.content.indexOf(child.content, cursor);
      const match = journalTodoPattern.exec(child.content);
      if (match) {
        const start = childStart < 0 ? cursor : childStart;
        return { line: (token.map?.[0] || 0) + lineOffset(token.content, start + match.index) + 1 };
      }
      if (childStart >= 0) cursor = childStart + child.content.length;
    }
  }

  return null;
}

export function enforceJournalTodoPolicy(markdown, content, filename, draft) {
  if (draft) return;
  const unresolvedTodo = findUnresolvedJournalTodo(markdown, content);
  if (unresolvedTodo) {
    throw new Error(`[journal] Resolve TODO marker in ${filename}:${unresolvedTodo.line} before publishing`);
  }
}

export function isoDate(value) {
  if (!value) return null;
  const normalized = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;
  const parsed = new Date(`${normalized}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== normalized) return null;
  return normalized;
}

export function formatDate(value) {
  const normalized = isoDate(value);
  if (!normalized) return "";
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${normalized}T00:00:00Z`));
}

export function rssDate(value) {
  const normalized = isoDate(value);
  return normalized ? new Date(`${normalized}T12:00:00Z`).toUTCString() : "";
}

export function isJournalArticleFilename(value) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(value);
}

function textFromHtml(value) {
  return String(value)
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ({
      "&amp;": "&",
      "&lt;": "<",
      "&gt;": ">",
      "&quot;": '"',
      "&#39;": "'",
    })[entity]);
}

export function slugifyHeading(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "section";
}

export function headingsFromHtml(content) {
  const headings = [];
  const pattern = /<h2\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/gi;
  for (const match of String(content).matchAll(pattern)) {
    headings.push({ depth: 2, id: match[1], text: textFromHtml(match[2]).replace(/^#\s*/, "").trim() });
  }
  return headings;
}

// Put legacy section targets on their headings so search can link to the matching subsection.
export function linkableGuideHeadings(content) {
  return String(content).replace(/<a\b([^>]*\bid="([a-z0-9-]+)"[^>]*)>([^<]*)<\/a>(\s*)<h([23])\b([^>]*)>/gi,
    (match, attributes, id, label, whitespace, level, headingAttributes) => {
      if (!/\bsection-link\b/.test(attributes) || /\bid\s*=/.test(headingAttributes)) return match;
      return `<a${attributes.replace(/\s+id="[a-z0-9-]+"/i, '')}>${label}</a>${whitespace}<h${level}${headingAttributes} id="${id}">`;
    });
}

function findNavPath(items, url) {
  for (const item of items || []) {
    if (item.url === url) return [item];
    const children = findNavPath(item.children, url);
    if (children.length) return [item, ...children];
  }
  return [];
}

function navPathForUrl(groups, url) {
  for (const group of groups || []) {
    const path = findNavPath(group.items, url);
    if (path.length) return path;
  }
  return [];
}

export function navItemForUrl(groups, url) {
  return navPathForUrl(groups, url).at(-1) ?? null;
}

/** Use the navigation hierarchy for both listed pages and articles that name a collection as their parent. */
export function breadcrumbAncestors(groups, currentUrl, parentUrl) {
  return navPathForUrl(groups, parentUrl || currentUrl)
    .filter((item) => item.url && item.url !== currentUrl && item.url !== "/docs.html");
}

function validateDocumentationItems(items, pageUrls, docsUrls, errors) {
  for (const item of items || []) {
    if (typeof item.title !== "string" || !item.title.trim()) {
      errors.push(`documentation navigation item for ${item.url || "an unknown URL"} needs a title`);
    }
    // A label groups real page links; it must not invent a landing page just to supply a URL.
    const isGroupLabel = item.url === undefined && Array.isArray(item.children) && item.children.length > 0;
    if (!isGroupLabel) {
      if (typeof item.url !== "string" || !item.url.startsWith("/")) {
        errors.push(`documentation navigation item ${item.title || "without a title"} needs a root-relative URL`);
      } else {
        if (docsUrls.has(item.url)) errors.push(`duplicate documentation navigation URL ${item.url}`);
        docsUrls.add(item.url);
        if (!pageUrls.has(item.url)) errors.push(`documentation navigation references missing page ${item.url}`);
      }
    }
    validateDocumentationItems(item.children, pageUrls, docsUrls, errors);
  }
}

export function validateSiteData(siteData, navigation, pages) {
  const errors = [];
  const journal = siteData?.journal;
  for (const key of ["author", "indexUrl", "urlPrefix", "feedUrl"]) {
    if (typeof journal?.[key] !== "string" || !journal[key].trim()) errors.push(`site.journal.${key} must be non-blank text`);
  }
  try {
    new URL(siteData?.url);
  } catch {
    errors.push("site.url must be an absolute URL");
  }

  const pageUrls = new Set();
  for (const page of pages || []) {
    if (!page.url) continue;
    if (pageUrls.has(page.url)) errors.push(`duplicate page URL ${page.url}`);
    pageUrls.add(page.url);
  }

  const docsUrls = new Set();
  for (const group of navigation?.docsGroups || []) {
    validateDocumentationItems(group.items, pageUrls, docsUrls, errors);
  }

  if (journal?.indexUrl && !pageUrls.has(journal.indexUrl)) errors.push(`journal index references missing page ${journal.indexUrl}`);
  for (const page of pages || []) {
    const parent = page.data?.breadcrumbParent;
    if (!parent) continue;
    if (parent === page.url) errors.push(`page cannot be its own breadcrumb parent: ${page.url}`);
    if (!pageUrls.has(parent)) errors.push(`breadcrumb parent references missing page ${parent}`);
    if (page.data.layout === "layouts/base.hbs" && !docsUrls.has(parent)) {
      errors.push(`breadcrumb parent is missing from documentation navigation: ${parent}`);
    }
  }

  if (errors.length) throw new Error(`[site-data] ${errors.join("; ")}`);
}

export function journalArticleUrl(siteData, slug) {
  const prefix = siteData.journal.urlPrefix.endsWith("/") ? siteData.journal.urlPrefix : `${siteData.journal.urlPrefix}/`;
  return `${prefix}${slug}.html`;
}

export function orderJournalEntries(collection, newestGroupsFirst = false) {
  const groups = new Map();

  for (const [index, entry] of (collection || []).entries()) {
    const seriesTitle = entry.data?.series?.title;
    const key = seriesTitle ? `series:${seriesTitle}` : `entry:${entry.url}`;
    if (!groups.has(key)) groups.set(key, { entries: [], firstIndex: index });
    groups.get(key).entries.push(entry);
  }

  const orderedGroups = [...groups.values()].map((group) => {
    const firstPart = group.entries.find((entry) => entry.data?.series?.part === 1);
    const datedEntry = firstPart || group.entries[0];
    return {
      ...group,
      published: isoDate(datedEntry.data?.date ?? datedEntry.date) || "",
    };
  }).sort((left, right) => {
    const byDate = left.published.localeCompare(right.published);
    if (byDate) return newestGroupsFirst ? -byDate : byDate;
    return left.firstIndex - right.firstIndex;
  });

  return orderedGroups.flatMap((group) => [...group.entries].sort((left, right) => {
    const leftPart = left.data?.series?.part;
    const rightPart = right.data?.series?.part;
    if (leftPart && rightPart) return newestGroupsFirst ? rightPart - leftPart : leftPart - rightPart;
    return 0;
  }));
}

export function journalNeighbor(collection, currentUrl, direction) {
  const entries = orderJournalEntries(collection);
  const index = entries.findIndex((entry) => entry.url === currentUrl);
  if (index < 0) return null;
  const candidate = direction === "older" ? entries[index - 1] : entries[index + 1];
  if (!candidate) return null;
  return { title: candidate.data.title, url: candidate.url, category: candidate.data.category };
}

export function collectionSchema(siteData, collection) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: siteData.journal.title,
    description: siteData.journal.description,
    url: new URL(siteData.journal.indexUrl, siteData.url).toString(),
    hasPart: (collection || []).filter((entry) => !entry.data.draft).map((entry) => ({
      "@type": "TechArticle",
      headline: entry.data.title,
      url: new URL(entry.url, siteData.url).toString(),
    })),
  };
}

export function hardenExternalLinks(html, siteUrl) {
  const siteOrigin = new URL(siteUrl).origin;
  return html.replace(/<a\b([^>]*?)\bhref=(["'])(https?:\/\/[^"']+)\2([^>]*)>/gi, (match, before, quote, href, after) => {
    let parsed;
    try {
      parsed = new URL(href);
    } catch {
      return match;
    }
    if (parsed.origin === siteOrigin) return match;

    let tag = `<a${before}href=${quote}${href}${quote}${after}>`;
    if (!/\btarget=/i.test(tag)) tag = tag.replace(/>$/, ' target="_blank">');
    if (!/\brel=/i.test(tag)) tag = tag.replace(/>$/, ' rel="noopener noreferrer">');
    return tag;
  });
}
