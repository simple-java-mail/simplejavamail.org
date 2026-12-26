import { provided, external, dataOnly } from "./evidence.mjs";

const docs = "https://docs.rs/lettre/0.11.25/lettre/";
const source = "https://github.com/lettre/lettre/blob/v0.11.25/src/";
const smtp = docs + "transport/smtp/";
const connection = source + "transport/smtp/client/connection.rs";
const pool = smtp + "struct.PoolConfig.html#method.max_size";
const partial = smtp + "struct.SmtpTransportBuilder.html#method.allow_partial_recipients";

const asyncConnection = source + "transport/smtp/client/async_connection.rs";

export default {
  id: "lettre", name: "Lettre", shortName: "Lettre", ecosystem: "Rust", version: "0.11.25",
  release: "https://github.com/lettre/lettre/releases/tag/v0.11.25",
  headline: "A dispatch worker sending warehouse notices",
  situations: [
    {
      title: "Four connections are all the relay allows",
      text: "Lettre’s pool keeps authenticated connections ready for the next job. Its `max_size(4)` retains up to four idle connections. If six jobs start together, the pool can open six connections. Cap concurrent sends in the worker. SJM lets you set the maximum connection count on the relay pool itself.",
      links: [{ label: "Lettre pool size", url: pool }, { label: "SJM pool limits", url: "/smtp-connection-pooling.html#option-mailer" }],
    },
    {
      title: "The relay refuses the buyer’s address during submission",
      text: "With partial sending enabled, Lettre proceeds when at least one recipient is accepted. Its optional tracing feature records each refused address and the SMTP error. SJM’s partial-send receipt gives the worker recipient results and retry advice it can save with the job.",
      links: [{ label: "Lettre recipient handling", url: partial }, { label: "SJM partial submissions", url: "/analyzing-send-results.html#section-partial-send" }],
    },
  ],
  transfer: dataOnly,
  pipeline: {
    status: "external",
    text: "The SMTP send path waits for MAIL, then for each RCPT reply, before issuing DATA. The asynchronous transport awaits those exchanges in the same order.",
    source: source + "transport/smtp/client/async_connection.rs#L189-L227",
  },
  evidence: {
    requireTls: provided("Lettre SmtpTransport", "relay uses implicit TLS and starttls_relay requires an upgrade before sending.", source + "transport/smtp/transport.rs#L85-L124"),
    verifyIdentity: provided("Lettre TLS parameters", "The TLS builder uses its default trust store and starts with both invalid-certificate and invalid-hostname exceptions disabled.", source + "transport/smtp/client/tls.rs#L215-L236"),
    pinSet: external("Lettre TLS trust settings", "The builder can add trusted roots. Adding SPKI checks with overlapping keys requires separate TLS policy code.", source + "transport/smtp/client/tls.rs#L238-L262"),
    capabilities: provided("Lettre SmtpConnection", "server_info() exposes the server information and recognized extensions for this connection.", connection + "#L44-L57"),
    tryEnvelope: provided("Lettre SMTP commands", "Use SmtpConnection::command with Mail, Rcpt and Rset. Read each response and finish without sending DATA.", source + "transport/smtp/commands.rs#L47-L103", [{ label: "Lettre Rset", url: source + "transport/smtp/commands.rs#L201-L213" }]),
    customCommand: provided("Lettre SmtpConnection", "command accepts a Display value, writes its bytes and reads the SMTP response. A custom command supplies its own CRLF.", connection + "#L336-L347"),
    smtpUtf8: provided("Lettre SMTP", "Non-ASCII envelope addresses trigger the SMTPUTF8 capability check. If advertised, Lettre adds SMTPUTF8 to MAIL FROM.", connection + "#L96-L110"),
    dsn: external("Lettre SMTP", "The standard send path leaves RCPT options empty and builds MAIL options from the envelope encoding. DSN parameters require custom command handling.", connection + "#L91-L132"),
    binaryMime: external("Lettre SMTP", "The standard transport issues DATA, dot-stuffs the content and reads the final reply. An unencoded BINARYMIME transfer would require a different send path.", connection + "#L151-L163"),
    multipart: provided("Lettre message builder", "Nest `mixed`, `alternative` and `related` parts to combine both bodies, inline resources and an attachment.", docs + "message/struct.MultiPart.html"),
    dkim: provided("Lettre DKIM feature", "Enable the `dkim` Cargo feature and sign the composed message with `Message::sign` and a `DkimConfig`.", docs + "message/struct.Message.html#method.sign"),
    smime: external("Lettre transport API", "Encrypt the MIME entity with a CMS/S/MIME implementation, then pass the prepared message bytes and SMTP envelope to `send_raw`.", source + "transport/mod.rs#L125-L146"),
    reuse: provided("Lettre SMTP pool", "Reuse one transport with the default `pool` feature. Successful connections return to the idle pool for subsequent sends.", smtp + "struct.SmtpTransport.html#connection-pool"),
    rate: external("Lettre pool configuration", "The worker paces message starts. Pool settings control how many idle connections to keep and when to retire them.", pool),
    connectionLimit: external("Lettre idle limit", "The maximum applies when returning connections. A send can open another connection whenever the idle list is empty.", source + "transport/smtp/pool/mod.rs#L34-L44"),
    beforeClaim: external("Lettre pool", "Acquire an application permit before reading the job. The transport obtains a connection during the send.", source + "transport/smtp/pool/sync_impl.rs#L152-L187"),
    shareTurns: external("Lettre transport", "The pool reuses connections. The calling workers coordinate external job sources.", smtp + "struct.SmtpTransport.html"),
    httpProxy: external("Lettre connection", "Establish the HTTP tunnel yourself before handing the stream to the client.", asyncConnection + "#L61-L72"),
    socksAuth: external("Lettre connection", "The application or a proxy library negotiates SOCKS5 before supplying the stream.", asyncConnection + "#L61-L72"),
    customRoute: provided("Lettre Tokio stream", "Pass a stream to `connect_with_transport` on the lower-level async client, then ask it to negotiate STARTTLS.", asyncConnection + "#L61-L72", [
      { label: "TLS upgrade", url: asyncConnection + "#L261-L296" },
    ]),
    capacity: external("Lettre SMTP pool", "When its idle pool is empty, the transport opens another connection. An external queue needs its own concurrency permits to decide when to fetch work.", pool),
    refused: provided("Lettre partial sending + tracing", "Enable `allow_partial_recipients(true)` and `tracing` to get a warning naming each refused address. A successful send returns the final SMTP response. Collect the warnings to retain the refusal list.", connection + "#L126-L164"),
    uncertain: external("Lettre SMTP errors", "The send returns a response or an error. If reading the final reply fails after upload, the application records the uncertainty and decides whether to retry.", connection + "#L318-L339"),
    failover: external("Lettre SMTP transport", "Configure a transport for each approved relay. The application decides when it is safe to try another endpoint.", smtp + "struct.SmtpTransport.html#method.relay"),
    probe: provided("Lettre SMTP", "Call `test_connection()` on a fresh transport configured with the credentials to check. A new connection authenticates during setup and the probe issues NOOP.", source + "transport/smtp/transport.rs#L247-L260"),
    trace: provided("Lettre tracing feature", "Enable `tracing` and a debug subscriber to inspect writes to the SMTP connection and the relay’s response lines.", connection + "#L341-L412"),
    progress: external("Lettre SMTP send path", "The SMTP send takes the formatted bytes and returns after the relay replies. Byte-by-byte upload reporting requires application instrumentation.", connection + "#L318-L339"),
    testSender: provided("Lettre stub transport", "Substitute `StubTransport` to simulate a successful or failed send. Its message log lets a test inspect captured mail and envelopes.", docs + "transport/stub/struct.StubTransport.html"),
    framework: external("Lettre transport configuration", "Construct a reusable transport with a builder or `from_url` and register it in the application’s state.", smtp + "struct.SmtpTransport.html#method.from_url"),
    durable: external("Lettre file transport", "Enable `file-transport-envelope` to save EML and its envelope. The application owns the queue, claims and SMTP dispatch after restart.", docs + "transport/file/struct.FileTransport.html#method.with_envelope"),
  },
};
