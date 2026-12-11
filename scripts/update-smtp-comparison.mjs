import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import comparison from "../src/_data/smtpComparison.mjs";

const publicSite = "https://www.simplejavamail.org";
const headings = {
  summary: "Reading the comparison",
  radars: "Radar profiles",
  growth: "Growth on the same checks",
  profiles: "Capability profiles",
};

function table(columns, rows) {
  return [columns, columns.map(() => "---"), ...rows]
    .map(row => "| " + row.map(value => String(value).replaceAll("|", "\\|")).join(" | ") + " |")
    .join("\n");
}

function link(label, target) {
  return `[${label}](${new URL(target, publicSite).href})`;
}

function score(area) {
  return `${area.count}/${area.total}`;
}

function summary({ libraries, spokes, selectionNote }) {
  const rows = libraries.map(library => [library.label, library.version, ...library.areas.map(area =>
    score(area) + (area.open ? ` (${area.open} open)` : "")
  )]);
  return selectionNote + "\n\n" + table(["Stack", "Version", ...spokes.map(spoke => spoke.short)], rows);
}

function curve(id, label, library) {
  const values = library.areas.map(area => +(3 * area.fraction).toFixed(3));
  return `  curve ${id}["${label}"]{${values.join(",")}}`;
}

function radars({ reference, peers, spokes }) {
  return peers.map(peer => {
    const axis = spokes.map(({ id, short }, index) => {
      const open = reference.areas[index].open || peer.areas[index].open;
      return `${id}["${short}${open ? " ?" : ""}"]`;
    });
    const diagrams = [
      "```mermaid", "radar-beta", "  axis " + axis.join(", "),
      curve("sjm", `SJM ${reference.version}`, reference), curve("peer", peer.label, peer),
      "  min 0", "  max 3", "  ticks 3", "  graticule polygon", "```",
    ];
    const open = peer.areas.filter(area => area.open).map(area => `${area.short} (${area.open})`);
    const note = open.length ? `\n\nOpen checks for ${peer.name} in ${open.join(", ")}.` : "";
    return `### ${peer.label} ${peer.version}\n\n${diagrams.join("\n")}${note}`;
  }).join("\n\n");
}

function growth({ panels }) {
  return panels.map(({ title, before, after, changes }) => {
    const rows = changes.map(({ short, before, after }) => [short, before.checks, after.checks]);
    return `### ${title}\n\n` + table(["Spoke", before.version, after.version], rows);
  }).join("\n\n");
}

function evidenceLinks(evidence) {
  return [link(evidence.component, evidence.source), ...evidence.references.map(item => link(item.label, item.url))].join(" · ");
}

function profiles({ libraries }) {
  return libraries.map(library => {
    const areas = library.areas.map(area => {
      const detail = area.open ? ` · ${area.open} unverified` : "";
      const rows = area.cells.map(({ task, evidence }) => [task, evidence.label, evidence.explanation, evidenceLinks(evidence)]);
      return `### ${area.title} · ${score(area)}${detail}\n\n`
        + table(["Check", "Result", "What the application gets", "Evidence"], rows);
    });
    return [
      `## ${library.label} · ${library.version}`,
      link(`${library.label} ${library.version}`, library.release),
      `**Envelope PIPELINING.** ${library.pipeline.text} ${evidenceLinks(library.areas[0].cells.find(cell => cell.key === "pipelining").evidence)}`,
      ...areas,
    ].join("\n\n");
  }).join("\n\n");
}

function replaceSection(markdown, name, content) {
  const opener = `<!-- smtp-comparison:${name} -->`;
  const closer = `<!-- /smtp-comparison:${name} -->`;
  const start = markdown.indexOf(opener);
  const end = markdown.indexOf(closer, start);
  if (start < 0 || end < 0 || markdown.lastIndexOf(opener) !== start || markdown.lastIndexOf(closer) !== end) {
    throw new Error(`Expected one pair of comparison markers for “${headings[name]}”.`);
  }
  return markdown.slice(0, start) + opener + "\n\n" + content + "\n\n" + markdown.slice(end);
}

const [reportPath, mode] = process.argv.slice(2);
if (!reportPath || (mode !== "--check" && mode !== "--write")) {
  console.error("Usage: node scripts/update-smtp-comparison.mjs <research-markdown> --check|--write");
  process.exit(2);
}
const file = resolve(reportPath);
const original = readFileSync(file, "utf8");
let rendered = original.replaceAll("\r\n", "\n");
const sections = {
  summary: summary(comparison.world),
  radars: radars(comparison.world),
  growth: growth(comparison.growth),
  profiles: profiles(comparison.world),
};
for (const [name, content] of Object.entries(sections)) rendered = replaceSection(rendered, name, content);
if (original.includes("\r\n")) rendered = rendered.replaceAll("\n", "\r\n");
if (mode === "--write") {
  if (rendered !== original) writeFileSync(file, rendered);
  console.log("Updated the comparison scorecard, radars, release-day growth and evidence profiles.");
} else if (rendered !== original) {
  console.error("The research comparison is out of sync. Rerun with --write.");
  process.exitCode = 1;
} else {
  console.log("The research comparison matches the website data.");
}
