import { provided, external, open, sequentialBdat } from "./evidence.mjs";

const mailkit = "https://github.com/jstedfast/MailKit/blob/5.0.0/MailKit/Net/Smtp/";
const mimeDocs = "https://mimekit.net/docs/html/";
const binaryMimeCheck = "https://github.com/bbottema/simple-java-mail/blob/a77c1c3d94563c43c4bed85ab78433feb2949322/modules/simple-java-mail/src/test/java/org/simplejavamail/mailer/internal/SmtpContentNegotiationCharacterizationTest.java#L278";

export default {
  id: "mailkit", name: "MailKit + MimeKit", shortName: "MailKit", ecosystem: "C# / .NET", version: "5.0.0",
  release: "https://www.nuget.org/packages/MailKit/5.0.0",
  headline: "An invoice with three recipients",
  transfer: { ...sequentialBdat, source: mailkit + "SmtpClient.cs#L2200-L2220" },
  pipeline: { status: "provided", text: "MailKit groups MAIL FROM and RCPT TO when available. It waits for their replies before DATA. For binary content it can send one `BDAT … LAST` command.", source: mailkit + "SmtpClient.cs#L2444-L2472" },
  situations: [
    { title: "One address is refused",
      text: "MailKit 5 normally stops at a refused recipient. Override the refusal hook to continue and get both address lists. With SJM, turn on partial sending. Its receipt also tells you which addresses are eligible for another attempt.",
      links: [{ label: "MailKit send request", url: mailkit + "SmtpSendRequest.cs" }, { label: "SJM retry decisions", url: "/analyzing-send-results.html#section-retry-decisions" }] },
    { title: "The PDF is close to the relay’s size limit",
      text: "MailKit can send the PDF as binary MIME over BDAT when the relay supports it. That saves the extra bytes from base64 encoding. With SJM’s managed transport, encode the PDF and compare the rehearsed message size with the relay’s limit.",
      links: [{ label: "MailKit binary transfer", url: mailkit + "SmtpClient.cs#L2438" }, { label: "SJM binary-body test", url: binaryMimeCheck }] },
  ],
  evidence: {
    requireTls: provided("MailKit SecureSocketOptions", "Select StartTls to require the upgrade, or SslOnConnect for implicit TLS.", mailkit + "SmtpClient.cs#L1423-L1442"),
    verifyIdentity: provided("MailKit TLS validation", "The default callback accepts only SslPolicyErrors.None, including the chain and expected host checks.", "https://github.com/jstedfast/MailKit/blob/5.0.0/MailKit/MailService.cs#L453-L487"),
    pinSet: external("Application validation callback", "A ServerCertificateValidationCallback can check public keys and keep the standard TLS errors binding. The application owns the pin list and comparison.", "https://github.com/jstedfast/MailKit/blob/5.0.0/MailKit/MailService.cs#L220-L239"),
    capabilities: provided("MailKit SmtpClient", "Read Capabilities after connecting to see the negotiated SMTP features.", mailkit + "SmtpClient.cs#L245-L260"),
    tryEnvelope: external("Application envelope exchange", "Verify uses SMTP VRFY. A MAIL/RCPT trial without content would need a separate envelope exchange.", mailkit + "SmtpClient.cs#L2750-L2788"),
    customCommand: provided("MailKit SMTP extension hook", "A derived SmtpClient can invoke the documented protected SendCommand and receive an SmtpResponse.", mailkit + "SmtpClient.cs#L742-L779"),
    smtpUtf8: provided("MailKit SMTP", "The SMTP client negotiates SMTPUTF8 for an international envelope.", mailkit + "SmtpClient.cs"),
    dsn: provided("MailKit SMTP", "`SmtpSendRequest` carries the envelope ID, return type and notification conditions, including a per-recipient hook.", mailkit + "SmtpSendRequest.cs"),
    binaryMime: provided("MailKit SMTP", "For a binary body and a capable relay, the client can request BODY=BINARYMIME and transfer the message with BDAT.", mailkit + "SmtpClient.cs"),
    multipart: provided("MimeKit", "`BodyBuilder` combines the text and HTML bodies with linked resources and attachments.", mimeDocs + "T_MimeKit_BodyBuilder.htm"),
    dkim: provided("MimeKit.Cryptography", "`DkimSigner` signs the selected headers on a MIME message.", mimeDocs + "T_MimeKit_Cryptography_DkimSigner.htm"),
    smime: provided("MimeKit.Cryptography", "`ApplicationPkcs7Mime.Encrypt` wraps a MIME entity for the specified recipients.", mimeDocs + "T_MimeKit_Cryptography_ApplicationPkcs7Mime.htm"),
    reuse: provided("MailKit SMTP", "Keep a connected, authenticated `SmtpClient` and send several messages through it. The application owns the client.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    rate: external("MailKit SMTP", "The sending loop owns the pace between calls on the connected client.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    connectionLimit: external("MailKit SmtpClient", "Synchronize access to a client and manage the number of connected clients in the application.", mailkit + "SmtpClient.cs#L221-L236"),
    beforeClaim: external("MailKit sender", "Acquire a worker or a permit in the application before reading a job.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    shareTurns: external("Application queues", "Your dispatcher selects the queue to read next.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    httpProxy: provided("MailKit HttpProxyClient", "Give the proxy client its credentials and assign it to the SMTP client.", "https://github.com/jstedfast/MailKit/blob/5.0.0/MailKit/Net/Proxy/HttpProxyClient.cs#L78-L94"),
    socksAuth: provided("MailKit Socks5Client", "Set the SMTP client’s ProxyClient to a Socks5Client with its own NetworkCredential.", mimeDocs + "P_MailKit_MailService_ProxyClient.htm"),
    customRoute: provided("MailKit stream connection", "Pass a connected stream, expected host and TLS options to Connect. MailKit handles TLS and SMTP.", mailkit + "SmtpClient.cs#L1684-L1724"),
    capacity: external("MailKit SMTP", "The application owns the set of connected clients and signals when one becomes available.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    refused: provided("MailKit SMTP", "Override the request’s recipient-refusal hook to continue. `SmtpSendResult` carries the accepted and rejected addresses.", mailkit + "SmtpSendResult.cs"),
    uncertain: open("MailKit SMTP", "The result carries a received response. A typed acceptance-unknown outcome for a disconnect after upload is unverified.", mailkit + "SmtpSendResult.cs"),
    failover: external("MailKit SMTP", "The application selects the next endpoint and opens a client connection to it.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    probe: provided("MailKit SMTP", "Call `Connect` and `Authenticate` on a client, inspect its capabilities, then disconnect.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    trace: provided("MailKit", "Pass a `ProtocolLogger` to the SMTP client to capture an exchange.", mimeDocs + "T_MailKit_ProtocolLogger.htm"),
    progress: provided("MailKit", "Supply `ITransferProgress` on the send request for byte counts during upload.", mimeDocs + "T_MailKit_ITransferProgress.htm"),
    testSender: provided("MailKit", "An application can depend on `ISmtpClient` or `IMailTransport` and supply its own test implementation.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    framework: external("MailKit SMTP", "Register the SMTP client and its settings with the application’s dependency container.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
    durable: external("Application worker", "A worker must persist and reload its pending messages before calling the SMTP client.", mimeDocs + "T_MailKit_Net_Smtp_SmtpClient.htm"),
  },
};
