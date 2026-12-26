import { provided, external, open, dataOnly } from "./evidence.mjs";

const tag = "https://github.com/PHPMailer/PHPMailer/blob/v7.5.0/";
const mailer = tag + "src/PHPMailer.php";
const smtp = tag + "src/SMTP.php";
const mailingList = tag + "examples/mailing_list.phps";
const partialSend = mailer + "#L2317-L2366";

export default {
  id: "phpmailer",
  name: "PHPMailer",
  shortName: "PHPMailer",
  ecosystem: "PHP",
  version: "7.5.0",
  release: "https://github.com/PHPMailer/PHPMailer/tree/v7.5.0",
  headline: "A club sends out its membership renewals",
  situations: [
    {
      title: "Only one of two addresses works",
      text: "PHPMailer tries both recipients. If the relay takes the renewal for one of them, the recipient callback can record that success even though the send reports the other address as a failure. With SJM, enabling partial sending gives the renewal job a receipt with the individual outcomes and retry advice.",
      links: [
        { label: "PHPMailer recipient callbacks", url: partialSend },
        { label: "SJM partial submissions", url: "/analyzing-send-results.html#section-partial-send" },
      ],
    },
    {
      title: "A worker has another thousand renewals to send",
      text: "PHPMailer’s mailing-list example keeps one SMTP connection alive while the worker fetches and sends each message. The worker sets the pace. SJM can enforce a recipient allowance and share it across Mailers in one factory.",
      links: [
        { label: "PHPMailer mailing-list example", url: mailingList },
        { label: "SJM sending limits", url: "/sending-and-execution.html#section-sending-limits" },
      ],
    },
  ],
  transfer: dataOnly,
  pipeline: {
    status: "external",
    text: "PHPMailer 7.5.0 sends each envelope command and reads its reply before issuing the next. An advertised PIPELINING extension leaves that sequence unchanged.",
    source: smtp + "#L1215-L1232",
  },
  evidence: {
    requireTls: provided("PHPMailer SMTP security", "Set SMTPSecure to ENCRYPTION_STARTTLS or ENCRYPTION_SMTPS. The explicit upgrade fails when the TLS exchange cannot complete.", mailer + "#L2440-L2503"),
    verifyIdentity: provided("PHP SSL stream", "The normal SSL context checks both the certificate and the peer name. PHPMailer passes application-supplied overrides through SMTPOptions.", "https://www.php.net/manual/en/context.ssl.php", [{ label: "PHPMailer stream setup", url: smtp + "#L417-L455" }]),
    pinSet: external("PHP stream options", "PHP can pin a whole certificate by fingerprint. An overlapping public-key pin list requires application TLS support.", "https://www.php.net/manual/en/context.ssl.php"),
    capabilities: provided("PHPMailer SMTP", "After hello, getServerExtList returns the advertised SMTP extensions and parameters.", smtp + "#L1379-L1408"),
    tryEnvelope: provided("PHPMailer SMTP", "On a connected SMTP instance use mail, recipient for each address, then reset. The caller collects the per-recipient result.", smtp + "#L1041-L1123", [{ label: "Reset the envelope", url: smtp + "#L1195-L1206" }]),
    customCommand: provided("PHPMailer SMTP extension hook", "An SMTP subclass can call protected sendCommand with the command and expected reply codes, then read getLastReply.", smtp + "#L1208-L1234"),
    smtpUtf8: provided("PHPMailer SMTP", "Set `CharSet` to UTF-8. PHPMailer detects an international local part and requires the relay to advertise SMTPUTF8.", mailer + "#L1763-L1775"),
    dsn: provided("PHPMailer SMTP", "Set `dsn` for recipient notification conditions and use `dsnRet` and `dsnEnvid` for the envelope return preference and identifier. The relay must advertise DSN.", mailer + "#L392-L421"),
    binaryMime: external("PHPMailer SMTP", "The transport sends the MIME message through DATA. Sending unencoded BINARYMIME over BDAT requires a different transport.", smtp + "#L841-L918"),
    multipart: provided("PHPMailer composer", "Set an HTML body and `AltBody`, then add an embedded image and a file attachment. The composer nests the related, alternative and mixed parts.", mailer + "#L3313-L3348"),
    dkim: provided("PHPMailer + OpenSSL", "Supply the signing domain, selector and private key to DKIM-sign the outgoing message.", mailer + "#L5566"),
    smime: external("PHPMailer S/MIME signing", "The S/MIME send path signs MIME content with OpenSSL. Encrypting it for a recipient certificate requires a separate crypto step.", mailer + "#L3360-L3405"),
    reuse: provided("PHPMailer SMTP", "Set `SMTPKeepAlive` to keep one authenticated session across sends on the same PHPMailer instance.", mailingList + "#L22-L27"),
    rate: external("Application sending loop", "The mailing-list worker owns the loop. It can delay the next send or draw against a rate allowance shared with other workers.", mailingList + "#L45-L91"),
    connectionLimit: external("PHPMailer SMTP instance", "A caller can reuse a connection. Managing a set of concurrent connections needs a separate pool.", mailer + "#L2204-L2227"),
    beforeClaim: external("Mailing list example", "The caller reads each row and prepares the email. It must secure its own worker.", mailingList + "#L38-L64"),
    shareTurns: external("Mailing list loop", "Use application scheduling to share workers between lists.", mailingList + "#L45-L91"),
    httpProxy: external("PHPMailer connection", "Create a tunnel separately. SMTPOptions supplies stream context options for a socket connection.", smtp + "#L417-L450"),
    socksAuth: external("PHPMailer connection", "Per-customer SOCKS5 login needs an application adapter.", smtp + "#L417-L450"),
    customRoute: provided("PHPMailer SMTP subclass", "Override `getSMTPConnection` and install the subclass with `setSMTPInstance`. PHPMailer can still perform STARTTLS.", smtp + "#L407-L448", [
      { label: "SMTP instance", url: mailer + "#L2217-L2227" }, { label: "TLS upgrade", url: smtp + "#L509-L549" },
    ]),
    capacity: external("Application worker", "A worker can fetch the next job after its synchronous send finishes. The application coordinates free workers and queue capacity.", mailingList + "#L45-L91"),
    refused: provided("PHPMailer SMTP", "After DATA succeeds for accepted recipients, `action_function` receives each address and its RCPT result. Refused addresses also appear in the send error.", partialSend),
    uncertain: open("PHPMailer SMTP", "The SMTP layer expects a 250 reply to the final dot and exposes error details. An explicit acceptance-unknown disposition is unverified.", smtp + "#L908-L919"),
    failover: provided("PHPMailer SMTP", "List approved hosts in `Host`. During connection setup, `smtpConnect()` tries them in order until one is ready.", mailer + "#L2405-L2519"),
    probe: provided("PHPMailer SMTP", "The SMTP-check example connects, negotiates TLS, authenticates and quits before submitting a message.", tag + "examples/smtp_check.phps"),
    trace: provided("PHPMailer SMTP debugger", "Set `SMTPDebug` to `SMTP::DEBUG_SERVER` for client commands and server replies. `Debugoutput` selects the destination.", mailer + "#L423-L461"),
    progress: open("PHPMailer SMTP", "DATA writes the message to the connection line by line. A public callback reporting live upload byte counts is unverified.", smtp + "#L841-L918"),
    testSender: provided("PHPMailer SMTP injection", "`setSMTPInstance()` accepts an SMTP object, including a test double that extends the SMTP class.", mailer + "#L2208-L2227"),
    framework: external("Application container", "Wire PHPMailer in your container. WordPress separately exposes its own configured instance through the `phpmailer_init` hook.", "https://developer.wordpress.org/reference/hooks/phpmailer_init/"),
    durable: external("Application job store", "The mailing-list example reads pending rows from a database and updates them after sending. Its worker owns persistence and restart decisions.", mailingList + "#L45-L91"),
  },
};
