import { provided, external, open } from "./evidence.mjs";

const symfony = "https://symfony.com/doc/8.2/mailer.html";
const symfonySmtp = "https://github.com/symfony/mailer/blob/v8.2.0/Transport/Smtp/";
const uncertain = "/analyzing-send-results.html#section-unknown-acceptance";

export default {
  id: "symfony", name: "Symfony Mailer", shortName: "Symfony Mailer", ecosystem: "PHP", version: "8.2.0",
  release: "https://github.com/symfony/mailer/tree/v8.2.0",
  headline: "One invoice, two ways a send can fail",
  pipeline: { text: "Symfony’s SMTP transport reads each command reply before issuing the next envelope command.", source: symfonySmtp + "SmtpTransport.php#L199-L225" },
  situations: [
    { title: "The relay takes the invoice and its final reply gets lost",
      text: "SJM can give you `UNKNOWN` and flag the duplicate risk. With Symfony Mailer, the application receives a transport exception and can consult the debug trace before deciding what to do with the invoice.",
      links: [{ label: "SJM unknown acceptance", url: uncertain }, { label: "Symfony transport failures", url: symfony + "#handling-sending-failures" }] },
    { title: "The application restarts while the invoice is queued",
      text: "Route Symfony’s `SendEmailMessage` to a persistent Messenger transport. With SJM, connect the producer to your queue or outbox. After the producer exits, an SJM worker can send the saved invoice and return the receipt to your job runner.",
      links: [{ label: "Symfony Messenger handoff", url: symfony + "#sending-messages-async" }, { label: "SJM Integration Toolbox", url: "/integration-toolbox.html#section-hand-off-mail" }, { label: "Runnable outbox", url: "/patterns/transaction-outbox.html#follow-one-job" }] },
  ],
  evidence: {
    smtpUtf8: provided("Symfony Mailer", "The SMTP transport checks the envelope for a Unicode local part and requests SMTPUTF8.", symfony + "#email-addresses"),
    dsn: external("Symfony SMTP transport", "The standard transport builds its MAIL and RCPT commands without delivery-notification parameters. Adding them requires a transport extension.", symfonySmtp + "SmtpTransport.php"),
    binaryMime: external("Symfony SMTP transport", "The checked transport writes the encoded message through DATA. This binary transfer mode would need another transport.", symfonySmtp + "SmtpTransport.php"),
    multipart: provided("Symfony Mime", "Build the alternatives on `Email` and attach files or embed images with a content ID.", symfony + "#embedding-images"),
    dkim: provided("Symfony Mime", "`DkimSigner` signs a message before the transport submits it.", symfony + "#signing-messages"),
    smime: provided("Symfony Mime + OpenSSL", "`SMimeEncrypter` encrypts the message for a recipient certificate.", symfony + "#encrypting-messages"),
    reuse: provided("Symfony SMTP transport", "The transport keeps its SMTP session across sends. Its restart and ping thresholds govern long-lived workers.", symfony + "#other-options"),
    rate: provided("Symfony SMTP transport", "`max_per_second` caps the transport’s message rate.", symfony + "#other-options"),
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
