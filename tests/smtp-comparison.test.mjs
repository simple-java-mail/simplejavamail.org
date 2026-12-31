import assert from "node:assert/strict";
import { mkdtempSync, unlinkSync, rmdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";
import Eleventy from "@11ty/eleventy";
import { DomUtils, parseDocument } from "htmlparser2";
import smtpComparison from "../src/_data/smtpComparison.mjs";

const world = "/smtp-libraries-across-languages.html";
const java = "/feature-matrix.html";
const releaseJournal = "/journal/so-lets-discuss-simple-java-mail-10.html";
const researchPdf = "https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/docs/research/simple-java-mail-world-class-smtp-research.pdf";
const pages = new Map();
const all = (root, predicate) => DomUtils.findAll(predicate, root.children);
const byId = (root, id) => DomUtils.findOne(element => element.attribs.id === id, root.children);
const hasClass = (element, name) => element.attribs.class?.split(/\s+/).includes(name);

before(async () => {
  const site = new Eleventy("src", "dist", { configPath: "eleventy.config.mjs", quietMode: true });
  for (const page of await site.toJSON()) pages.set(page.url, page.content);
});

test("both comparison pages are reachable from Compare and the docs directory", () => {
  for (const route of [java, world]) {
    const doc = parseDocument(pages.get(route));
    const compareMenu = byId(doc, "primary-compare-submenu");
    const topLink = compareMenu.parent.children.find(el => el.name === "a");
    assert.equal(DomUtils.textContent(topLink).trim(), "Compare");
    assert.equal(topLink.attribs.href, java);
    for (const nav of [compareMenu, all(doc, el => hasClass(el, "compare-destinations"))[0]]) {
      const links = all(nav, el => el.name === "a");
      assert.deepEqual(links.map(link => link.attribs.href), [java, world]);
      assert.deepEqual(links.filter(link => link.attribs["aria-current"] === "page").map(link => link.attribs.href), [route]);
    }
    const docs = byId(parseDocument(pages.get("/docs.html")), "main-content");
    assert.ok(all(docs, el => el.name === "a" && el.attribs.href === route).length);
  }
});

const peers = [
  ["mailkit", "MailKit + MimeKit", "C# / .NET"], ["nodemailer", "Nodemailer", "JavaScript / Node.js"],
  ["symfony", "Symfony Mailer", "PHP"], ["phpmailer", "PHPMailer", "PHP"],
  ["python", "email + smtplib", "Python"], ["ruby", "Mail + Rails Action Mailer", "Ruby"],
  ["lettre", "Lettre", "Rust"], ["go-mail", "go-mail", "Go"],
  ["vertx", "Eclipse Vert.x Mail Client", "Java"], ["chilkat", "Chilkat MailMan", "Java"],
];
const libraryIds = ["sjm", ...peers.map(([id]) => id)];
const byClass = (root, name) => all(root, el => hasClass(el, name));
const byTag = (root, tag) => all(root, el => el.name === tag);
const libraryRows = table => byTag(table, "tr").filter(row => row.attribs["data-library"]);
const libraryId = el => el.attribs["data-library"];
const textOf = node => DomUtils.textContent(node).replace(/\s+/g, " ").trim();

test("the Java diagnostics row and release overview distinguish offline previews from relay probes", () => {
  const diagnostics = byTag(parseDocument(pages.get(java)), "tr")
    .find(row => textOf(row).startsWith("Diagnostics and settings inspection"));
  for (const section of [diagnostics, parseDocument(pages.get(releaseJournal))]) {
    const links = byTag(section, "a").map(link => link.attribs.href);
    for (const id of ["section-preview-envelope", "section-smtp-capabilities", "section-probe-recipients"]) {
      assert.ok(links.includes("/debugging.html#" + id), "Missing diagnostic guide for " + id);
    }
  }
});

test("each comparison intro has a whole-card link explaining the other comparison", () => {
  for (const [from, to, hero] of [[world, java, "world-hero"], [java, world, "compare-hero"]]) {
    const doc = parseDocument(pages.get(from));
    const banners = byClass(doc, "compare-banner");
    assert.equal(banners.length, 1);
    const [banner] = banners;
    assert.equal(byClass(byClass(doc, hero)[0], "compare-banner")[0], banner);
    assert.equal(banner.name, "a");
    assert.equal(banner.attribs.href, to);
    assert.equal(byTag(banner, "a").length, 0);
    const title = byId(banner, banner.attribs["aria-labelledby"]);
    const description = byId(banner, banner.attribs["aria-describedby"]);
    assert.ok(title?.name === "h2" && textOf(title));
    assert.ok(description?.name === "p" && textOf(description));
  }
});

test("both comparisons link to the homepage journey before Capabilities", () => {
  const javaDoc = parseDocument(pages.get(java));
  const worldDoc = parseDocument(pages.get(world));
  const fit = byClass(javaDoc, "fit-primary")[0];
  const next = byClass(worldDoc, "world-next")[0];
  const scoringNotes = byClass(worldDoc, "world-method")[0];
  assert.equal(next.parent, scoringNotes.parent);
  const siblings = next.parent.children;
  assert.ok(siblings.indexOf(next) > siblings.indexOf(scoringNotes));
  for (const section of [fit, next]) {
    const actions = byClass(section, "compare-next-links")[0];
    assert.deepEqual(byTag(actions, "a").map(link => link.attribs.href), ["/#start-small", "/features.html"]);
  }
});

const javaPeers = [
  ["spring-mail", "Spring Mail"], ["commons-email", "Commons Email"],
  ["sjm", "Simple Java Mail"], ["vertx", "Eclipse Vert.x Mail Client"], ["chilkat", "Chilkat MailMan"],
];

for (const [name, route, baseline, choices, selected] of [
  ["Cross-language", world, "sjm", peers, ["mailkit", "nodemailer"]],
  ["Java", java, "angus", javaPeers, ["spring-mail", "commons-email", "sjm"]],
]) {
  const libraryIds = [baseline, ...choices.map(([id]) => id)];

  test(name + " radar legend, traces and score table share their library identities", () => {
    const doc = parseDocument(pages.get(route));
    const options = byClass(doc, "world-option");
    assert.deepEqual(options.map(libraryId), libraryIds.slice(1));
    assert.deepEqual(options.map(textOf), choices.map(([, name, language]) => language ? name + " " + language : name));
    const inputs = options.map(option => byTag(option, "input")[0]);
    assert.ok(inputs.every(input => input.attribs.type === "checkbox"));
    assert.deepEqual(inputs.map(input => input.attribs.value), libraryIds.slice(1));
    assert.deepEqual(inputs.filter(input => "checked" in input.attribs).map(input => input.attribs.value), selected);
    const radars = byClass(doc, "world-radar");
    assert.equal(radars.length, 1);
    const traces = byClass(radars[0], "world-trace");
    const hoverTargets = byClass(radars[0], "world-trace-hit");
    assert.deepEqual(traces.map(libraryId), libraryIds);
    const geometry = polygon => [libraryId(polygon), polygon.attribs.points];
    assert.deepEqual(hoverTargets.map(geometry), traces.map(geometry));
    assert.deepEqual(byClass(radars[0], "world-reference-trace").map(libraryId), [baseline]);
    assert.deepEqual(byClass(radars[0], "world-baseline").map(libraryId), [baseline]);
    assert.deepEqual(byClass(radars[0], "world-tick").map(textOf), ["★", "★★", "★★★"]);
    const scores = byClass(doc, "world-scores")[0];
    assert.deepEqual(libraryRows(scores).map(libraryId), libraryIds);
    assert.deepEqual(byClass(scores, "world-reference-row").map(libraryId), [baseline]);
    const versions = libraryRows(scores).map(row => byTag(byTag(row, "th")[0], "a")[0]);
    assert.ok(versions.every(link => link.attribs.href && /\d+\.\d+/.test(textOf(link))));
  });

  test(name + " radar and stars count only provided tasks", () => {
    const doc = parseDocument(pages.get(route));
    const axes = byClass(doc, "world-axis");
    const spokes = byClass(doc, "world-spoke");
    assert.deepEqual(axes.map(textOf), ["SMTP", "Messages", "Pooling", "Dispatch", "Recovery", "Diagnostics", "Integrations", "Relay tools", "Network", "TLS"]);
    assert.deepEqual(axes.map(axis => axis.attribs.href), spokes.map(spoke => "#" + byClass(spoke, "world-checks")[0].attribs.id));
    const integrations = axes.find(axis => axis.attribs.href === "#integration");
    assert.equal(textOf(integrations), "Integrations");
    assert.equal(textOf(byTag(byId(doc, "integration").parent, "summary")[0]), "Ready-made integrations");
    const scores = byClass(doc, "world-scores")[0];
    assert.deepEqual(byTag(byTag(scores, "thead")[0], "th").slice(1).map(textOf), axes.map(textOf));
    const rows = libraryRows(scores);
    const points = polygon => polygon.attribs.points.split(/\s+/);
    const rings = byTag(byClass(doc, "world-grid")[0], "polygon").map(points);
    assert.equal(rings.length, 3);
    const traces = byClass(doc, "world-trace").map(points);
    assert.ok(traces.every(trace => trace.length === spokes.length));

    for (const [axisIndex, spoke] of spokes.entries()) {
      const table = byClass(spoke, "world-checks")[0];
      const tasks = byTag(byTag(table, "thead")[0], "th").slice(1).map(textOf);
      assert.equal(tasks.length, table.attribs.id === "protocol" ? 4 : 3);
      const evidenceRows = libraryRows(table);
      assert.deepEqual(evidenceRows.map(libraryId), libraryIds);
      for (const [libraryIndex, row] of evidenceRows.entries()) {
        const cells = byTag(row, "td");
        assert.equal(cells.length, tasks.length);
        for (const [taskIndex, cell] of cells.entries()) {
          const heading = byClass(cell, "world-check-heading")[0];
          assert.equal(textOf(byClass(heading, "world-mobile-label")[0]), tasks[taskIndex]);
          const status = byClass(heading, "world-status");
          assert.equal(status.length, 1);
          assert.ok(["Provided", "Handled elsewhere", "Opt-in", "Unverified"].includes(textOf(status[0])));
          const sources = byClass(cell, "world-check-source");
          assert.ok(sources.length, "Each finding links to evidence");
          for (const source of sources) {
            assert.match(source.attribs.href, /^(?:https:\/\/|\/|#.)/);
            assert.ok(textOf(source), "Each finding names its source");
          }
        }
        const provided = byClass(row, "world-status--provided").length;
        const open = byClass(row, "world-status--open").length;
        const score = byClass(rows[libraryIndex], "world-score")[axisIndex];
        assert.equal(row.attribs.id, table.attribs.id + "-" + libraryIds[libraryIndex]);
        assert.equal(score.attribs.href, "#" + row.attribs.id);
        const stars = byClass(score, "world-stars")[0];
        assert.equal(stars.attribs["aria-hidden"], "true");
        const fills = ["empty", "quarter", "half", "three-quarters", "full"];
        assert.equal(byTag(stars, "span").length, 3);
        const filledQuarters = byTag(stars, "span").reduce((sum, star) => {
          const fill = fills.findIndex(name => hasClass(star, "world-star--" + name));
          assert.ok(fill >= 0);
          return sum + fill;
        }, 0);
        assert.equal(filledQuarters, 12 * provided / tasks.length);
        assert.equal(textOf(byClass(score, "world-fraction")[0]), provided + "/" + tasks.length);
        assert.ok(score.attribs["aria-label"].includes(provided + " of " + tasks.length + " checks met"));
        assert.deepEqual(byTag(score, "small").map(textOf), open ? [open + " unverified"] : []);
        const coords = traces[libraryIndex][axisIndex].split(",").map(Number);
        const full = rings[2][axisIndex].split(",").map(Number);
        assert.ok(coords.every((coord, i) => Math.abs(coord - full[i] * provided / tasks.length) < 0.011));
        const markers = byClass(doc, "world-open-point").filter(marker => marker.attribs.href === score.attribs.href);
        assert.equal(markers.length, open ? 1 : 0);
        if (open) {
          const point = byTag(markers[0], "circle")[0].attribs;
          assert.deepEqual([Number(point.cx), Number(point.cy)], coords);
          assert.equal(libraryId(markers[0]), libraryId(row));
          assert.ok(markers[0].attribs["aria-label"].includes(open + " unverified"));
        }
      }
    }
  });
}

test("the Java radar links the profiles to the comparison tables and reuses the cross-language checks", () => {
  const doc = parseDocument(pages.get(java));
  const sections = byTag(byId(doc, "main-content"), "section").map(section => section.attribs.id);
  const [profiles, radar, tradeoffs, matrix] = ["profiles", "smtp-capabilities", "smtp-tradeoffs", "responsibility-matrix"].map(id => sections.indexOf(id));
  assert.ok(profiles >= 0 && profiles < radar && radar < tradeoffs && tradeoffs < matrix);
  assert.deepEqual(byTag(byId(doc, "profiles"), "h3").map(textOf), ["Jakarta Mail / Angus Mail", "Spring Mail", "Apache Commons Email", "Simple Java Mail"]);
  const chart = byId(doc, "smtp-capabilities");
  assert.equal(byClass(chart, "world-radar").length, 1);
  assert.equal(textOf(byClass(chart, "world-baseline")[0]), "Jakarta Mail / Angus baseline");

  const worldDoc = parseDocument(pages.get(world));
  const trace = (page, id) => byClass(page, "world-trace").find(polygon => libraryId(polygon) === id).attribs.points;
  const checks = page => byClass(page, "world-checks").map(table => byTag(byTag(table, "thead")[0], "th").map(textOf));
  for (const id of ["sjm", "vertx", "chilkat"]) assert.equal(trace(doc, id), trace(worldDoc, id));
  assert.deepEqual(checks(doc), checks(worldDoc));
  const names = byTag(byTag(byId(doc, "smtp-tradeoffs"), "thead")[0], "th").slice(1).map(textOf);
  assert.deepEqual(names, ["Eclipse Vert.x Mail Client", "Chilkat MailMan", "Simple Java Mail"]);
});

test("the Toolbox completes the three integration checks on both comparisons", () => {
  for (const route of [java, world]) {
    const doc = parseDocument(pages.get(route));
    const row = byId(doc, "integration-sjm");
    const [substitute, framework, durable] = byTag(row, "td");
    assert.ok([substitute, framework, durable].every(cell => byClass(cell, "world-status--provided").length === 1));
    const sources = byClass(durable, "world-check-source").map(link => link.attribs.href);
    assert.ok(sources.includes("/integration-toolbox.html#section-send-claimed-job"));
    assert.ok(sources.includes("/patterns/transaction-outbox.html#follow-one-job"));
  }
});

test("the release-day growth radars use the comparison axes and count one extra Angus SMTP check", () => {
  const doc = parseDocument(pages.get(releaseJournal));
  const figure = byId(doc, "capability-growth");
  assert.ok(figure);
  assert.deepEqual(byTag(figure, "a").map(link => [textOf(link), link.attribs.href]), [
    ["competitor", world + "#comparison-chart"],
  ]);
  assert.ok(byId(parseDocument(pages.get(world)), "comparison-chart"));
  assert.equal(byTag(figure, "ul").length, 0);
  const chart = parseDocument(pages.get(java));
  const names = byClass(chart, "world-axis").map(textOf);
  const panels = byClass(figure, "journal-growth-panel");
  assert.deepEqual(panels.map(libraryId), ["sjm", "angus"]);
  const ringPoints = byTag(byClass(chart, "world-grid")[0], "polygon").map(polygon => polygon.attribs.points);
  for (const panel of panels) {
    assert.deepEqual(byTag(byClass(panel, "journal-growth-labels")[0], "text").map(textOf), names);
    assert.deepEqual(byTag(byClass(panel, "journal-growth-grid")[0], "polygon").map(polygon => polygon.attribs.points), ringPoints);
    assert.deepEqual(byTag(byTag(panel, "svg")[0], "text").map(textOf), names);
  }
  const trace = (root, name) => byClass(root, name)[0].attribs.points.split(" ");
  const [sjm, angus] = panels;
  assert.equal(trace(angus, "journal-growth-before")[0], "0,-51");
  for (const panel of panels) assert.equal(trace(panel, "journal-growth-after")[0], "0,-76.5");
  assert.deepEqual(trace(angus, "journal-growth-after"), smtpComparison.java.reference.points.split(" "));
  assert.deepEqual(trace(sjm, "journal-growth-after"), smtpComparison.world.reference.points.split(" "));
  const changes = textOf(byId(sjm, "growth-sjm-changes"));
  assert.match(changes, /Pooling: 2 stars to 3 stars/);
  assert.match(changes, /Dispatch: 0 stars to 3 stars/);
  assert.doesNotMatch(changes, /Network: /);
  assert.equal(trace(sjm, "journal-growth-before")[names.indexOf("Network")], ringPoints[2].split(" ")[names.indexOf("Network")]);
  const [outline] = byClass(sjm, "journal-growth-competitors").filter(item => item.name === "polygon");
  assert.equal(outline.attribs.fill, "none");
  const stops = byTag(byId(sjm, "growth-sjm-rainbow"), "stop");
  assert.equal(stops.length, 7);
  assert.equal(new Set(stops.map(stop => stop.attribs["stop-color"])).size, 7);
  assert.equal(outline.attribs.stroke, "url(#growth-sjm-rainbow)");
  assert.ok(outline.parent.children.indexOf(outline) < outline.parent.children.indexOf(byClass(sjm, "journal-growth-after")[0]));
  assert.equal(byClass(angus, "journal-growth-competitors").length, 0);
  const alternatives = [...smtpComparison.world.peers, ...smtpComparison.java.libraries.filter(library => library.id !== "sjm")];
  const highestPerSpoke = names.map((_, index) =>
    alternatives.reduce((best, library) => library.areas[index].count > best.count ? library.areas[index] : best, { count: -1 })
  );
  assert.equal(outline.attribs.points, highestPerSpoke.map(({ point }) => `${point.x},${point.y}`).join(" "));
  assert.equal(textOf(byId(angus, "growth-angus-changes")), "SMTP: 1.5 stars to 2.25 stars.");
  assert.match(textOf(byId(sjm, "growth-sjm-changes")), /Recovery: 1 star to 3 stars\./);
  assert.match(textOf(byId(sjm, "growth-sjm-changes")), /Integrations: 2 stars to 3 stars\./);
});

test("all stacks use the same release checks for Pooling, Dispatch and Network", () => {
  // A provider can implement a task in several ways. Keep each earned check visible, including ties.
  const capabilities = {
    sjm:             ["111", "111", "111"],
    nodemailer:      ["111", "100", "111"],
    "spring-mail":   ["110", "011", "101"],
    symfony:         ["110", "011", "000"],
    ruby:            ["100", "011", "000"],
    vertx:           ["101", "000", "110"],
    mailkit:         ["100", "000", "111"],
    chilkat:         ["100", "000", "110"],
    lettre:          ["100", "000", "001"],
    phpmailer:       ["100", "000", "001"],
    "go-mail":       ["100", "000", "001"],
    python:          ["100", "000", "000"],
    angus:           ["100", "000", "101"],
    "commons-email": ["000", "000", "101"],
  };
  for (const chart of [smtpComparison.java, smtpComparison.world]) {
    const keys = chart.spokes.flatMap(spoke => spoke.checks.map(check => check.key));
    assert.equal(keys.length, 31);
    assert.equal(new Set(keys).size, 31);
    for (const lib of chart.libraries) {
      const provided = ["workload", "dispatch", "network"].map(id =>
        lib.areas.find(area => area.id === id).cells.map(cell => Number(cell.evidence.status === "provided")).join(""));
      assert.deepEqual(provided, capabilities[lib.id], lib.id);
    }
  }
  for (const route of [world, java]) {
    const doc = parseDocument(pages.get(route));
    assert.match(textOf(doc), /31 checks in ten areas/);
    assert.doesNotMatch(textOf(doc), /proposed Angus path|earlier snapshot|What to expect at release|Release profile/);
    assert.ok(byTag(byId(doc, "network-sjm"), "a").some(link => link.attribs.href === "/configuration.html#section-proxy-bridge-ports"));
    assert.equal(byClass(byId(doc, "protocol-sjm"), "world-status--provided").length, 3);
  }
});

test("SMTP details separate grouping DATA, pipelining chunks and transferring binary bodies", () => {
  for (const route of [world, java]) {
    const doc = parseDocument(pages.get(route));
    const tables = byClass(doc, "world-protocol");
    assert.equal(tables.length, 1);
    assert.equal(byClass(byId(doc, "protocol").parent, "world-protocol")[0], tables[0]);
    const rows = byTag(tables[0], "tbody");
    assert.deepEqual(rows.map(libraryId), libraryRows(byId(doc, "protocol")).map(libraryId));
    for (const row of rows) {
      const id = libraryId(row);
      assert.ok(byTag(row, "a").length, id);
      const values = byClass(row, "world-protocol-value").map(textOf);
      const pipeline = ["sjm", "angus", "vertx", "nodemailer", "mailkit", "chilkat"].includes(id);
      const groupedData = ["vertx", "nodemailer", "chilkat"].includes(id);
      const pipelinedChunks = ["sjm", "angus"].includes(id);
      const chunks = pipelinedChunks || ["mailkit", "spring-mail", "commons-email"].includes(id);
      const unavailable = id === "chilkat" ? "Unverified" : "No";
      assert.deepEqual(values, [
        pipeline ? "Yes" : "No", groupedData ? "Yes" : "No", chunks ? "Yes" : unavailable,
        pipelinedChunks ? "Yes" : unavailable, id === "mailkit" ? "Yes" : unavailable,
      ], id);
      const [,, binary, envelope] = byTag(byId(doc, "protocol-" + id), "td");
      assert.equal(byClass(envelope, "world-status--provided").length, Number(pipeline), id);
      assert.equal(byClass(binary, "world-status--provided").length, Number(id === "mailkit"), id);
    }
    const detail = id => textOf(rows.find(row => libraryId(row) === id));
    assert.match(detail("sjm"), /MAIL FROM.*RCPT TO.*before issuing DATA/);
    assert.match(detail("vertx"), /groups MAIL FROM, the RCPT TO commands and DATA/);
    assert.match(detail("chilkat"), /Disable SmtpPipelining to use AllOrNone/);
    if (route === java) {
      assert.match(detail("spring-mail"), /2\.0\.5.*sequential/);
      assert.match(detail("angus"), /off by default/);
    } else {
      assert.match(detail("mailkit"), /BDAT.*LAST/);
    }
  }
});

test("reader evidence and operator tools remain distinct from protocol scores", () => {
  const doc = parseDocument(pages.get(world));
  assert.equal(byClass(byId(doc, "protocol-chilkat"), "world-status--open").length, 1);
  const statuses = (id, area) => byClass(byId(doc, area + "-" + id), "world-status").map(textOf);
  assert.deepEqual(statuses("chilkat", "tls"), ["Provided", "Opt-in", "Provided"]);
  assert.deepEqual(statuses("sjm", "tls"), ["Provided", "Provided", "Handled elsewhere"]);
  assert.deepEqual(statuses("sjm", "relay"), ["Provided", "Provided", "Provided"]);
  assert.deepEqual(statuses("chilkat", "relay"), ["Provided", "Provided", "Provided"]);
  const adoption = byId(doc, "adoption-signals");
  assert.ok(byTag(adoption, "a").some(link => link.attribs.href === "https://github.com/HubSpot/NioSmtpClient"));
  assert.equal(byClass(adoption, "world-stars").length, 0);
  const stories = byClass(byId(doc, "examples").parent, "world-story");
  assert.deepEqual(stories.map(libraryId), libraryIds.slice(1));
  for (const story of stories) {
    const situations = byTag(byTag(story, "tbody")[0], "tr");
    assert.equal(situations.length, 2);
    assert.ok(situations.every(row => textOf(byTag(row, "th")[0]) && byTag(byClass(row, "world-sources")[0], "a").length));
  }
});

test("Pooling and Dispatch both lead to the producer comparison without counting the signal twice", () => {
  const doc = parseDocument(pages.get(world));
  const story = byId(doc, "example-nodemailer");
  for (const route of [world, java]) {
    const comparisonPage = parseDocument(pages.get(route));
    // A fragment-only link keeps the reader's ?peers selection on the world page.
    const target = (route === world ? "" : world) + "#" + story.attribs.id;
    for (const area of ["workload", "dispatch"]) {
      assert.ok(byTag(byId(comparisonPage, area), "a").some(link => link.attribs.href === target), route);
    }
  }
  for (const id of ["sjm", "nodemailer"]) {
    const row = byId(doc, "workload-" + id);
    assert.equal(byTag(row, "td").length, 3);
    assert.equal(byClass(row, "world-status--provided").length, 3);
    assert.ok(byTag(row, "a").some(link => link.attribs.href === "#" + story.attribs.id));
  }
  const comparison = byClass(story, "world-dispatch")[0];
  assert.ok(comparison);
  assert.equal(byClass(comparison, "world-stars").length, 0);
  for (const row of byTag(byTag(comparison, "tbody")[0], "tr")) {
    const cells = byTag(row, "td");
    assert.deepEqual(cells.map(cell => textOf(byClass(cell, "world-mobile-label")[0])), ["Nodemailer", "Simple Java Mail"]);
  }
  assert.match(textOf(comparison), /isIdle\(\)/);
  assert.match(textOf(comparison), /onAdmissionGrantedWhenPoolHasRoom/);
  const links = byTag(story, "a").map(link => link.attribs.href);
  assert.ok(links.includes("/sending-and-execution.html#section-pull-dispatch"));
  assert.ok(links.some(url => url.startsWith("https://nodemailer.com/smtp/pooled")));
});

test("comparison source links resolve to the published internal docs and anchors", () => {
  const checked = new Map([world, java].map(route => [route, parseDocument(pages.get(route))]));
  assert.ok(all(checked.get(world), el => el.name === "a" && el.attribs.href === researchPdf).length, "The comparison links to the GitHub research PDF");
  const history = byClass(checked.get(world), "world-method")[0];
  const historical = byTag(history, "a").map(link => link.attribs.href).filter(href => href.includes("world-class-smtp-"));
  assert.equal(historical.length, 2);
  assert.ok(historical.every(href => /\/blob\/[0-9a-f]{40}\/docs\//.test(href)), "Historical links pin the files to Git commits");
  assert.ok(historical.some(href => href.endsWith(".pdf")) && historical.some(href => href.endsWith(".md")));
  for (const route of [world, java]) {
    const links = byTag(byId(checked.get(route), "main-content"), "a");
    for (const raw of new Set(links.map(link => link.attribs.href))) {
      const url = new URL(raw, "https://www.simplejavamail.org" + route);
      if (url.hostname !== "www.simplejavamail.org") continue;
      assert.ok(pages.get(url.pathname), raw);
      if (!url.hash) continue;
      if (!checked.has(url.pathname)) checked.set(url.pathname, parseDocument(pages.get(url.pathname)));
      assert.ok(byId(checked.get(url.pathname), decodeURIComponent(url.hash.slice(1))), raw);
    }
  }
});

test("a development rebuild refreshes an imported LESS file alongside a page edit", async t => {
  const project = fileURLToPath(new URL("../", import.meta.url));
  const fixture = mkdtempSync(path.join(project, ".less-watch-"));
  const config = path.join(fixture, "eleventy.config.mjs");
  const entry = path.join(fixture, "radar.less");
  const palette = path.join(fixture, "palette.less");
  const page = path.join(fixture, "index.md");
  t.after(() => {
    for (const filename of [config, entry, palette, page]) unlinkSync(filename);
    rmdirSync(fixture);
  });
  const siteConfig = new URL("../eleventy.config.mjs", import.meta.url).href;
  writeFileSync(config, `export { configureLess as default } from ${JSON.stringify(siteConfig)};`);
  writeFileSync(entry, '@import "palette.less";\n.radar { color: @peer-color; }');
  writeFileSync(palette, "@peer-color: #111111;");
  writeFileSync(page, "# Initial page");

  const site = new Eleventy(path.relative(project, fixture), "dist", {
    runMode: "serve",
    quietMode: true,
    configPath: path.relative(project, config).split(path.sep).join("/"),
  });
  const css = async () => (await site.toJSON()).find(result => result.url === "/radar.css").content;
  assert.match(await css(), /color: #111111/);

  writeFileSync(palette, "@peer-color: #222222;");
  writeFileSync(page, "# Edited page");
  // Eleventy records the last change when a page and a LESS import share a watch batch.
  for (const filename of [palette, page]) {
    await site.config.events.emit("eleventy#templateModified", path.relative(project, filename));
  }
  await site.restart();
  await site.init();
  assert.match(await css(), /color: #222222/);
});
