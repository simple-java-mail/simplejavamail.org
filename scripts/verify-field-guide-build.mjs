import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const [previewDirectory, productionDirectory] = process.argv.slice(2);
if (!previewDirectory || !productionDirectory) {
  throw new Error("Usage: node scripts/verify-field-guide-build.mjs PREVIEW_DIRECTORY PRODUCTION_DIRECTORY");
}
const route = "email-workload-field-guide.html";
const { guideGroups } = JSON.parse(readFileSync("src/guides/email-workloads.11tydata.json", "utf8"));
const scenarioCount = guideGroups.reduce((sum, group) => sum + group.scenarios.length, 0);
for (const directory of [previewDirectory, productionDirectory]) {
  const read = (file) => readFileSync(path.join(directory, file), "utf8");
  assert.ok(existsSync(path.join(directory, route)));
  for (const entry of ["features.html", "use-cases.html"]) {
    assert.ok(read(entry).includes('href="/patterns.html"'), entry);
  }
  for (const entry of ["docs.html", "patterns.html", "configuration.html"]) {
    assert.ok(read(entry).includes(`href="/${route}"`), entry);
  }
  const sidebar = read("configuration.html").match(/<nav class="docs-nav"[\s\S]*?<\/nav>/)[0];
  assert.match(sidebar, /href="\/patterns\.html">Patterns<\/a>\s*<ul class="docs-nav-children">\s*<li>\s*<a href="\/email-workload-field-guide\.html">Tactical Patterns<\/a>\s*<\/li>\s*<li>\s*<a href="\/strategic-patterns\.html">Strategic Patterns<\/a>/);
  assert.ok(read("sitemap.xml").includes(`/${route}`));
  // A Journal article can link to the guide. The guide itself must never become a Journal entry.
  assert.doesNotMatch(read("journal/feed.xml"), /<(?:link|guid)\b[^>]*>[^<]*\/email-workload-field-guide\.html/);
  assert.doesNotMatch(read("engineering-journal.html"), /<article\b[^>]*>[\s\S]*?<h2[^>]*>\s*<a href="\/email-workload-field-guide\.html"/);
  {
    const html = read(route);
    assert.match(html, /rel="canonical" href="https:\/\/www.simplejavamail.org\/email-workload-field-guide.html"/);
    assert.doesNotMatch(html, /name="robots" content="noindex, nofollow"|Working draft/i);
    assert.equal((html.match(/class="field-guide-goal"/g) || []).length, scenarioCount);
    assert.doesNotMatch(html, /field-guide-check|Try it:/);
    assert.equal((html.match(/class="field-guide-section-toc"/g) || []).length, guideGroups.length);
    for (const group of guideGroups) {
      for (const scenario of group.scenarios) assert.ok(html.includes(`href="#${scenario.id}"`));
    }
    assert.doesNotMatch(html, /data-comments-url|journal-entry-navigation/);
    assert.match(html, /href="\/assets\/field-guide.css"/);
  }
  assert.equal(read("assets/guides/email-workloads/FieldGuideExamples.java"),
    readFileSync("src/assets/guides/email-workloads/FieldGuideExamples.java", "utf8"));
}
console.log(`Field-guide build checks passed: entry points and sitemap in both builds, canonical URL, ${scenarioCount} targets, local scenario indexes, independent Journal/feed and unchanged download.`);
