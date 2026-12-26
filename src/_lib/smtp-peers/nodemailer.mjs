import { provided, external, open, dataOnly } from "./evidence.mjs";

const nodeSource = "https://github.com/nodemailer/nodemailer/blob/v10.6.4/src/";
const nodemailer = "https://nodemailer.com";
const pool = nodemailer + "/smtp/pooled";
const dispatchGuide = "/sending-and-execution.html#section-pull-dispatch";
const idleCheck = "https://github.com/nodemailer/nodemailer/blob/5b2e8b47054ec6c29950ba4f566620193a9f5299/src/smtp-pool/index.ts#L731-L736";
const dispatchExample = {
  title: "Billing and Orders both want the last place",
  text: "One SMTP connection is free. Billing checks `isIdle()` and starts fetching an invoice. Before the database answers, Orders checks the same Nodemailer pool and sees the same opening. Both can take a job. If the connection is busy when the second email arrives, the pool queues it. Suppose instead that Billing and Orders ask a shared SJM Mailer for a grant. With one sending place left, only one dispatcher starts fetching. The other job stays in the database.",
  links: [
    { label: "Nodemailer pool events", url: pool + "#event-idle" },
    { label: "How two dispatchers share a Mailer", url: "/sending-and-execution.html#section-sharing-a-mailer" },
  ],
};

export default {
  id: "nodemailer", name: "Nodemailer", shortName: "Nodemailer", ecosystem: "JavaScript / Node.js", version: "10.6.4",
  release: "https://github.com/nodemailer/nodemailer/tree/v10.6.4",
  headline: "Two dispatchers, one opening",
  transfer: { ...dataOnly, groupsData: true },
  pipeline: { status: "provided", text: "With PIPELINING advertised, Nodemailer batches the envelope commands and the DATA command. It waits for permission before streaming message content.", source: nodeSource + "smtp-connection/index.ts#L2069-L2075" },
  situations: [
    dispatchExample,
    { title: "The confirmation went to only some recipients",
      text: "Nodemailer returns the accepted and rejected addresses with the refusal errors. SJM can also identify which recipient failures are eligible for a later attempt. Your order system decides when to make that attempt.",
      links: [{ label: "Nodemailer send result", url: nodemailer + "/#response-object" }, { label: "SJM recipient evidence", url: "/analyzing-send-results.html#section-retry-decisions" }] },
  ],
  dispatch: {
    example: dispatchExample,
    title: "When should the next job leave the queue?",
    intro: "Both libraries earn three stars for Pooling. They reuse connections, cap their number and limit the sending rate. Dispatch asks who holds your place while you fetch and prepare the next email.",
    rows: [
      { task: "Fetch work as the pool frees up",
        peer: "Listen for `idle` and check `isIdle()` before taking another job.",
        sjm: "Use `onPoolCapacity` to wake your dispatcher. Check again with `hasPoolCapacity()`." },
      { task: "Start signing an invoice while all connections are busy",
        peer: "Your application decides how many invoices to prepare ahead of time.",
        sjm: "Use `onAsyncCapacity` to find out when the Mailer can take work, even if the pool is full." },
      { task: "Hold a place before claiming a job",
        peer: "Coordinate the dispatchers in your application. Checking the pool leaves its capacity available to both.",
        sjm: "With `onAdmissionGranted`, the callback gets a place for one send. Returning without using it gives the place back." },
      { task: "Check the pool again before taking the job",
        peer: "Call `isIdle()` again after your application gives a dispatcher its turn.",
        sjm: "`onAdmissionGrantedWhenPoolHasRoom` rechecks the pool after securing a place. If the pool filled up, the Mailer waits before calling you." },
      { task: "Share openings between queues",
        peer: "Your dispatcher chooses which queue to read on each opening.",
        sjm: "Register each queue separately. Waiting grant handlers take turns getting offers. Your application still chooses the job within each queue." },
      { task: "Limit parallel preparation or pause one queue",
        peer: "Set limits and pause workers in your queue consumer.",
        sjm: "Set `withParallelism` per listener. You can `pause()`, `resume()` or `wakeUp()` one registration independently." },
    ],
    advice: "For one dispatcher fetching ready-made emails, a signal may be all you need. If signing each invoice takes ten seconds, a grant lets you check that you have a place to send it before spending those ten seconds.",
    boundary: "A grant holds one place on the Mailer’s built-in executor, which needs a finite queue for these callbacks. Other senders can still take an SMTP connection while you prepare the email. In either library, your application claims the job and decides when to acknowledge it.",
    links: [
      { label: "Nodemailer’s pull example", url: pool + "#event-idle" },
      { label: "What isIdle() checks", url: idleCheck },
      { label: "SJM signals and grants", url: dispatchGuide },
      { label: "RelayDesk’s customer queues", url: "/case-studies/relaydesk.html#when-a-customer-s-pool-has-room" },
      { label: "Polar Meridian’s bulk mail", url: "/case-studies/polar-meridian.html#leave-most-of-the-queue-in-the-database" },
    ],
  },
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
    connectionLimit: provided("Nodemailer maxConnections", "Set `maxConnections` on a pooled transporter to cap simultaneous connections.", pool + "#transport-options", [
      { label: "Two dispatchers, one opening", url: "/smtp-libraries-across-languages.html#example-nodemailer" },
    ]),
    beforeClaim: external("Nodemailer isIdle()", "A positive check leaves the opening available to others. Reserve a worker in the application before reading an expensive job.", idleCheck),
    shareTurns: external("Nodemailer idle handler", "The pool schedules submitted messages. Your producer chooses between external queues before fetching.", pool + "#event-idle"),
    httpProxy: provided("HTTP CONNECT", "Set the proxy URL with credentials. The transporter establishes the tunnel.", nodeSource + "smtp-connection/http-proxy-client.ts#L214-L230"),
    socksAuth: provided("SOCKS proxy adapter", "Register the optional `socks` package and supply credentials in the transporter’s SOCKS5 URL.", nodemailer + "/smtp/proxies", [
      { label: "Credential handling", url: nodeSource + "mailer/index.ts#L682-L727" },
    ]),
    customRoute: provided("Custom proxy handler", "Return the socket from a registered handler. Nodemailer can perform the TLS upgrade.", nodemailer + "/smtp/proxies", [
      { label: "Connection handling", url: nodeSource + "smtp-connection/index.ts#L814-L857" },
    ]),
    capacity: provided("Nodemailer SMTP pool", "Listen for `idle` and check `isIdle()` before pulling another job. The check leaves the opening available to other senders.", pool + "#event-idle", [
      { label: "isIdle() implementation", url: idleCheck },
      { label: "Two dispatchers, one opening", url: "/smtp-libraries-across-languages.html#example-nodemailer" },
    ]),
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
