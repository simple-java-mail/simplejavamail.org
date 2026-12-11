import { provided, external } from "./evidence.mjs";

const smtpSource = "https://github.com/eclipse-ee4j/angus-mail/blob/2.0.5/providers/smtp/src/main/java/org/eclipse/angus/mail/smtp/";
const smtp = smtpSource + "SMTPTransport.java";
const properties = "https://eclipse-ee4j.github.io/angus-mail/docs/api/org.eclipse.angus.mail/org/eclipse/angus/mail/smtp/package-summary.html";
const jakarta = "https://jakarta.ee/specifications/mail/2.1/apidocs/jakarta.mail/jakarta/mail/";
const session = jakarta + "Session.html";
const mime = jakarta + "internet/MimeMultipart.html";

export const angus205 = {
  id: "angus", name: "Jakarta Mail / Angus", ecosystem: "Java", version: "2.0.5",
  release: "https://github.com/eclipse-ee4j/angus-mail/releases/tag/2.0.5",
  pipeline: {
    status: "external", text: "Angus 2.0.5 waits for each envelope command’s reply on its ordinary send path. The proposed upstream extension is assessed separately.",
    source: smtp + "#L1288-L1305", label: "Angus 2.0.5 send path",
  },
  evidence: {
    requireTls: provided("Angus TLS policy", "Select SMTPS, or enable and require STARTTLS on the SMTP Session.", properties + "#mail.smtp.starttls.required"),
    verifyIdentity: provided("Angus 2.0.5 SocketFetcher", "The default SSL factory uses the JVM trust roots. Angus enables endpoint identity checking by default in 2.0.5.", "https://github.com/eclipse-ee4j/angus-mail/blob/2.0.5/core/src/main/java/org/eclipse/angus/mail/util/SocketFetcher.java#L626-L649"),
    pinSet: external("Application SSL factory", "A supplied TLS factory can add a public-key pin policy. The provider’s trust-host setting names hosts rather than keys.", properties + "#mail.smtp.ssl.socketFactory"),
    capabilities: provided("Angus SMTPTransport", "Query the negotiated extension by name with supportsExtension and read its parameters on the connected transport.", smtp + "#L2581-L2608"),
    tryEnvelope: external("Application envelope exchange", "MAIL and RCPT helpers belong to the send implementation. Application code can run and reset an envelope using the generic command API.", smtp + "#L1736-L1750"),
    customCommand: provided("Angus SMTPTransport", "simpleCommand returns the reply code. getLastServerResponse supplies the reply text on the same connection.", smtp + "#L2414-L2431"),
    smtpUtf8: provided("Angus SMTP", "Enable `mail.mime.allowutf8`. Angus adds SMTPUTF8 when the relay advertises it.", smtp + "#L1754-L1762"),
    dsn: provided("Angus DSN settings", "Set `mail.smtp.dsn.notify` and `mail.smtp.dsn.ret` on the Session for a relay that supports DSN.", properties + "#mail.smtp.dsn.notify"),
    binaryMime: external("Angus SMTP", "Angus can use BDAT for CHUNKING with encoded MIME. Use a transport with BINARYMIME support to send a binary body directly.", smtp + "#L1292-L1305"),
    multipart: provided("Jakarta Mail MIME API", "Use `MimeMultipart` and `MimeBodyPart` to build the alternative and related bodies, set a Content-ID for the image and add an attachment.", mime),
    dkim: external("Jakarta Mail message API", "Supply a DKIM signer that signs the serialized message before SMTP submission.", jakarta + "internet/MimeMessage.html"),
    smime: external("Jakarta Mail security FAQ", "Supply an S/MIME library to encrypt the MIME entity with the recipient’s certificate.", "https://eclipse-ee4j.github.io/angus-mail/FAQ#security"),
    reuse: provided("Jakarta Mail Transport", "Connect and authenticate once, then call `sendMessage` repeatedly on the open transport. Close it when the application is finished.", properties),
    rate: external("Application sender", "The caller controls the pace between calls on the connected transport.", jakarta + "Transport.html"),
    capacity: external("Application connection pool", "The application manages its connected transports and signals when one becomes available to a worker.", jakarta + "Transport.html"),
    refused: provided("Angus partial sending", "Enable `mail.smtp.sendpartial`. Inspect the sent and unsent recipient lists and the chained SMTP address failures.", properties + "#mail.smtp.sendpartial"),
    uncertain: external("Angus final reply handling", "A lost final reply comes back as an SMTP or I/O exception. The application records acceptance as unknown and decides whether to retry.", smtp + "#L2485-L2522"),
    failover: external("Angus connection settings", "A transport connects to one host. The application chooses another relay and decides when to use it.", properties + "#mail.smtp.host"),
    probe: provided("Angus Transport", "Open and authenticate a transport with the credentials you want to check, then close it without sending.", properties),
    trace: provided("Jakarta Mail Session debug", "Enable `Session.setDebug(true)` to capture Angus protocol logging.", session + "#setDebug(boolean)"),
    progress: external("Angus SMTP write path", "The provider writes MIME to its transport stream. A live upload byte counter needs separate instrumentation.", smtp + "#L1292-L1306"),
    testSender: provided("Jakarta Mail transport providers", "Install a test transport provider on a dedicated Session and route SMTP sends to it.", session + "#setProvider(jakarta.mail.Provider)"),
    framework: provided("Jakarta EE Mail Session", "A Jakarta EE container can supply a configured mail Session as a resource. Use it to create the message and open its transport.", "https://jakarta.ee/specifications/platform/10/jakarta-platform-spec-10.0#a1863"),
    durable: external("Application queue", "Persist the pending job and have a worker reload it and call the transport after restart.", jakarta + "Transport.html"),
  },
};

// Keep the 2.0.5 profile available for the Journal when the Java baseline moves forward.
export default angus205;
