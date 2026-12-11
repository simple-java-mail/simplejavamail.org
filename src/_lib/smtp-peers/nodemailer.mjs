import { provided, external, open } from "./evidence.mjs";

const nodeSource = "https://github.com/nodemailer/nodemailer/blob/v10.6.4/src/";
const nodemailer = "https://nodemailer.com";
const pool = nodemailer + "/smtp/pooled";

export default {
  id: "nodemailer", name: "Nodemailer", shortName: "Nodemailer", ecosystem: "JavaScript / Node.js", version: "10.6.4",
  release: "https://github.com/nodemailer/nodemailer/tree/v10.6.4",
  headline: "A backlog of order confirmations",
  pipeline: { status: "provided", text: "With PIPELINING advertised, Nodemailer batches the envelope commands and the DATA command. It waits for permission before streaming message content.", source: nodeSource + "smtp-connection/index.ts#L2069-L2075" },
  situations: [
    { title: "The pool has room for another order",
      text: "Nodemailer emits `idle` when a producer can fetch more work. With SJM, the dispatcher offers an order to a bounded Mailer queue and handles rejection if another worker took the last slot.",
      links: [{ label: "Nodemailer pool events", url: pool + "#event-idle" }, { label: "SJM queue admission", url: "/sending-and-execution.html#section-async-queue" }] },
    { title: "The confirmation went to only some recipients",
      text: "Nodemailer returns the accepted and rejected addresses with the refusal errors. SJM can also identify which recipient failures are eligible for a later attempt. Your order system decides when to make that attempt.",
      links: [{ label: "Nodemailer send result", url: nodemailer + "/#response-object" }, { label: "SJM recipient evidence", url: "/analyzing-send-results.html#section-retry-decisions" }] },
  ],
  evidence: {
    requireTls: provided("Nodemailer SMTP", "Set requireTLS for a mandatory upgrade or secure for implicit TLS.", nodemailer + "/smtp#tls-options"),
    verifyIdentity: provided("Node.js TLS", "Nodemailer connects through Node TLS. Its normal certificate validation checks the chain and the expected DNS name. When dialing an IP, supply the relay’s certificate name in tls.servername.", nodemailer + "/smtp#tls-options", [{ label: "Node TLS identity verification", url: "https://nodejs.org/api/tls.html#tlscheckserveridentityhostname-cert" }]),
    pinSet: external("Application Node TLS callback", "Use tls.checkServerIdentity as part of an application callback that also checks approved public keys. The application maintains the pin list.", "https://nodejs.org/api/tls.html#tlscheckserveridentityhostname-cert"),
    capabilities: provided("Nodemailer SMTP result", "The SMTP connection returns the server’s EHLO lines in the envelope result when available. They describe the connection used for that send.", nodeSource + "smtp-connection/index.ts#L2834-L2850"),
    tryEnvelope: external("Application SMTP client", "The documented SMTPConnection send operation accepts an envelope and content together. verify checks the connection and credentials.", nodemailer + "/smtp/smtp-connection"),
    customCommand: external("Application SMTP client", "Custom authentication has a command helper during AUTH. The ordinary SMTPConnection API exposes sending and reset. An arbitrary command exchange after login needs another implementation.", nodemailer + "/smtp/smtp-connection"),
    smtpUtf8: provided("Nodemailer SMTP", "An international local part adds SMTPUTF8 to MAIL FROM when the relay advertises it.", nodeSource + "smtp-connection/index.ts"),
    dsn: provided("Nodemailer SMTP", "The message’s `dsn` options supply ENVID, RET, NOTIFY and ORCPT.", nodemailer + "/message/dsn"),
    binaryMime: external("Nodemailer SMTP connection", "The checked transport sends message content with DATA. Binary attachments can travel as encoded MIME parts.", nodeSource + "smtp-connection/index.ts"),
    multipart: provided("Nodemailer composer", "Set `text` and `html`, then give an inline attachment a content ID for the HTML to reference.", nodemailer + "/message/embedded-images"),
    dkim: provided("Nodemailer DKIM", "Supply signing keys for the transporter or for an individual message.", nodemailer + "/dkim"),
    smime: external("Nodemailer raw messages", "Supply the S/MIME envelope from a crypto library or plugin and submit the prepared message with `raw`.", nodemailer + "/message/custom-source"),
    reuse: provided("Nodemailer SMTP pool", "Set `pool: true` and reuse the transporter. `maxConnections` bounds the pool.", pool),
    rate: provided("Nodemailer SMTP pool", "`rateLimit` and `rateDelta` cap messages across the pool’s connections.", pool + "#transport-options"),
    capacity: provided("Nodemailer SMTP pool", "Listen for `idle` and check `isIdle()` before pulling another job.", pool + "#event-idle"),
    refused: provided("Nodemailer SMTP", "A successful partial send returns `accepted`, `rejected` and the per-address `rejectedErrors`.", nodemailer + "/#response-object"),
    uncertain: open("Nodemailer SMTP errors", "Errors carry connection or command context. A distinct acceptance-unknown disposition is unverified.", nodemailer + "/errors"),
    failover: external("Nodemailer SMTP pool", "The pool reconnects to its configured host. The application chooses another transporter for a different relay.", pool),
    probe: provided("Nodemailer SMTP", "`transporter.verify()` opens a connection and tests authentication.", nodemailer + "/smtp#verifying-the-configuration"),
    trace: provided("Nodemailer SMTP", "Transport logging and the `debug` option expose the SMTP conversation.", nodemailer + "/smtp#debug-options"),
    progress: open("Nodemailer SMTP", "The SMTP result includes `messageSize` and `messageTime` after sending. A public live SMTP upload counter is unverified.", nodemailer + "/#response-object"),
    testSender: provided("Nodemailer transports", "Use the stream transport to capture the generated MIME message in a test.", nodemailer + "/transports/stream"),
    framework: external("Nodemailer", "Create a transporter with the application’s configuration and share it with the services that send mail.", nodemailer + "/smtp"),
    durable: external("External queue", "The pool can pull jobs from an external queue when ready. That queue owns persistence.", pool + "#event-idle"),
  },
};
