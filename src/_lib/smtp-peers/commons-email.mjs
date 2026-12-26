import { provided, external, optIn, sequentialBdat } from "./evidence.mjs";

const docs = "https://commons.apache.org/proper/commons-email/commons-email2-jakarta/apidocs/org/apache/commons/mail2/jakarta/";
const email = "https://github.com/apache/commons-email/blob/rel/commons-email-2.0.0-M1/commons-email2-jakarta/src/main/java/org/apache/commons/mail2/jakarta/Email.java";
const provider = "https://github.com/jakartaee/mail-api/blob/2.0.1/mail/src/main/java/com/sun/mail/smtp/";
const properties = provider + "package.html";
const submission = email + "#L1067-L1086";

const socket = "https://github.com/jakartaee/mail-api/blob/2.0.1/mail/src/main/java/com/sun/mail/util/SocketFetcher.java";

export default {
  id: "commons-email", name: "Commons Email", ecosystem: "Java", version: "2.0.0-M1",
  release: "https://commons.apache.org/proper/commons-email/changes-report.html#a2.0.0-M1",
  transfer: { ...sequentialBdat, source: provider + "SMTPTransport.java#L2812-L2830" },
  pipeline: {
    status: "external", text: "The Jakarta Mail 2.0.1 provider used by this artifact sends MAIL and RCPT sequentially.",
    source: provider + "SMTPTransport.java#L1282-L1298", label: "Jakarta Mail 2.0.1 send path",
  },
  evidence: {
    requireTls: provided("Commons Email TLS settings", "Use implicit TLS, or enable STARTTLS and setStartTLSRequired(true).", email + "#L1576-L1640"),
    verifyIdentity: optIn("Commons Email identity settings", "Hostname checking needs setSSLCheckServerIdentity(true). Both the wrapper flag and its Jakarta Mail 2.0.1 provider’s identity check default to false.", email + "#L1560-L1573", [{ label: "Provider default", url: "https://github.com/jakartaee/mail-api/blob/2.0.1/mail/src/main/java/com/sun/mail/util/SocketFetcher.java#L605-L611" }]),
    pinSet: external("Application TLS setup", "Attach a configured Session with the application’s verifying and pinning TLS factory.", docs + "Email.html#setMailSession(jakarta.mail.Session)"),
    capabilities: provided("Commons Email Session + Jakarta provider", "Open the SMTP transport from getMailSession and query supportsExtension for the current connection.", provider + "SMTPTransport.java#L2550-L2574"),
    tryEnvelope: external("Application envelope exchange", "The provider’s submission code owns MAIL and RCPT. Testing recipients separately requires orchestrating raw commands.", provider + "SMTPTransport.java#L1851-L1864"),
    customCommand: provided("Commons Email Session + Jakarta provider", "The provider connection available from getMailSession exposes simpleCommand and getLastServerResponse.", provider + "SMTPTransport.java#L2383-L2408"),
    smtpUtf8: provided("Jakarta Mail 2.0.1 provider", "Supply a Session with `mail.mime.allowutf8=true`. The provider used by the Jakarta artifact adds SMTPUTF8 when the relay advertises it.", provider + "SMTPTransport.java#L1751-L1758", [
      { label: "Commons Email setMailSession", url: docs + "Email.html#setMailSession(jakarta.mail.Session)" },
    ]),
    dsn: provided("Jakarta Mail 2.0.1 DSN settings", "Supply a Session with `mail.smtp.dsn.notify` and `mail.smtp.dsn.ret`. The provider uses them when the relay advertises DSN.", properties + "#L400-L413"),
    binaryMime: external("Jakarta Mail 2.0.1 SMTP provider", "The default provider can use BDAT for CHUNKING with encoded MIME. BINARYMIME needs a different transport.", provider + "package.html#L157-L164"),
    multipart: provided("Commons Email HtmlEmail", "Use `setTextMsg`, `setHtmlMsg`, and `embed`, then attach the file with the inherited `attach` method.", docs + "HtmlEmail.html"),
    dkim: external("Commons Email MIME message", "Build the message and pass it to a DKIM signing layer in the application.", docs + "Email.html#getMimeMessage()"),
    smime: external("Commons Email MIME message", "Use another library to encrypt the MIME content with the recipient’s certificate before you submit it.", docs + "Email.html#setMessage(jakarta.mail.internet.MimeMessage)"),
    reuse: external("Commons Email sendMimeMessage", "Each send calls static `Transport.send`. For connection reuse, build the MIME messages with Commons Email and send them through a transport you keep open.", submission),
    rate: external("Application sender", "Pace calls to `Email.send()` in the application or its dispatcher.", submission),
    connectionLimit: external("Commons Email send", "Each send opens its own transport. The application limits simultaneous calls.", submission),
    beforeClaim: external("Commons Email send", "The caller secures a worker before fetching an email job.", submission),
    shareTurns: external("Commons Email send", "The application schedules work from each source.", submission),
    httpProxy: provided("Jakarta Mail HTTP proxy", "Set proxy credentials on the supplied Session. The Jakarta provider negotiates HTTP CONNECT.", socket + "#L794-L837", [
      { label: "Supply a Session", url: email + "#L1339-L1355" },
    ]),
    socksAuth: external("Jakarta Mail SOCKS settings", "The Session specifies the SOCKS host and port. It has no client-specific SOCKS login.", socket + "#L281-L307"),
    customRoute: provided("Jakarta Mail socket factory", "Supply the connection factory through the Session and let the provider handle STARTTLS.", socket + "#L299-L333", [
      { label: "STARTTLS", url: socket + "#L459-L497" },
    ]),
    capacity: external("Application worker pool", "Commons Email submits individual messages. A dispatcher manages its own workers and signals when one is free.", submission),
    refused: provided("Jakarta Mail partial sending through Commons Email", "Enable `mail.smtp.sendpartial` in the Session. `EmailException` retains the Jakarta Mail failure and its recipient details as the cause.", submission, [
      { label: "Jakarta Mail 2.0.1 partial send settings", url: properties + "#L424-L432" },
    ]),
    uncertain: external("Commons Email sendMimeMessage", "The send wraps provider failures in `EmailException`. The application accounts for any missing final reply before trying again.", submission),
    failover: external("Commons Email SMTP settings", "Configure a host or supply a Session. To switch relays, the application selects another configuration and decides when to retry.", docs + "Email.html#setHostName(java.lang.String)"),
    probe: provided("Commons Email Session + Jakarta Mail Transport", "Get the configured Session with `getMailSession()`. Open and authenticate its SMTP transport, then close it without sending.", docs + "Email.html#getMailSession()", [
      { label: "Jakarta Mail 2.0.1 SMTP authentication", url: properties + "#L46-L104" },
    ]),
    trace: provided("Commons Email setDebug", "Use `setDebug(true)` before building the default Session or enable debug on a Session you supply.", email + "#L796-L859"),
    progress: external("Commons Email sendMimeMessage", "Upload runs inside the Jakarta Mail transport. Add instrumentation to observe byte counts during the send.", submission),
    testSender: provided("Commons Email setMailSession", "Supply a Session configured to use a test transport provider. Commons Email sends the built message through that Session.", email + "#L503-L513"),
    framework: provided("Commons Email JNDI Session", "Use `setMailSessionFromJNDI` to look up a mail Session configured by the Jakarta EE container.", docs + "Email.html#setMailSessionFromJNDI(java.lang.String)"),
    durable: external("Application queue", "Persist the email job and have a worker call `send()` when it claims the job.", submission),
  },
};
