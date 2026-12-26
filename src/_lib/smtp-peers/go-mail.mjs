import { provided, external, open, dataOnly } from "./evidence.mjs";

const source = "https://github.com/wneessen/go-mail/blob/v0.8.2/";
const api = "https://pkg.go.dev/github.com/wneessen/go-mail@v0.8.2";
const recipientHandling = source + "client.go#L1753-L1776";
const finalReply = source + "client.go#L1790-L1815";

export default {
  id: "go-mail", name: "go-mail", shortName: "go-mail", ecosystem: "Go", version: "0.8.2",
  release: "https://github.com/wneessen/go-mail/releases/tag/v0.8.2",
  transfer: dataOnly,
  pipeline: { status: "external", text: "The SMTP client waits for the reply to each MAIL and RCPT command before issuing the next. The send path uses sequential envelope commands.", source: source + "smtp/smtp.go#L223-L246" },
  headline: "A quotation for the buyer and the warehouse",
  situations: [
    {
      title: "The warehouse address is refused",
      text: "go-mail tries the envelope recipients and reports the refused addresses. A refusal resets the transaction before the quotation is uploaded, so the buyer is still waiting too. With partial sending enabled, SJM can submit the buyer’s copy and record the refusal for the warehouse.",
      links: [
        { label: "go-mail recipient handling", url: recipientHandling },
        { label: "SJM partial submission", url: "/analyzing-send-results.html#section-partial-send" },
      ],
    },
    {
      title: "The relay accepts the quotation, then the reset fails",
      text: "go-mail saves the relay’s final reply and marks the message as delivered before resetting the session. A reset error can therefore accompany a confirmed submission. SJM likewise preserves the acceptance receipt when cleanup fails. Both give the dispatcher a reason to leave that quotation out of the retry queue.",
      links: [
        { label: "go-mail confirmation and reset", url: finalReply },
        { label: "SJM submission receipts", url: "/analyzing-send-results.html#section-get-receipt" },
      ],
    },
  ],
  evidence: {
    requireTls: provided("go-mail TLS policy", "Use TLSMandatory with the SMTP client. It is also the default policy in this release.", source + "client.go#L31-L44"),
    verifyIdentity: provided("Go TLS client", "The default tls.Config supplies the relay’s ServerName and leaves Go’s normal trust and hostname verification enabled.", source + "client.go#L308-L325", [{ label: "Go TLS verification", url: "https://pkg.go.dev/crypto/tls#Config" }]),
    pinSet: external("Application tls.Config", "WithTLSConfig accepts a custom Go TLS policy. An application can add VerifyConnection to check its own set of SPKI hashes.", source + "client.go#L524-L541", [{ label: "Go TLS callbacks", url: "https://pkg.go.dev/crypto/tls#Config" }]),
    capabilities: provided("go-mail smtp.Client", "Call DialToSMTPClientWithContext to obtain the connected client. Extension looks up an advertised capability and its parameter.", source + "smtp/smtp.go#L586-L605"),
    tryEnvelope: provided("go-mail smtp.Client", "Mail, Rcpt and Reset let a caller collect the relay’s responses without opening a DATA writer.", source + "smtp/smtp.go#L404-L455", [{ label: "Reset", url: source + "smtp/smtp.go#L605-L615" }]),
    customCommand: provided("go-mail text protocol connection", "The SMTP client exports Text for extensions. Use its textproto command and response methods on that connection.", source + "smtp/smtp.go#L46-L56", [{ label: "Go text protocol commands", url: "https://pkg.go.dev/net/textproto#Conn.Cmd" }]),
    smtpUtf8: provided("go-mail SMTP client", "The SMTP client adds `SMTPUTF8` to MAIL FROM when the relay advertises support, unless explicitly disabled.", source + "smtp/smtp.go#L395-L425"),
    dsn: provided("go-mail DSN options", "`WithDSN` requests notifications. Set RET for the envelope and NOTIFY for the recipients when the relay advertises DSN.", api + "#WithDSN"),
    binaryMime: external("go-mail SMTP DATA", "The transport opens a DATA writer. Encode a binary attachment for MIME delivery. Sending binary MIME over BDAT requires another transport.", source + "smtp/smtp.go#L487-L512"),
    multipart: provided("go-mail Msg", "Build the plain body with `SetBodyString`, add HTML with `AddAlternativeString`, then use `EmbedReader` and `AttachReader` for the image and file.", api + "#Msg"),
    dkim: provided("go-mail DKIM signer", "`NewDKIMSigner` takes the domain, selector and private key. Set the signer on one message or on the client.", api + "#NewDKIMSigner"),
    smime: external("go-mail S/MIME signing", "The built-in S/MIME implementation signs with RSA or ECDSA. Encrypting the message for a recipient certificate requires a separate CMS encryption step.", source + "smime.go#L25-L39"),
    reuse: provided("go-mail Client", "Dial and authenticate once, then call `Send` repeatedly on that client. It serializes sends on the reused session.", source + "client.go#L1433-L1457"),
    rate: external("Application sender", "The client sends the supplied batch in a loop. A worker can take a rate-limiter token before each message.", source + "client.go#L1488-L1504"),
    connectionLimit: external("go-mail client", "One client serializes sends on its connection. The caller limits the number of clients.", source + "client.go#L1433-L1474"),
    beforeClaim: external("go-mail Send", "Arrange a worker before claiming a job. Send receives the messages after preparation.", source + "client.go#L1449-L1475"),
    shareTurns: external("go-mail Send", "The caller selects jobs from its queues and passes messages to the client.", api + "#Client.Send"),
    httpProxy: external("go-mail dialer", "A custom dialer must establish the HTTP tunnel.", source + "client.go#L775-L795"),
    socksAuth: external("go-mail dialer", "A custom dialer can negotiate SOCKS5 on behalf of the application.", source + "client.go#L775-L795"),
    customRoute: provided("go-mail dial hook", "Use `WithDialContextFunc` to supply a connection and let the client negotiate STARTTLS.", source + "client.go#L1215-L1297", [
      { label: "TLS upgrade", url: source + "client.go#L1900-L1921" },
    ]),
    capacity: external("Application worker", "`Send` serializes access to a client. A dispatcher that owns several clients can signal when one is available.", source + "client.go#L1449-L1457"),
    refused: external("go-mail recipient handling", "The client records RCPT failures, issues RSET and skips DATA for the whole envelope. The application can start a separate submission for the remaining recipients.", recipientHandling),
    uncertain: external("go-mail SendError", "A missing final 250 surfaces as `ErrSMTPDataClose`. The caller must reconcile whether the relay queued the message before its reply was lost.", finalReply),
    failover: external("go-mail Client", "The configured client can try a fallback port on the same host. The application selects another relay and owns that retry decision.", source + "client.go#L1855-L1871"),
    probe: provided("go-mail Client", "With authentication configured, `DialWithContext` opens the session and authenticates. Call `Close` after the check.", source + "client.go#L1172-L1207"),
    trace: provided("go-mail debug logger", "`WithDebugLog` enables an SMTP trace. `WithLogger` selects its destination, and authentication data is redacted by default.", api + "#WithDebugLog"),
    progress: open("go-mail DATA writer", "`Msg.WriteTo` returns the serialized byte count. A built-in callback reporting SMTP upload bytes while the send runs is unverified.", source + "client.go#L1785-L1808"),
    testSender: provided("go-mail test dialer", "`WithDialContextFunc` can substitute an in-memory connection that returns scripted SMTP replies. The project exercises its real client this way.", source + "client_test.go#L4747-L4766"),
    framework: external("Application configuration", "Construct a client with `NewClient(host, options...)` and pass it to the services that send mail. The application wires its settings and lifetime.", api + "#NewClient"),
    durable: external("Application queue", "`Send` takes messages for the open connection. A persistent job store and a worker must save and reload pending quotations across restarts.", api + "#Client.Send"),
  },
};
