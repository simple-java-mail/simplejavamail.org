import { provided, external, open, optIn } from "./evidence.mjs";

const mailMan = "https://www.chilkatsoft.com/refdoc/java2_MailManRef.html";
const email = "https://www.chilkatsoft.com/refdoc/java2_EmailRef.html";
const javaPackage = "https://chilkatsoft.com/chilkat2-java.asp";
const release = "https://chilkatsoft.com/release_notes_v11_8_0.asp";
const research = "https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/docs/research/simple-java-mail-world-class-smtp-research.md";
const loopback = { label: "Java loopback observations", url: research + "#what-the-chilkat-loopback-showed" };

export default {
  id: "chilkat", name: "Chilkat MailMan", ecosystem: "Java", version: "11.8.0", release,
  headline: "Inspect the relay and submit prepared MIME from a commercial native SDK",
  transfer: { groupsData: true, chunking: null, pipelinesChunks: null, source: loopback.url, label: loopback.label },
  pipeline: {
    status: "provided",
    text: "Chilkat documents PIPELINING on by default when EHLO advertises it. The Java loopback grouped `MAIL FROM`, `RCPT TO` and `DATA`. Disable `SmtpPipelining` to use `AllOrNone`.",
    source: mailMan + "#SmtpPipelining",
    label: "Chilkat2 Java PIPELINING",
  },
  situations: [
    {
      title: "You need to inspect a relay or pin its public key",
      text: "MailMan provides `TlsPinSet` for SPKI fingerprints, `GetServerCert`, an explicit `SniHostname`, `SmtpSessionLog`, SSH tunneling and raw SMTP commands. `VerifyRecips` checks what the relay accepts at RCPT before any upload. On Windows x64, the Java 11.8.0 package starts with its certificate-chain and hostname checks off. SJM also checks recipients before upload and reports each reply alongside available TLS and capability details. Its managed TLS path checks the server identity by default.",
      links: [
        { label: "Chilkat TLS pins", url: mailMan + "#TlsPinSet" },
        { label: "Chilkat TLS verification", url: mailMan + "#RequireSslCertVerify" },
        { label: "Chilkat recipient check", url: mailMan + "#VerifyRecips" },
        { label: "SJM connection probe", url: "/debugging.html#section-smtp-capabilities" },
      ],
    },
    {
      title: "The archive address stays outside a prepared message",
      text: "`sendMimeBd` takes MIME bytes and a separate SMTP sender and recipient list. In the 11.8.0 Java loopback the relay saw both addresses and one extra final CRLF in the MIME after undoing dot-stuffing. SJM’s exact EML path makes the supplied bytes authoritative and returns a submission receipt.",
      links: [
        { label: "Chilkat SendMimeBd", url: mailMan + "#SendMimeBd" },
        loopback,
        { label: "SJM exact EML", url: "/email-conversion.html#section-exact-eml" },
      ],
    },
  ],
  evidence: {
    requireTls: provided("Chilkat StartTLS", "Set StartTLS to require the upgrade, or SmtpSsl for implicit TLS. StartTLSifPossible selects the opportunistic case.", mailMan + "#StartTLS"),
    verifyIdentity: optIn("Chilkat Java TLS settings", "In 11.8.0 RequireSslCertVerify and RequireHostnameMatch both default to false. Enable both to require the normal chain and name checks.", mailMan + "#RequireSslCertVerify", [{ label: "Independent hostname check", url: mailMan + "#RequireHostnameMatch" }, loopback]),
    pinSet: provided("Chilkat TlsPinSet", "Configure a current and replacement SHA-256 SPKI fingerprint on MailMan. Enable certificate and hostname verification as well.", mailMan + "#TlsPinSet"),
    capabilities: provided("Chilkat SMTP connection", "Inspect the EHLO reply on a dedicated SMTP connection through SmtpSendRawCommand. IsSmtpDsnCapable also provides a named DSN query.", mailMan + "#SmtpSendRawCommand", [{ label: "DSN capability query", url: mailMan + "#IsSmtpDsnCapable" }]),
    tryEnvelope: provided("Chilkat VerifyRecips", "Pass the intended recipients to VerifyRecips. The loopback observed the rejected address and RSET before any DATA.", mailMan + "#VerifyRecips", [loopback]),
    customCommand: provided("Chilkat SmtpSendRawCommand", "Issue an application-specified SMTP command and read the server’s response on the MailMan connection.", mailMan + "#SmtpSendRawCommand"),
    smtpUtf8: external("Chilkat2 Java envelope", "In the Java loopback, both send methods rewrote the Unicode local part even though the relay advertised SMTPUTF8. Use a transport that negotiates SMTPUTF8 for that mailbox.", mailMan + "#SendMimeBd", [loopback]),
    dsn: provided("Chilkat MailMan DSN settings", "Set ENVID, RET and NOTIFY. The Java loopback observed them on the envelope with DSN advertised.", mailMan + "#DsnEnvid", [loopback]),
    binaryMime: open("Chilkat SendMimeBd", "The Java binary fixture used DATA with CHUNKING and BINARYMIME advertised. A negotiated BINARYMIME and BDAT path is unverified.", mailMan + "#SendMimeBd", [loopback]),
    multipart: provided("Chilkat Email", "Add plain-text and HTML alternatives, related resources and file attachments to the email.", email + "#AddHtmlAlternativeBody", [
      { label: "Related files", url: email + "#AddRelatedFile" },
      { label: "File attachments", url: email + "#AddFileAttachment" },
    ]),
    dkim: provided("Chilkat Dkim", "Use the SDK’s Dkim class to sign the finished MIME with a domain, selector and private key before handing it to MailMan.", "https://www.chilkatsoft.com/refdoc/java2_DkimRef.html#DkimSign"),
    smime: provided("Chilkat Email and MailMan", "Enable S/MIME encryption on the email and supply the recipient certificate.", email + "#SendEncrypted"),
    reuse: provided("Chilkat MailMan", "A MailMan instance keeps its SMTP connection open for subsequent sends. The application manages the instance lifetime.", mailMan + "#CloseSmtpConnection"),
    rate: external("Application send rate", "Pace calls to `sendEmail` from the worker or scheduler.", mailMan + "#SendEmail"),
    connectionLimit: external("MailMan connection", "MailMan can retain a connection. The application limits the number of active instances.", mailMan + "#CloseSmtpConnection"),
    beforeClaim: external("MailMan send", "A worker in the application must obtain capacity before it takes the job.", mailMan + "#SendEmail"),
    shareTurns: external("MailMan send", "The dispatcher chooses the next source and limits the workers it can use.", mailMan + "#SendEmail"),
    httpProxy: provided("MailMan HTTP proxy", "Set the proxy endpoint, authentication method and credentials on MailMan.", mailMan + "#HttpProxyHostname"),
    socksAuth: provided("MailMan SOCKS5", "Set SocksVersion to 5 and configure a username and password on each MailMan.", mailMan + "#SocksUsername"),
    customRoute: open("Chilkat SSH tunnel", "MailMan accepts an existing SSH tunnel. A general socket or stream hook retaining its TLS handling is unverified.", mailMan + "#UseSshTunnel"),
    capacity: external("Application pool and queue", "MailMan retains a connection per instance. The application manages any shared pool and tells its queue when to fetch another job.", mailMan + "#CloseSmtpConnection"),
    refused: provided("Chilkat SmtpSessionLog", "The loopback returned success after one refusal. The SMTP log retained that address’s RCPT reply. Correlate commands and replies in the application.", mailMan + "#SmtpSessionLog", [loopback]),
    uncertain: external("Chilkat SMTP failure", "The loopback raised an exception with `ConnectionLost` after the final dot. The application decides whether the relay may already have queued the message.", mailMan + "#SmtpFailReason", [loopback]),
    failover: external("Chilkat SmtpHost", "Configure the relay host on the instance. The application selects another host and decides when to retry.", mailMan + "#SmtpHost"),
    probe: provided("Chilkat VerifySmtpLogin", "Check the configured relay connection and SMTP credentials without submitting an email.", mailMan + "#VerifySmtpLogin"),
    trace: provided("Chilkat SmtpSessionLog", "Read the accumulated SMTP commands and replies from the instance.", mailMan + "#SmtpSessionLog"),
    progress: open("Chilkat ProgressListener", "The Java loopback reported percentages and SMTP phase events. A cumulative upload byte count remains unverified.", mailMan + "#ProgressInfo", [loopback]),
    testSender: external("Application test adapter", "Wrap the MailMan instance for substitution or point the mail client at a test relay.", mailMan + "#SendEmail"),
    framework: external("Chilkat2 Java setup", "Provide the JAR, platform native library and licence in your application and create the MailMan instance.", javaPackage),
    durable: external("Application queue", "The application persists and claims mail jobs before calling MailMan.", mailMan + "#SendEmail"),
  },
};
