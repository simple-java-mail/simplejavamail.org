import { provided, external, dataOnly } from "./evidence.mjs";

const guide = "https://vertx.io/docs/vertx-mail-client/java/";
const release = "https://github.com/vert-x3/vertx-mail-client/tree/5.2.3";
const source = "https://github.com/vert-x3/vertx-mail-client/blob/5.2.3/src/main/java/io/vertx/ext/mail/";
const send = source + "impl/SMTPSendMail.java";
const config = source + "MailConfig.java";
const client = source + "MailClient.java";
const quarkus = "https://quarkus.io/guides/mailer-reference";
const quarkusBom = { label: "Quarkus 4.0.1 dependencies", url: "https://central.sonatype.com/artifact/io.quarkus/quarkus-bom/4.0.1" };
const pipeliningTest = "https://github.com/vert-x3/vertx-mail-client/blob/5.2.3/src/test/java/io/vertx/tests/mail/internal/MailPipeliningTest.java#L134-L164";

export default {
  id: "vertx", name: "Eclipse Vert.x Mail Client", shortName: "Vert.x Mail Client", ecosystem: "Java", version: "5.2.3", release,
  headline: "Send on an event loop and handle a recipient refusal",
  transfer: { ...dataOnly, groupsData: true },
  pipeline: {
    status: "provided",
    text: "Vert.x enables PIPELINING by default. When EHLO advertises it, the client groups `MAIL FROM`, the `RCPT TO` commands and `DATA`. It processes the replies before uploading the MIME content.",
    source: send + "#L123-L183",
    label: "Vert.x command grouping",
  },
  situations: [
    {
      title: "A reactive worker is sending to several recipients",
      text: "Vert.x returns a `Future<MailResult>` and can use a shared SMTP pool. It can group the envelope with the `DATA` command. SJM also supports PIPELINING on compatible connections. Angus checks the replies to `MAIL FROM` and `RCPT TO` before issuing `DATA`.",
      links: [
        { label: "Vert.x mail client", url: guide },
        { label: "Angus envelope PIPELINING", url: "https://github.com/eclipse-ee4j/angus-mail/pull/220" },
      ],
    },
    {
      title: "The relay refuses one address and accepts the other",
      text: "With `allowRcptErrors` enabled, Vert.x returns the accepted addresses in `MailResult`. Compare them with your original list to find the refusal. SJM’s receipt carries the recipient outcomes and retry guidance back to the caller.",
      links: [
        { label: "Vert.x partial-send test", url: pipeliningTest },
        { label: "SJM partial submission", url: "/analyzing-send-results.html#section-partial-send" },
      ],
    },
  ],
  evidence: {
    requireTls: provided("Vert.x MailConfig", "Choose StartTLSOptions.REQUIRED or implicit TLS. The required upgrade fails if the relay cannot provide it.", source + "StartTLSOptions.java#L24-L40"),
    verifyIdentity: provided("Vert.x SMTP pool setup", "With the ordinary TLS configuration and trustAll off, the pool selects HTTPS endpoint identification and uses the configured trust roots.", source + "impl/SMTPConnectionPool.java#L63-L76"),
    pinSet: external("Application Vert.x trust options", "MailConfig accepts TrustOptions. The application supplies the trust manager if its policy needs overlapping public-key pins.", config + "#L298-L310"),
    capabilities: external("Vert.x MailClient", "The send implementation negotiates capabilities internally. MailClient and MailResult do not expose an EHLO capability query or report.", client + "#L83-L96", [{ label: "Vert.x MailResult", url: source + "MailResult.java#L63-L93" }]),
    tryEnvelope: external("Vert.x MailClient", "The public operation takes a complete MailMessage. Checking RCPT and resetting before DATA requires another client.", client + "#L83-L96"),
    customCommand: external("Vert.x MailClient", "The mail client exposes sendMail and close. A custom command and reply would need a separately managed connection.", client + "#L83-L96"),
    smtpUtf8: external("Vert.x envelope builder", "The tagged send path adds SIZE when available. Internationalized local parts need a transport that negotiates SMTPUTF8.", send + "#L79-L140"),
    dsn: external("Vert.x envelope builder", "The tagged send path builds `RCPT TO` from the address alone. Envelope DSN needs another transport.", send + "#L123-L140"),
    binaryMime: external("Vert.x DATA path", "The 5.2.3 send implementation writes MIME through DATA. Use another transport for the checked BINARYMIME and BDAT task.", send + "#L250-L303"),
    multipart: provided("Vert.x MailMessage", "Set the text and HTML alternatives and supply inline resources and file attachments separately.", source + "MailMessage.java#L312-L410"),
    dkim: provided("Vert.x DKIM", "Enable DKIM and configure the domain, selector and private key on `MailConfig`.", config + "#L749-L823"),
    smime: external("Vert.x MailMessage", "Supply MIME encryption with another library. The checked message API builds bodies and attachments.", source + "MailMessage.java"),
    reuse: provided("Vert.x shared MailClient", "With keep-alive enabled, clients using the same named pool reuse authenticated SMTP connections.", client + "#L50-L81"),
    rate: external("Vert.x connection pool", "The pool caps simultaneous connections. Apply a message or recipient rate in the application.", config + "#L607-L652"),
    connectionLimit: provided("MailConfig maxPoolSize", "Limit open SMTP connections across clients that share the same named pool.", config + "#L601-L646"),
    beforeClaim: external("Vert.x MailClient", "The client takes a prepared MailMessage. Your dispatcher secures a worker before fetching the job.", client + "#L83-L96"),
    shareTurns: external("Shared MailClient", "Applications can share the connection pool. A dispatcher still chooses between external job sources.", client + "#L61-L97"),
    httpProxy: provided("Vert.x HTTP tunnel", "Set HTTP proxy options on MailConfig, including the proxy credentials.", config + "#L388-L391", [
      { label: "Proxy handler", url: "https://github.com/eclipse-vertx/vert.x/blob/5.2.3/vertx-core/src/main/java/io/vertx/core/net/impl/tcp/ChannelProvider.java#L190-L220" },
    ]),
    socksAuth: provided("Vert.x mail proxy example", "Pass SOCKS5 credentials through ProxyOptions for the client.", "https://github.com/vert-x3/vertx-mail-client/blob/5.2.3/src/test/java/io/vertx/tests/mail/client/MailProxyTest.java#L55-L69"),
    customRoute: external("Vert.x SMTP pool", "MailConfig exposes network settings. The pool creates the underlying network client and opens its own sockets.", "https://github.com/vert-x3/vertx-mail-client/blob/5.2.3/src/main/java/io/vertx/ext/mail/impl/SMTPConnectionPool.java#L62-L78"),
    capacity: external("Vert.x MailClient", "`sendMail` returns a future. An external queue uses its own admission policy when deciding when to fetch another job.", client + "#L83-L96"),
    refused: provided("Vert.x MailResult", "Enable `allowRcptErrors`. The successful result lists accepted addresses. Compare with the requested addresses to find refusals; the result does not carry their SMTP reply codes.", pipeliningTest, [
      { label: "MailResult contract", url: source + "MailResult.java" },
    ]),
    uncertain: external("Vert.x final DATA reply", "A lost final reply fails the future. The application reconciles whether the relay queued the message before retrying.", send + "#L295-L312"),
    failover: external("Vert.x MailConfig", "Each client configures an SMTP host. The application chooses another relay and decides when a retry is safe.", config + "#L415-L435"),
    probe: external("Vert.x MailClient", "The public client opens and authenticates SMTP connections as part of sending. A standalone login check uses a separate probe.", client + "#L83-L96"),
    trace: provided("Vert.x network logging", "Enable `MailConfig.setLogActivity(true)` and configure the network logger to inspect the protocol exchange.", config + "#L377-L386"),
    progress: external("Vert.x send result", "The future reports completion or failure. A live upload byte count needs separate instrumentation.", send + "#L279-L303"),
    testSender: provided("Quarkus 4.0.1 Mailer", "The framework’s mailer can collect messages in a `MockMailbox` during tests.", quarkus + "#testing-email-sending", [quarkusBom]),
    framework: provided("Quarkus 4.0.1 Mailer", "Configure the mailer in Quarkus and inject the configured Vert.x `MailClient` into the application.", quarkus + "#using-the-underlying-vert-x-mail-client", [quarkusBom]),
    durable: external("Application queue", "The application persists the job and calls the Vert.x client after claiming it. This profile covers the mail client and the Quarkus mailer extension.", quarkus + "#execution-model"),
  },
};
