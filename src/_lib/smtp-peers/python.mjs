import { provided, external } from "./evidence.mjs";

const docs = "https://docs.python.org/3.15/library/";
const smtp = docs + "smtplib.html";
const source = "https://github.com/python/cpython/blob/v3.15.3/Lib/smtplib.py";

export default {
  id: "python", name: "email + smtplib", shortName: "smtplib", ecosystem: "Python", version: "3.15.3",
  release: "https://www.python.org/downloads/release/python-3153/",
  headline: "A packing slip for two warehouses",
  situations: [
    {
      title: "The relay temporarily refuses one address",
      text: "If the relay accepts the other address and the message body, Python returns a dictionary with the refused address, its SMTP code and the reply text. The warehouse app can save the 450 and try that address later. With SJM’s partial-send option, the receipt also identifies the eligible retry candidates.",
      links: [
        { label: "Python refusal results", url: smtp + "#smtplib.SMTP.sendmail" },
        { label: "SJM retry decisions", url: "/analyzing-send-results.html#section-retry-decisions" },
      ],
    },
    {
      title: "The packing slip goes out and the final reply gets lost",
      text: "Python sends the DATA terminator and waits for a reply. If the connection closes there, the caller gets `SMTPServerDisconnected` and has to reconcile the attempt. SJM can return `UNKNOWN` in the submission receipt so the warehouse app can hold the slip for review.",
      links: [
        { label: "Python DATA exchange", url: source + "#L563-L590" },
        { label: "SJM unknown acceptance", url: "/analyzing-send-results.html#section-unknown-acceptance" },
      ],
    },
  ],
  pipeline: {
    text: "CPython’s sendmail() waits for the MAIL reply and each RCPT reply before issuing the next command, including when the relay advertises PIPELINING.",
    source: source + "#L878-L911",
  },
  evidence: {
    smtpUtf8: provided("smtplib", "`send_message()` requests SMTPUTF8 for an international envelope. It raises `SMTPNotSupportedError` if the relay lacks the extension.", smtp + "#smtplib.SMTP.send_message"),
    dsn: provided("smtplib", "Check `has_extn('dsn')`, then pass ENVID or RET in `mail_options` and NOTIFY in `rcpt_options`. Individual `rcpt()` calls allow different options for each address.", smtp + "#smtplib.SMTP.sendmail"),
    binaryMime: external("smtplib DATA path", "The standard sender dot-stuffs the body and submits it with DATA. Binary attachments can travel as encoded MIME parts.", source + "#L563-L590"),
    multipart: provided("email.message", "Start with `set_content()`, add the HTML alternative, attach a related image to the HTML part and add the file to the outer message.", docs + "email.message.html#email.message.EmailMessage.add_attachment"),
    dkim: external("External DKIM signer", "Sign the serialized message with a separate component such as dkimpy, then pass the signed bytes to `sendmail()`.", "https://pypi.org/project/dkimpy/"),
    smime: external("External CMS encryption", "An external crypto component can encrypt the prepared message for the recipient certificate and emit an S/MIME envelope for smtplib.", "https://cryptography.io/en/stable/hazmat/primitives/asymmetric/serialization/#cryptography.hazmat.primitives.serialization.pkcs7.PKCS7EnvelopeBuilder"),
    reuse: provided("smtplib.SMTP", "Call `login()` once and submit successive messages through the same SMTP object until `quit()` closes the session.", smtp + "#smtplib.SMTP"),
    rate: external("Application sending loop", "The caller spaces `send_message()` calls and shares any allowance across its workers.", smtp + "#smtplib.SMTP.send_message"),
    capacity: external("Application worker pool", "Each SMTP object represents a connection. The application coordinates its pool and wakes the next producer when a worker is free.", smtp + "#smtplib.SMTP"),
    refused: provided("smtplib", "On partial success, `sendmail()` returns the refused recipients with their SMTP codes and reply text. If every address is refused it raises `SMTPRecipientsRefused`.", smtp + "#smtplib.SMTP.sendmail"),
    uncertain: external("smtplib reply handling", "EOF while waiting for the final DATA reply raises `SMTPServerDisconnected`. The application records the uncertainty and decides whether to resend.", source + "#L387-L411"),
    failover: external("smtplib.SMTP", "The caller chooses a host when opening a connection and decides whether it is safe to try a second relay.", smtp + "#smtplib.SMTP.connect"),
    probe: provided("smtplib", "Open a connection, negotiate TLS as required, call `login()` and then `quit()`. A successful login checks the credentials without submitting mail.", smtp + "#smtplib.SMTP.login"),
    trace: provided("smtplib", "`set_debuglevel(1)` prints the SMTP exchange. Level 2 includes timestamps.", smtp + "#smtplib.SMTP.set_debuglevel"),
    progress: external("smtplib upload path", "The send audit event fires before `socket.sendall()`. A live count of bytes written needs instrumentation around the upload.", source + "#L355-L373"),
    testSender: provided("unittest.mock", "Patch the SMTP class where the sending module looks it up. A test can supply a refusal result and inspect the send arguments.", docs + "unittest.mock.html#where-to-patch"),
    framework: external("Application configuration", "The application constructs SMTP with its host and connection settings. Django’s configured mail backend belongs to the Django stack.", smtp + "#smtplib.SMTP"),
    durable: external("Application job store", "An SMTP call submits immediately. A worker must save pending messages and recover them from storage after restart.", smtp + "#smtplib.SMTP.sendmail"),
  },
};
