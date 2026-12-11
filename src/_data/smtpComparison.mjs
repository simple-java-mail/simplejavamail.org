import mailkit from "../_lib/smtp-peers/mailkit.mjs";
import nodemailer from "../_lib/smtp-peers/nodemailer.mjs";
import symfony from "../_lib/smtp-peers/symfony.mjs";
import phpmailer from "../_lib/smtp-peers/phpmailer.mjs";
import python from "../_lib/smtp-peers/python.mjs";
import ruby from "../_lib/smtp-peers/ruby.mjs";
import lettre from "../_lib/smtp-peers/lettre.mjs";
import goMail from "../_lib/smtp-peers/go-mail.mjs";
import vertx from "../_lib/smtp-peers/vertx.mjs";
import chilkat from "../_lib/smtp-peers/chilkat.mjs";
import angus, { angus205 } from "../_lib/smtp-peers/angus.mjs";
import springMail from "../_lib/smtp-peers/spring-mail.mjs";
import commonsEmail from "../_lib/smtp-peers/commons-email.mjs";
import sjm9 from "../_lib/smtp-peers/sjm-9.mjs";
import { provided, external, pipelineEvidence } from "../_lib/smtp-peers/evidence.mjs";

const uncertain = "/analyzing-send-results.html#section-unknown-acceptance";
const binaryMimeCheck = "https://github.com/bbottema/simple-java-mail/blob/a77c1c3d94563c43c4bed85ab78433feb2949322/modules/simple-java-mail/src/test/java/org/simplejavamail/mailer/internal/SmtpContentNegotiationCharacterizationTest.java#L278";
const selectionNote = "I chose the checks and data points to make the comparison as fair as possible. I applied the same criteria to every stack and included tasks that other libraries handle better than Simple Java Mail.";

