import mailkit from "../_lib/smtp-peers/mailkit.mjs";
import nodemailer from "../_lib/smtp-peers/nodemailer.mjs";
import symfony from "../_lib/smtp-peers/symfony.mjs";
import phpmailer from "../_lib/smtp-peers/phpmailer.mjs";
import python from "../_lib/smtp-peers/python.mjs";
import ruby from "../_lib/smtp-peers/ruby.mjs";
import lettre from "../_lib/smtp-peers/lettre.mjs";
import goMail from "../_lib/smtp-peers/go-mail.mjs";
import angus from "../_lib/smtp-peers/angus.mjs";
import springMail from "../_lib/smtp-peers/spring-mail.mjs";
import commonsEmail from "../_lib/smtp-peers/commons-email.mjs";
import { provided, external } from "../_lib/smtp-peers/evidence.mjs";

const uncertain = "/analyzing-send-results.html#section-unknown-acceptance";
const binaryMimeCheck = "https://github.com/bbottema/simple-java-mail/blob/a77c1c3d94563c43c4bed85ab78433feb2949322/modules/simple-java-mail/src/test/java/org/simplejavamail/mailer/internal/SmtpContentNegotiationCharacterizationTest.java#L278";

const axes = [
  {
    id: "protocol", short: "SMTP", title: "SMTP protocol coverage",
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
        sjm: provided("SJM + managed Angus", "The live send handle exposes uploaded MIME bytes when the managed provider observes the transfer.", "/analyzing-send-results.html#section-live-progress"),
      },
    ],
  },
  {
    id: "integration", short: "Integrations", title: "Ready-made integrations",
    note: "Three stars cover a test sender, framework wiring and durable queue hand-off. In the [signed-invoice comparison](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/docs/plans/988-integration-toolbox.md#signed-invoice-comparison), the stock Spring mail handler sent the signed bytes to the buyer listed in the headers. SJM’s worker used a separate envelope to include the archive mailbox and returned the submission receipt to the flow.",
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
        sjm: provided("SJM Integration Toolbox", "Save the job in your queue. After restart, the worker sends the claimed job and returns the SMTP receipt. Your application controls storage and redelivery.", "/integration-toolbox.html#section-hand-off-mail", [
          { label: "Spring reply and error paths", url: "/integration-toolbox.html#section-spring-messaging" },
          { label: "Runnable outbox", url: "/patterns/transaction-outbox.html#follow-one-job" },
        ]),
      },
    ],
  },
];

const sjm = {
  id: "sjm", name: "Simple Java Mail", ecosystem: "Java", version: "10.0.0",
  release: "/migration-notes-10.0.0.html",
  pipeline: {
    text: "SJM 10 includes opt-in PIPELINING through Angus. Enable `mail.smtp.pipelining` for SMTP or STARTTLS and the Mailer can group envelope commands before reading their replies when the relay advertises the extension.",
    source: "https://github.com/eclipse-ee4j/angus-mail/pull/220",
    label: "Angus implementation",
  },
  evidence: Object.fromEntries(axes.flatMap(axis => axis.checks.map(check => [check.key, check.sjm]))),
};

const ringSpacing = 34;
function radarPoint(axisIndex, radius) {
  const angle = axisIndex * 2 * Math.PI / axes.length;
  return {
    x: Number((radius * Math.sin(angle)).toFixed(2)),
    y: Number((-radius * Math.cos(angle)).toFixed(2)),
  };
}

function polygon(scores) {
  return scores.map((score, index) => {
    const { x, y } = radarPoint(index, score * ringSpacing);
    return x + "," + y;
  }).join(" ");
}

const rings = [1, 2, 3].map(value => ({
  value, points: polygon(axes.map(() => value)), tickY: -value * ringSpacing + 11,
}));

function buildComparison(reference, peers, selected) {
  const stacks = [reference, ...peers];
  const showEcosystems = new Set(stacks.map(library => library.ecosystem)).size > 1;
  const libraries = stacks.map(library => {
    const ecosystemLabel = showEcosystems ? library.ecosystem : "";
    const areas = axes.map(({ id, short, title, checks }) => {
      const cells = checks.map(check => ({ task: check.title, evidence: library.evidence[check.key] }));
      const count = cells.filter(cell => cell.evidence.status === "provided").length;
      return {
        id, short, title, cells, count,
        stars: cells.map((_, index) => index < count),
        open: cells.filter(cell => cell.evidence.status === "open").length,
      };
    });
    return {
      ...library, ecosystemLabel, areas,
      label: ecosystemLabel ? library.name + " (" + ecosystemLabel + ")" : library.name,
      points: polygon(areas.map(area => area.count)),
      isReference: library === reference,
      selected: selected.includes(library),
    };
  });
  const pipelineLibraries = libraries.every(library => library.pipeline) ? libraries : [];
  const spokes = axes.map(({ id, short, title, note, checks }, index) => {
    const end = radarPoint(index, 3 * ringSpacing);
    const label = radarPoint(index, 3 * ringSpacing + 17);
    const anchor = label.x === 0 ? "middle" : label.x < 0 ? "end" : "start";
    return {
      id, short, title, note, checks, end, label, anchor,
      pipelineLibraries: id === "protocol" ? pipelineLibraries : [],
      hitX: { middle: -42, end: -80, start: -4 }[anchor],
      rows: libraries.map(library => ({ library, cells: library.areas[index].cells })),
    };
  });
  return { reference: libraries[0], libraries, peers: libraries.slice(1), spokes, rings };
}

export default {
  world: {
    ...buildComparison(sjm, [mailkit, nodemailer, symfony, phpmailer, python, ruby, lettre, goMail], [mailkit, nodemailer]),
    reviewed: "8 December 2026",
  },
  java: buildComparison(angus, [springMail, commonsEmail, sjm], [springMail, commonsEmail, sjm]),
};
