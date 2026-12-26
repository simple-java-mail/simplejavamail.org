import { readFileSync, writeFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import comparison from "../src/_data/smtpComparison.mjs";

const [reportPath, outputPath] = process.argv.slice(2);
if (!reportPath || !outputPath) {
  console.error("Usage: node scripts/render-smtp-comparison.mjs <research-markdown> <print-html>");
  process.exit(2);
}

const markdown = new MarkdownIt();
const escape = markdown.utils.escapeHtml;
const report = readFileSync(reportPath, "utf8").replaceAll("\r\n", "\n")
  .replace(/^<!-- \/?smtp-comparison:(?:summary|commands|dispatch) -->\n/gm, "");
const sections = report.trim().split(/(?=^## )/m);
const { world, growth, allLibraries } = comparison;

function radar({ rings, spokes }, first, second, { showOpenChecks = false, description, competitorOutline } = {}) {
  const grid = rings.map(ring => `<polygon points="${ring.points}"/>`).join("");
  const lines = spokes.map(({ end }) => `<line x1="0" y1="0" x2="${end.x}" y2="${end.y}"/>`).join("");
  const labels = spokes.map(({ short, label, anchor }) =>
    `<text x="${label.x}" y="${label.y}" text-anchor="${anchor}">${escape(short)}</text>`
  ).join("");
  const ticks = rings.map(({ label, tickY }) => `<text x="5" y="${tickY}">${label}</text>`).join("");
  const markers = showOpenChecks ? [first, second].map((library, index) => library.areas
    .filter(area => area.open)
    .map(({ point }) => `<circle class="open series-${index}" cx="${point.x}" cy="${point.y}" r="3.5"/>`)
    .join("")).join("") : "";
  const accessibility = description ? `role="img" aria-label="${escape(description)}"` : 'aria-hidden="true"';
  const outline = competitorOutline ? `
    <defs><linearGradient id="competitor-spectrum">${competitorOutline.stops.map(({ color, offset }) =>
      `<stop offset="${offset}" stop-color="${color}"/>`).join("")}</linearGradient></defs>
    <polygon class="competitors" points="${competitorOutline.points}" fill="none" stroke="url(#competitor-spectrum)"/>` : "";
  return `<svg viewBox="-201 -136 402 272" ${accessibility}>
    <g class="grid">${grid}${lines}</g>
    ${outline}
    <polygon class="trace series-0" points="${first.points}"/>
    <polygon class="trace series-1" points="${second.points}"/>
    ${markers}<g class="labels" dominant-baseline="central">${labels}</g><g class="ticks">${ticks}</g>
  </svg>`;
}

function legend(first, second) {
  return `<div class="legend"><span>${escape(first)}</span><span>${escape(second)}</span></div>`;
}

function peerChart(peer) {
  const open = peer.areas.filter(area => area.open).map(area => `${area.short} (${area.open})`);
  return `<figure>
    <h3><a href="#profile-${peer.id}">${escape(peer.label)} · ${escape(peer.version)}</a></h3>
    ${radar(world, world.reference, peer, { showOpenChecks: true })}
    ${open.length ? `<figcaption>Open checks · ${escape(open.join(", "))}</figcaption>` : ""}
  </figure>`;
}

function growthChart(panel) {
  const changes = panel.changes.map(({ short, before, after }) => `${short}: ${before.label} to ${after.label}.`).join(" ");
  const { competitorOutline } = panel;
  const description = [panel.title, changes, competitorOutline?.summary].filter(Boolean).join(" ");
  return `<figure>
    <h3>${escape(panel.title)}</h3>
    ${radar(growth, panel.after, panel.before, { description, competitorOutline })}
    ${legend(panel.after.name + " · " + panel.after.version, panel.before.name + " · " + panel.before.version)}
    ${competitorOutline ? '<figcaption>The rainbow line shows the best <a href="#comparison-method">competitor</a> score on each spoke.</figcaption>' : ""}
  </figure>`;
}

function page(content, attributes = "") {
  return `<section class="page" ${attributes}>${content}</section>`;
}

function printFinding({ task, evidence }) {
  const links = [{ label: evidence.component, url: evidence.source }, ...evidence.references];
  const sources = links.map(({ label, url }) => {
    const target = new URL(url, "https://www.simplejavamail.org");
    return `<a href="${escape(target.href)}">${escape(label)}</a>`;
  }).join(" · ");
  return `<tr><td>${escape(task)}</td><td>${escape(evidence.label)}</td>
    <td>${markdown.renderInline(evidence.explanation)} <span class="sources">${sources}</span></td></tr>`;
}

function printArea(area) {
  const unverified = area.open ? ` · ${area.open} unverified` : "";
  const heading = `<tbody><tr><th colspan="3">${escape(area.title)} · ${area.count}/${area.total}${unverified}</th></tr>`;
  return heading + area.cells.map(printFinding).join("") + "</tbody>";
}

function profilePage(profile, areas, first) {
  const name = `${profile.label} · ${profile.version}`;
  const link = new URL(profile.release, "https://www.simplejavamail.org");
  const heading = `<h2><a href="${escape(link.href)}">${escape(name)}</a></h2>`;
  const table = `<table><thead><tr><th>Check</th><th>Finding</th><th>Evidence and application work</th></tr></thead>
    ${areas.map(printArea).join("")}</table>`;
  const detail = first && profile.transfer.source
    ? `<p><a href="${escape(profile.transfer.source)}">${escape(profile.transfer.label ?? "BDAT handling")}</a> · <a href="#smtp-commands">Compare SMTP exchanges</a></p>`
    : "";
  return page(heading + table + detail, first ? `id="profile-${profile.id}" data-profile` : "data-profile");
}

function renderSection(section) {
  if (section.startsWith("## Reading the comparison")) {
    return page(markdown.render(section), 'id="comparison-method"');
  }
  if (section.startsWith("## SMTP command comparison")) {
    return page(markdown.render(section), 'id="smtp-commands"');
  }
  if (section.startsWith("## Radar profiles")) {
    const intro = section.split("<!-- smtp-comparison:radars -->")[0];
    const peers = allLibraries.filter(peer => peer.id !== world.reference.id);
    const pages = Math.ceil(peers.length / 4);
    return Array.from({ length: pages }, (_, index) => {
      const start = Math.ceil(index * peers.length / pages);
      const group = peers.slice(start, Math.ceil((index + 1) * peers.length / pages));
      return page(markdown.render(intro)
        + legend(`SJM ${world.reference.version}`, "Comparison stack")
        + `<div class="charts charts--${group.length}">${group.map(peerChart).join("")}</div>`);
    }).join("");
  }
  const profile = allLibraries.find(library => section.startsWith(`## ${library.label} · ${library.version}\n`));
  if (profile) {
    const split = Math.ceil(profile.areas.length / 2);
    return profilePage(profile, profile.areas.slice(0, split), true)
      + profilePage(profile, profile.areas.slice(split), false);
  }
  const growthHeading = "\n### Growth on the same checks\n";
  if (section.includes(growthHeading)) {
    const [main, details] = section.split(growthHeading);
    return page(markdown.render(main))
      + page(markdown.render("## Growth on the same checks\n" + details.split("<!-- smtp-comparison:growth -->")[0])
        + `<div class="charts charts--2">${growth.panels.map(growthChart).join("")}</div>`, 'id="release-growth"');
  }
  return page(markdown.render(section));
}

const style = readFileSync(new URL("./smtp-comparison-print.css", import.meta.url), "utf8");
const title = "The world-class SMTP framework";
const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title><style>${style}</style></head>
<body>
${sections.map(renderSection).join("\n")}
</body>
</html>\n`;
writeFileSync(outputPath, html);