const axes = [
  {
    id: "protocol", short: "SMTP", title: "SMTP protocol coverage",
    note: "Four independently useful extensions earn credit here. PIPELINING groups envelope commands when the relay advertises support. BINARYMIME and BDAT carry an unencoded binary body. A client can do either without the other.",
    checks: [
      {
        key: "smtpUtf8",
        title: "Send to an internationalized mailbox",
        sjm: provided("SJM + managed Angus", "By default, an address such as `josé@example.org` requires SMTPUTF8 on the sending connection.", "/sending-and-execution.html#section-international-mail"),
      },
      {
        key: "dsn",
        title: "Request delivery status notifications on the envelope",
        sjm: provided("SJM delivery options", "Set an envelope ID, return-content preference and notification conditions on an email.", "/email-composition.html#section-delivery-status-notification"),
      },
      {
        key: "binaryMime",
        title: "Send an unencoded binary MIME body using BINARYMIME and BDAT",
        sjm: external("SJM transport test", "The managed transport rejects a binary transfer encoding before MAIL FROM, even when the relay advertises BINARYMIME. Encode the attachment for transport.", binaryMimeCheck),
      },
      { key: "pipelining", title: "Group SMTP envelope commands when the relay advertises PIPELINING" },
    ],
  },
  {
    id: "messages", short: "Messages", title: "Message construction and protection",
    checks: [
      {
        key: "multipart",
        title: "Combine text, HTML, an inline image and an attachment",
        sjm: provided("SJM email builder", "Give the builder the bodies and resources. SJM selects the multipart structure.", "/rfc-compliant.html#section-how"),
      },
      {
        key: "dkim",
        title: "DKIM-sign outgoing mail",
        sjm: provided("SJM DKIM module", "Use a signing domain, selector and private key on the message or as a Mailer default.", "/security.html#section-sending-dkim"),
      },
      {
        key: "smime",
        title: "Encrypt message content for an S/MIME recipient",
        sjm: provided("SJM S/MIME module", "Encrypt with the recipient’s certificate, including attachments in the protected content.", "/security.html#section-smime-encrypt-statement"),
      },
    ],
  },
  {
    id: "workload", short: "Pooling", title: "Pooling and pacing",
    checks: [
      {
        key: "reuse",
        title: "Reuse authenticated SMTP connections between sends",
        sjm: provided("SJM batch module", "A reusable Mailer leases connections from a bounded pool.", "/smtp-connection-pooling.html#option-mailer"),
      },
      {
        key: "rate",
        title: "Set an explicit sending rate",
        sjm: provided("SJM sending limits", "Set a message or recipient allowance per period. Mailers in one factory can share a rate group.", "/sending-and-execution.html#section-sending-limits"),
      },
      {
        key: "capacity",
        title: "Notify an external queue when the pool has a free slot",
        sjm: external("SJM async queue", "The dispatcher can inspect a queue snapshot and handle rejections. It decides when to claim another job.", "/debugging.html#section-async-queue"),
      },
    ],
  },
  {
    id: "recovery", short: "Recovery", title: "Submission outcomes and recovery",
    checks: [
      {
        key: "refused",
        title: "Identify refused recipients after a partial submission",
        sjm: provided("SJM submission receipt", "Opt into partial sending. The receipt records each recipient’s outcome and identifies eligible retry candidates.", "/analyzing-send-results.html#section-partial-send"),
      },
      {
        key: "uncertain",
        title: "Expose uncertain acceptance after a lost final reply",
        sjm: provided("SJM submission receipt", "A lost reply after message termination can yield `UNKNOWN` and `DUPLICATE_RISK`. The application can hold the job for review.", uncertain),
      },
      {
        key: "failover",
        title: "Configure a second SMTP relay for failover",
        sjm: provided("SJM Mailer", "An eligible connection failure can select an approved backup. The same send keeps its deadline and produces one outcome.", "/smtp-connection-failover.html#section-policy"),
      },
    ],
  },
  {
    id: "diagnostics", short: "Diagnostics", title: "Diagnostics",
    checks: [
      {
        key: "probe",
        title: "Check SMTP credentials without submitting a message",
        sjm: provided("SJM connection probe", "`probeConnection(true)` reports greeting, TLS and authentication on a dedicated connection.", "/debugging.html#section-smtp-capabilities"),
      },
      {
        key: "trace",
        title: "Inspect an SMTP protocol trace",
        sjm: provided("Jakarta Mail / Angus", "Enable the session debug output when investigating a protocol exchange.", "/debugging.html#section-debug-logging"),
      },
      {
        key: "progress",
        title: "Observe upload byte counts while a send is running",
        sjm: provided("SJM progress observer + managed Angus", "The progress observer exposes uploaded MIME bytes when the managed provider observes the transfer.", "/analyzing-send-results.html#section-live-progress"),
      },
    ],
  },
  {
    id: "integration", short: "Integrations", title: "Ready-made integrations",
    note: "The Integration Toolbox gives SJM its third Integrations check. A worker can send a job saved in the application’s queue and return the submission receipt or failure. In the [signed-invoice comparison](https://github.com/bbottema/simple-java-mail/blob/62bfb15034e2b4fa358dbae2ebb3c8a2d656d215/docs/plans/988-integration-toolbox.md#signed-invoice-comparison), the stock Spring mail handler sent the signed bytes to the buyer listed in the headers. SJM’s worker used a separate envelope to include the archive mailbox and returned the receipt to the flow.",
    checks: [
      {
        key: "testSender",
        title: "Substitute the sender or transport in a test",
        sjm: provided("SJM custom Mailer", "Supply a `CustomMailer` to handle the send at the application boundary.", "/configuration.html#section-custom-mailer"),
      },
      {
        key: "framework",
        title: "Use a mail service wired by a first-party framework integration",
        sjm: provided("SJM Spring Boot starter", "Bind application properties and inject the configured Mailer into a Spring bean.", "/spring.html#section-spring-beans"),
      },
      {
        key: "durable",
        title: "Hand a send to a durable queue through a first-party integration",
        sjm: provided("SJM Integration Toolbox", "The worker sends a job your application has claimed from durable storage. It returns the SMTP receipt on success and preserves any available receipt on failure. The Spring endpoint passes that result to the flow. Your application controls storage, acknowledgements and redelivery.", "/integration-toolbox.html#section-send-claimed-job", [
          { label: "Spring reply and error paths", url: "/integration-toolbox.html#section-spring-messaging" },
          { label: "Runnable outbox", url: "/patterns/transaction-outbox.html#follow-one-job" },
        ]),
      },
    ],
  },
  {
    id: "relay", short: "Relay tools", title: "Working directly with a relay",
    note: "These checks count callable operator tools. A raw command method earns the command point. The recipient check requires a helper or named envelope operations that let a caller try recipients and reset before DATA. A successful RCPT records only this relay’s response at that moment.",
    checks: [
      { key: "capabilities", title: "Read which extensions the connected relay advertises",
        sjm: provided("SJM connection probe", "Inspect the EHLO capabilities on a fresh connection, including the snapshot after STARTTLS when available.", "/debugging.html#section-smtp-capabilities") },
      { key: "tryEnvelope", title: "Try envelope recipients and stop before sending content",
        sjm: external("SJM probe and Angus provider", "The probe inspects the connection. For an envelope-only check the application must manage MAIL, RCPT and RSET through the provider.", "/debugging.html#section-smtp-capabilities") },
      { key: "customCommand", title: "Issue a custom SMTP command and read its reply",
        sjm: provided("Mailer Session + Angus SMTPTransport", "Open a separate Angus transport from the Mailer’s Session. Its simpleCommand and getLastServerResponse expose the exchange. This is a provider API outside the managed send.", "https://github.com/bbottema/simple-java-mail/blob/99f8ac77e3a3062145448d19f526851bca13eaa4/modules/core-module/src/main/java/org/simplejavamail/api/mailer/Mailer.java#L55-L62", [
          { label: "Angus SMTP command API", url: angus.evidence.customCommand.source },
        ]) },
    ],
  },
  {
    id: "tls", short: "TLS", title: "TLS to the submission relay",
    note: "The first check asks whether an application can require encryption. The second examines certificate checks on a TLS connection with ordinary settings. A client that needs an opt-in for those checks earns no default credit. The third requires a built-in list of current and next public keys alongside normal verification. A CA trust store, a whole-certificate fingerprint and an application-written verifier serve different purposes.",
    checks: [
      { key: "requireTls", title: "Require encryption before submitting mail",
        sjm: provided("SJM transport strategies", "SMTP_TLS requires a STARTTLS upgrade and SMTPS starts inside TLS. The default SMTP strategy can continue in plaintext if STARTTLS is absent.", "/security.html#section-transport-strategy-tls") },
      { key: "verifyIdentity", title: "Verify the certificate chain and relay hostname by default on TLS",
        sjm: provided("Managed SJM TLS", "With ordinary settings a TLS connection checks both the JVM trust chain and the relay hostname.", "/security.html#section-transport-strategy-smtp") },
      { key: "pinSet", title: "Configure overlapping public-key pins for relay key rotation",
        sjm: external("Application TLS configuration", "Supply the extra public-key checks through a custom TLS setup. SJM exposes a socket factory and has no built-in rotating SPKI pin list.", "/security.html#section-custom-ssl-factory") },
    ],
  },
];

