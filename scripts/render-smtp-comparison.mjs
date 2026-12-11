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
const report = readFileSync(reportPath, "utf8").replaceAll("\r\n", "\n");
const sections = report.trim().split(/(?=^## )/m);
const { world, growth } = comparison;

function radar({ rings, spokes }, first, second, showOpenChecks) {
  const grid = rings.map(ring => `<polygon points="${ring.points}"/>`).join("");
  const lines = spokes.map(({ end }) => `<line x1="0" y1="0" x2="${end.x}" y2="${end.y}"/>`).join("");
  const labels = spokes.map(({ short, label, anchor }) =>
    `<text x="${label.x}" y="${label.y}" text-anchor="${anchor}">${escape(short)}</text>`
  ).join("");
  const ticks = showOpenChecks ? rings.map(({ label, tickY }) => `<text x="5" y="${tickY}">${label}</text>`).join("") : "";
  const markers = showOpenChecks ? [first, second].map((library, index) => library.areas
    .filter(area => area.open)
    .map(({ point }) => `<circle class="open series-${index}" cx="${point.x}" cy="${point.y}" r="3.5"/>`)
    .join("")).join("") : "";
  return `<svg viewBox="-201 -136 402 272" aria-hidden="true">
    <g class="grid">${grid}${lines}</g>
    <polygon class="trace series-0" points="${first.points}"/>
    <polygon class="trace series-1" points="${second.points}"/>
    ${markers}<g class="labels" dominant-baseline="central">${labels}</g>${ticks ? `<g class="ticks">${ticks}</g>` : ""}
  </svg>`;
}

function legend(first, second) {
  return `<div class="legend"><span>${escape(first)}</span><span>${escape(second)}</span></div>`;
}

function peerChart(peer) {
  const open = peer.areas.filter(area => area.open).map(area => `${area.short} (${area.open})`);
  return `<figure>
    <h3><a href="#profile-${peer.id}">${escape(peer.label)} · ${escape(peer.version)}</a></h3>
    ${radar(world, world.reference, peer, true)}
    ${open.length ? `<figcaption>Open checks · ${escape(open.join(", "))}</figcaption>` : ""}
  </figure>`;
}

function printStars({ stars }) {
  const symbols = stars.map(({ width }) =>
    `<svg viewBox="0 0 20 20" aria-hidden="true"><svg width="${width}" height="20" overflow="hidden"><path d="${growth.starPath}"/></svg></svg>`
  ).join("");
  return `<span class="smtp-growth-stars" aria-hidden="true">${symbols || "0"}</span>`;
}

function growthChart(panel) {
  const changes = panel.changes.map(({ short, before, after }) => `<span>
    ${escape(short)} <strong class="smtp-growth-rating" role="img" aria-label="${before.label} to ${after.label}">
      ${printStars(before)}<span aria-hidden="true">→</span>${printStars(after)}
    </strong></span>`);
  return `<figure>
    <h3>${escape(panel.title)}</h3>
    ${radar(growth, panel.after, panel.before, false)}
    ${legend(panel.after.name + " · " + panel.after.version, panel.before.name + " · " + panel.before.version)}
    <figcaption class="growth-changes">${changes.join("")}</figcaption>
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
  return `<h3>${escape(area.title)} · ${area.count}/${area.total}${unverified}</h3>
    <table><thead><tr><th>Check</th><th>Finding</th><th>Evidence and application work</th></tr></thead>
    <tbody>${area.cells.map(printFinding).join("")}</tbody></table>`;
}

function renderSection(section) {
  if (section.startsWith("## Reading the comparison")) {
    const methodology = section.replace(/^<!-- \/?smtp-comparison:summary -->\n/gm, "");
    return page(markdown.render(methodology), 'id="comparison-method"');
  }
  if (section.startsWith("## Radar profiles")) {
    const intro = section.split("<!-- smtp-comparison:radars -->")[0];
    return Array.from({ length: Math.ceil(world.peers.length / 4) }, (_, index) => {
      const peers = world.peers.slice(index * 4, index * 4 + 4);
      return page(markdown.render(intro)
        + legend(`SJM ${world.reference.version}`, "Comparison stack")
        + `<div class="charts charts--${peers.length}">${peers.map(peerChart).join("")}</div>`);
    }).join("");
  }
  const profile = world.libraries.find(library => section.startsWith(`## ${library.label} · ${library.version}\n`));
  if (profile) {
    const [intro] = section.split(/(?=^### )/m);
    const first = markdown.render(intro) + profile.areas.slice(0, 4).map(printArea).join("");
    const second = `<h2>${escape(profile.label)} · ${escape(profile.version)}</h2>` + profile.areas.slice(4).map(printArea).join("");
    return page(first, `id="profile-${profile.id}" data-profile="${profile.id}"`) + page(second, "data-profile");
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
const ratingsStyle = readFileSync(new URL("../src/_includes/styles/smtp-growth-ratings.css", import.meta.url), "utf8");
const title = "The world-class SMTP framework";
const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title><style>${style}\n${ratingsStyle}</style></head>
<body>
${sections.map(renderSection).join("\n")}
</body>
</html>\n`;
writeFileSync(outputPath, html);
