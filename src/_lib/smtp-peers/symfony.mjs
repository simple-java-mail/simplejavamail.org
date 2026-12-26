import { provided, external, open, dataOnly } from "./evidence.mjs";

const symfony = "https://symfony.com/doc/8.2/mailer.html";
const symfonySmtp = "https://github.com/symfony/mailer/blob/v8.2.0/Transport/Smtp/";
const uncertain = "/analyzing-send-results.html#section-unknown-acceptance";

const messenger = "https://github.com/symfony/messenger/blob/v8.2.0/";
const stream = symfonySmtp + "Stream/SocketStream.php";

export default {
  id: "symfony", name: "Symfony Mailer", shortName: "Symfony Mailer", ecosystem: "PHP", version: "8.2.0",
  release: "https://github.com/symfony/mailer/tree/v8.2.0",
  headline: "One invoice, two ways a send can fail",
  transfer: dataOnly,
  pipeline: { status: "external", text: "Symfony’s SMTP transport reads each command reply before issuing the next envelope command.", source: symfonySmtp + "SmtpTransport.php#L199-L225" },
  situations: [
    { title: "The relay takes the invoice and its final reply gets lost",
      text: "SJM can give you `UNKNOWN` and flag the duplicate risk. With Symfony Mailer, the application receives a transport exception and can consult the debug trace before deciding what to do with the invoice.",
      links: [{ label: "SJM unknown acceptance", url: uncertain }, { label: "Symfony transport failures", url: symfony + "#handling-sending-failures" }] },
    { title: "The application restarts while the invoice is queued",
      text: "Route Symfony’s `SendEmailMessage` to a persistent Messenger transport. With SJM, connect the producer to your queue or outbox. After the producer exits, an SJM worker can send the saved invoice and return the receipt to your job runner.",
      links: [{ label: "Symfony Messenger handoff", url: symfony + "#sending-messages-async" }, { label: "SJM Integration Toolbox", url: "/integration-toolbox.html#section-hand-off-mail" }, { label: "Runnable outbox", url: "/patterns/transaction-outbox.html#follow-one-job" }] },
  ],
  evidence: {
    requireTls: provided("Symfony ESMTP transport", "Set require_tls on the SMTP DSN, or use smtps for TLS from connection setup.", symfonySmtp + "EsmtpTransportFactory.php#L31-L40"),
    verifyIdentity: provided("Symfony PHP stream", "Symfony leaves PHP’s certificate and peer-name checks on by default. verify_peer=0 explicitly disables both.", symfonySmtp + "EsmtpTransportFactory.php#L51-L65", [{ label: "PHP SSL stream defaults", url: "https://www.php.net/manual/en/context.ssl.php" }]),
    pinSet: external("PHP certificate fingerprint", "The peer_fingerprint option checks a certificate digest. Overlapping SPKI hashes that survive certificate reissuance need a different TLS policy.", symfonySmtp + "EsmtpTransportFactory.php#L55-L65", [{ label: "PHP fingerprint semantics", url: "https://www.php.net/manual/en/context.ssl.php" }]),
    capabilities: provided("Symfony ESMTP transport", "A transport subclass can read negotiated capabilities through protected getCapabilities. A dedicated connection can also return the EHLO reply through executeCommand.", symfonySmtp + "EsmtpTransport.php#L148-L165"),
    tryEnvelope: external("Application envelope exchange", "The named sender and recipient operations are private to the submission path. A separate envelope check must drive commands and reset the transaction.", symfonySmtp + "SmtpTransport.php#L263-L275"),
    customCommand: provided("Symfony SMTP transport", "executeCommand writes a command on the open transport, checks the expected reply codes and returns the full reply.", symfonySmtp + "SmtpTransport.php#L193-L206"),
    smtpUtf8: provided("Symfony Mailer", "The SMTP transport checks the envelope for a Unicode local part and requests SMTPUTF8.", symfony + "#email-addresses"),
    dsn: external("Symfony SMTP transport", "The standard transport builds its MAIL and RCPT commands without delivery-notification parameters. Adding them requires a transport extension.", symfonySmtp + "SmtpTransport.php"),
    binaryMime: external("Symfony SMTP transport", "The checked transport writes the encoded message through DATA. This binary transfer mode would need another transport.", symfonySmtp + "SmtpTransport.php"),
    multipart: provided("Symfony Mime", "Build the alternatives on `Email` and attach files or embed images with a content ID.", symfony + "#embedding-images"),
    dkim: provided("Symfony Mime", "`DkimSigner` signs a message before the transport submits it.", symfony + "#signing-messages"),
    smime: provided("Symfony Mime + OpenSSL", "`SMimeEncrypter` encrypts the message for a recipient certificate.", symfony + "#encrypting-messages"),
    reuse: provided("Symfony SMTP transport", "The transport keeps its SMTP session across sends. Its restart and ping thresholds govern long-lived workers.", symfony + "#other-options"),
    rate: provided("Symfony SMTP transport", "`max_per_second` caps the transport’s message rate.", symfony + "#other-options"),
    connectionLimit: external("Symfony SMTP transport", "One transport reuses its connection. Limit concurrent workers separately.", symfony + "#other-options"),
    beforeClaim: provided("Messenger worker", "Use a receiver that fetches one job per free worker. With parallel workers, set the fetch size to one to avoid taking a batch ahead of time.", messenger + "Worker.php#L145-L225", [
      { label: "Parallel limit", url: messenger + "Execution/ParallelExecutionStrategy.php#L178-L187" },
    ]),
    shareTurns: provided("Messenger receivers", "Configure several receivers on the same worker in priority order. A busy higher priority queue can delay the others.", messenger + "Command/ConsumeMessagesCommand.php#L78-L92"),
    httpProxy: external("Symfony socket setup", "The SMTP stream connects to the relay. Arrange an HTTP tunnel separately.", stream + "#L135-L165"),
    socksAuth: external("Symfony socket settings", "Source IP and context options leave SOCKS5 authentication to another component.", stream + "#L118-L157"),
    customRoute: external("Symfony stream contract", "The stream abstraction is internal. A separate transport must own a custom connection.", symfonySmtp + "Stream/AbstractStream.php#L16-L31"),
    capacity: external("Symfony Messenger", "Messenger workers consume queued jobs. A producer that needs SMTP pool capacity must coordinate that separately.", symfony + "#sending-messages-async"),
    refused: external("Symfony SMTP transport", "A refused RCPT command interrupts the standard send before DATA. The application must arrange separate submissions to continue with other recipients.", symfonySmtp + "SmtpTransport.php"),
    uncertain: external("Symfony Mailer", "A transport exception and its debug information reach the caller. The application reconciles an invoice whose final reply went missing.", symfony + "#handling-sending-failures"),
    failover: provided("Symfony Mailer", "Configure a `failover(...)` transport with the approved SMTP endpoints. A transport failure can move delivery to the next one.", symfony + "#high-availability"),
    probe: provided("Symfony ESMTP transport", "Call `start()` on the configured ESMTP transport to open the session and perform its configured authentication, then `stop()`.", symfonySmtp + "EsmtpTransport.php"),
    trace: provided("Symfony Mailer", "Inspect `getDebug()` on a sent message or transport exception for the SMTP exchange.", symfony + "#debugging-emails"),
    progress: open("Symfony Mailer events", "Message events cover preparation, success and failure. A live SMTP byte-progress event is unverified.", symfony + "#mailer-events"),
    testSender: provided("Symfony FrameworkBundle", "The framework’s test mailer collects messages and supplies assertions for sent or queued mail.", symfony + "#write-a-functional-test"),
    framework: provided("Symfony FrameworkBundle", "Configure `framework.mailer` and inject `MailerInterface` into the consuming service.", symfony + "#creating-sending-messages"),
    durable: provided("Symfony Messenger", "Route `SendEmailMessage` to a persistent Messenger transport. A worker can consume it after the web process exits.", symfony + "#sending-messages-async"),
  },
};