const sjm = {
  id: "sjm", name: "Simple Java Mail", ecosystem: "Java", version: "10.0.0",
  release: "/migration-notes-10.0.0.html",
  pipeline: {
    status: "external",
    text: "The proposed Angus path for the SJM 10.0.0 release profile is opt-in and awaits upstream merge and adoption. When enabled on an eligible connection and advertised by EHLO, it groups `MAIL FROM` and `RCPT TO`, then reads those replies before issuing `DATA`.",
    source: "https://github.com/eclipse-ee4j/angus-mail/pull/220",
    label: "Angus proposal",
    references: [{ label: "SJM integration issue", url: "https://github.com/bbottema/simple-java-mail/issues/699" }],
  },
  evidence: Object.fromEntries(axes.flatMap(axis => axis.checks.map(check => [check.key, check.sjm]))),
};

// The Journal projects the 10.0.0 release with the upstream change included.
// Keep the assessed profiles separate until the corresponding versions provide it.
const pipelineAtRelease = { ...sjm.pipeline, status: "provided" };
const angusForSjm10 = {
  ...angus,
  pipeline: pipelineAtRelease,
};
const sjmForRelease = {
  ...sjm,
  pipeline: pipelineAtRelease,
};

const ringSpacing = 34;
function radarPoint(axisIndex, radius) {
  const angle = axisIndex * 2 * Math.PI / axes.length;
  return {
    x: Number((radius * Math.sin(angle)).toFixed(2)),
    y: Number((-radius * Math.cos(angle)).toFixed(2)),
  };
}

function polygon(fractions) {
  return fractions.map((fraction, index) => {
    const { x, y } = radarPoint(index, fraction * 3 * ringSpacing);
    return x + "," + y;
  }).join(" ");
}

const rings = [1, 2, 3].map(value => ({
  label: "★".repeat(value), points: polygon(axes.map(() => value / 3)), tickY: -value * ringSpacing + 10,
}));

function scoreLibrary(library) {
  const areas = axes.map(({ id, short, title, checks }, index) => {
    const cells = checks.map(check => ({
      key: check.key, task: check.title, evidence: check.key === "pipelining" ? pipelineEvidence(library.pipeline) : library.evidence[check.key],
    }));
    const count = cells.filter(cell => cell.evidence.status === "provided").length;
    const total = cells.length;
    const fraction = count / total;
    const stars = [0, 1, 2].map(position => {
      const quarters = Math.round(4 * Math.max(0, Math.min(1, 3 * fraction - position)));
      return { fill: ["empty", "quarter", "half", "three-quarters", "full"][quarters], symbol: quarters === 4 ? "★" : "☆" };
    });
    return {
      id, short, title, cells, count, total, fraction, stars,
      point: radarPoint(index, 3 * ringSpacing * fraction),
      open: cells.filter(cell => cell.evidence.status === "open").length,
    };
  });
  return { ...library, areas, points: polygon(areas.map(area => area.fraction)) };
}

const spokes = axes.map((axis, index) => {
  const end = radarPoint(index, 3 * ringSpacing);
  const label = radarPoint(index, 3 * ringSpacing + 17);
  const anchor = label.x === 0 ? "middle" : label.x < 0 ? "end" : "start";
  return { ...axis, end, label, anchor, hitX: { middle: -42, end: -80, start: -4 }[anchor] };
});

function buildComparison(reference, peers, selected) {
  const stacks = [reference, ...peers];
  const showEcosystems = new Set(stacks.map(library => library.ecosystem)).size > 1;
  const libraries = stacks.map(library => {
    const ecosystemLabel = showEcosystems ? library.ecosystem : "";
    return {
      ...scoreLibrary(library), ecosystemLabel,
      label: ecosystemLabel ? library.name + " (" + ecosystemLabel + ")" : library.name,
      isReference: library === reference,
      selected: selected.includes(library),
    };
  });
  const scoredSpokes = spokes.map((spoke, index) => ({
    ...spoke,
    pipelineLibraries: spoke.id === "protocol" ? libraries.filter(library => library.pipeline) : [],
    rows: libraries.map(library => ({ library, cells: library.areas[index].cells })),
  }));
  return { reference: libraries[0], libraries, peers: libraries.slice(1), spokes: scoredSpokes, rings, selectionNote };
}

function growthRating({ count, total, fraction }) {
  const score = 3 * fraction;
  const stars = Array.from({ length: Math.ceil(score) }, (_, index) => ({
    width: Number((20 * Math.min(1, score - index)).toFixed(3)),
  }));
  return {
    checks: count + "/" + total,
    stars,
    label: Number(score.toFixed(2)) + (score === 1 ? " star" : " stars"),
  };
}

function growthPanel(title, beforeName, beforeLibrary, afterName, afterLibrary, afterVersion = afterLibrary.version) {
  const before = scoreLibrary(beforeLibrary);
  const after = scoreLibrary(afterLibrary);
  const changes = after.areas.flatMap((area, index) => {
    const previous = before.areas[index];
    if (area.count === previous.count) return [];
    return [{ short: area.short, before: growthRating(previous), after: growthRating(area) }];
  });
  return {
    id: after.id,
    title,
    before: { name: beforeName, version: before.version, points: before.points },
    after: { name: afterName, version: afterVersion, points: after.points },
    changes,
  };
}

const world = {
  ...buildComparison(sjm, [mailkit, nodemailer, symfony, phpmailer, python, ruby, lettre, goMail, vertx, chilkat], [mailkit, nodemailer]),
  reviewed: "8 December 2026",
  adoption: {
    date: "11 December 2026",
    projects: [
      { name: "Simple Java Mail", github: "https://github.com/bbottema/simple-java-mail", stars: "1,288", forks: "273",
        maven: "https://mvnrepository.com/artifact/org.simplejavamail/simple-java-mail", dependents: "81", rank: "#4,755" },
      { name: "Vert.x Mail Client", github: "https://github.com/vert-x3/vertx-mail-client", stars: "40", forks: "40",
        maven: "https://mvnrepository.com/artifact/io.vertx/vertx-mail-client", dependents: "63", rank: "#4,532" },
      { name: "HubSpot NioSmtpClient", github: "https://github.com/HubSpot/NioSmtpClient", stars: "34", forks: "24",
        maven: "https://mvnrepository.com/artifact/com.hubspot/NioSmtpClient", dependents: "1", rank: "#208,382" },
    ],
  },
};
const java = buildComparison(angus, [springMail, commonsEmail, sjm, vertx, chilkat], [springMail, commonsEmail, sjm]);

const competitors = [...world.peers, ...java.libraries.filter(library => library.id !== sjm.id)];
const highestScores = world.reference.areas.map(({ short, total }, index) => ({
  short, total, count: Math.max(...competitors.map(library => library.areas[index].count)),
}));
const competitorOutline = {
  points: polygon(highestScores.map(({ count, total }) => count / total)),
  summary: highestScores.map(({ short, count, total }) => `${short} ${count} of ${total}`).join(", "),
};

export default {
  world,
  java,
  growth: {
    rings,
    spokes,
    starPath: "M10 0 12.35 6.76 19.51 6.91 13.8 11.24 15.88 18.09 10 14 4.12 18.09 6.2 11.24 0.49 6.91 7.65 6.76Z",
    panels: [
      { ...growthPanel("Simple Java Mail", "SJM <10", sjm9, "SJM ≥10", sjmForRelease), competitorOutline },
      growthPanel("Eclipse Angus", "Angus before", angus205, "Angus after", angusForSjm10, "with SJM 10"),
    ],
  },
};
