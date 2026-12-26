import { provided, external, open, dataOnly } from "./evidence.mjs";

const smtp = "https://github.com/ruby/net-smtp/blob/v0.5.2/lib/net/smtp.rb";
const mail = "https://github.com/mikel/mail/blob/2.9.1/";
const rails = "https://github.com/rails/rails/blob/v8.1.4.1/actionmailer/lib/action_mailer/";
const solidQueue = "https://github.com/rails/solid_queue/tree/v1.7.2";

const queueSource = "https://github.com/rails/solid_queue/blob/v1.7.2/";

export default {
  id: "ruby",
  name: "Mail + Rails Action Mailer",
  shortName: "Mail + Rails",
  ecosystem: "Ruby",
  version: "2.9.1 / 8.1.4.1",
  release: "https://rubygems.org/gems/actionmailer/versions/8.1.4.1",
  headline: "A dispatch notice outlives the web request",
  situations: [
    {
      title: "The warehouse needs the notice after a restart",
      text: "Rails queues the mailer action and its arguments with `deliver_later`. Configure a persistent Active Job backend such as Solid Queue. An SJM worker can likewise compose the notice from a saved job, or send finalized EML with a separately stored envelope.",
      links: [
        { label: "Rails job handoff", url: rails + "message_delivery.rb#L81-L106" },
        { label: "Solid Queue persistence", url: solidQueue },
        { label: "SJM worker inputs", url: "/integration-toolbox.html#section-choose-job-input" },
      ],
    },
    {
      title: "One of the three warehouse addresses is refused",
      text: "Ruby’s standard SMTP send stops at the refusal, before sending the notice body to anyone. SJM can continue with the accepted recipients when you enable partial sending. Its receipt gives the dispatcher the individual outcomes.",
      links: [
        { label: "Ruby recipient exchange", url: smtp + "#L909-L931" },
        { label: "SJM partial submission", url: "/analyzing-send-results.html#section-partial-send" },
      ],
    },
  ],
  transfer: dataOnly,
  pipeline: {
    status: "external",
    text: "net-smtp 0.5.2 writes each MAIL FROM and RCPT TO command and reads its reply before issuing the next. The send path stays sequential when the relay advertises PIPELINING.",
    source: smtp + "#L1001-L1010",
  },
  evidence: {
    requireTls: provided("Mail SMTP delivery settings", "Use implicit TLS or enable_starttls: :always to require an upgrade for this delivery method.", mail + "lib/mail/network/delivery_methods/smtp.rb#L124-L176"),
    verifyIdentity: provided("Mail + net-smtp", "Mail uses Net::SMTP.default_ssl_context. Its OpenSSL defaults verify the peer, and net-smtp sets the expected hostname before the handshake.", mail + "lib/mail/network/delivery_methods/smtp.rb#L186-L199", [{ label: "net-smtp TLS peer name", url: smtp + "#L695-L709" }, { label: "Ruby OpenSSL defaults", url: "https://github.com/ruby/openssl/blob/v3.3.2/lib/openssl/ssl.rb#L21-L29" }]),
    pinSet: external("Application TLS configuration", "Mail exposes OpenSSL verification and CA settings. A rotating set of public-key hashes requires additional verifier code.", mail + "lib/mail/network/delivery_methods/smtp.rb#L186-L199"),
    capabilities: provided("Ruby net-smtp", "On a started Net::SMTP session, capabilities and capable? expose what the relay advertised.", smtp + "#L289-L305"),
    tryEnvelope: provided("Ruby net-smtp", "Use mailfrom, rcptto and rset on a Net::SMTP connection. Handle each refusal before moving to the next address.", smtp + "#L888-L931"),
    customCommand: provided("Ruby net-smtp", "get_response sends one SMTP command line and returns the parsed server response.", smtp + "#L982-L996"),
    smtpUtf8: provided("net-smtp 0.5.2", "The SMTP client inspects the envelope addresses and adds SMTPUTF8 to MAIL FROM when an international address needs it and the relay advertises support.", smtp + "#L791-L798"),
    dsn: provided("net-smtp envelope API", "Use the lower-level client with an encoded Mail message. After checking the DSN capability, pass a `Net::SMTP::Address` with NOTIFY options for each recipient.", smtp + "#L753-L782"),
    binaryMime: external("net-smtp DATA transport", "The SMTP client sends the encoded message with DATA. Binary attachments need a MIME transfer encoding on this path.", smtp + "#L955-L979"),
    multipart: provided("Action Mailer + Mail", "Render text and HTML templates for the same notice. Add the logo with `attachments.inline` and the PDF with `attachments`.", "https://guides.rubyonrails.org/action_mailer_basics.html#making-inline-attachments"),
    dkim: external("Separate DKIM gem", "Sign the outgoing message with a separate DKIM library or configure signing on the relay.", "https://rubygems.org/gems/dkim"),
    smime: external("Ruby OpenSSL", "Application code can encrypt content for the recipient certificate with PKCS7 and package the resulting S/MIME message for delivery.", "https://docs.ruby-lang.org/en/master/OpenSSL/PKCS7.html"),
    reuse: provided("Mail SMTPConnection", "Pass an already authenticated Net::SMTP session to the smtp_connection delivery method and reuse it across sends. The application owns the session.", mail + "lib/mail/network/delivery_methods/smtp_connection.rb"),
    rate: external("Action Mailer SMTP adapter", "Set a messages-per-period policy in the dispatcher or relay. The standard adapter’s settings cover the connection and authentication.", mail + "lib/mail/network/delivery_methods/smtp.rb#L83-L112"),
    connectionLimit: external("Mail SMTPConnection", "The application supplies the open session. Solid Queue limits jobs independently of the number of open SMTP connections.", mail + "lib/mail/network/delivery_methods/smtp_connection.rb#L7-L45"),
    beforeClaim: provided("Solid Queue worker", "With `deliver_later`, a worker limits database claims to available threads or fibers before the mailer action runs.", queueSource + "lib/solid_queue/worker.rb#L35-L49", [
      { label: "Action Mailer", url: rails + "message_delivery.rb#L81-L106" },
    ]),
    shareTurns: provided("Solid Queue priority", "Let one worker poll several queues in a chosen order. A constantly busy first queue can delay later ones.", queueSource + "README.md#L310-L318"),
    httpProxy: external("net-smtp connection", "The SMTP client opens a TCP socket. An HTTP tunnel needs separate setup.", smtp + "#L656-L685"),
    socksAuth: external("net-smtp connection", "The SMTP adapter leaves SOCKS5 authentication to the application.", smtp + "#L656-L685"),
    customRoute: external("Mail SMTPConnection", "Mail accepts an existing SMTP session. The underlying net-smtp socket factory is private.", mail + "lib/mail/network/delivery_methods/smtp_connection.rb#L7-L45", [
      { label: "Socket creation", url: smtp + "#L656-L685" },
    ]),
    capacity: external("Mail SMTPConnection", "The adapter accepts a session supplied by the caller. A worker that manages a pool must signal when it returns a session.", mail + "lib/mail/network/delivery_methods/smtp_connection.rb"),
    refused: external("net-smtp recipient exchange", "The standard send checks each RCPT reply and stops at the first refusal, before DATA. Continuing for a subset requires a different submission loop.", smtp + "#L909-L931"),
    uncertain: open("net-smtp final reply", "The DATA operation flushes the body and reads the final response. A typed acceptance-unknown outcome for a disconnect during that read is unverified.", smtp + "#L955-L979"),
    failover: external("Mail SMTP adapter", "The adapter opens a session to its configured host. The application or its relay infrastructure chooses a backup endpoint.", mail + "lib/mail/network/delivery_methods/smtp.rb#L150-L181"),
    probe: provided("net-smtp session", "Start a TLS-configured Net::SMTP session with the credentials, then finish it. This exercises the login without submitting a message.", smtp + "#L594-L645"),
    trace: provided("net-smtp debug output", "Set debug_output before starting the session to trace the SMTP conversation. The trace can include credentials and message content.", smtp + "#L432-L450"),
    progress: open("net-smtp DATA writer", "The stream API lets callers supply the content. A live upload byte counter for an ordinary Action Mailer send is unverified.", smtp + "#L932-L979"),
    testSender: provided("Action Mailer delivery methods", "Use Rails’s test delivery method to collect messages in memory, or register a custom method with add_delivery_method.", rails + "delivery_methods.rb#L19-L55"),
    framework: provided("Rails Action Mailer", "Configure the mailer in Rails. Action Mailer supplies each outgoing Mail message with the configured delivery class and settings.", rails + "delivery_methods.rb#L57-L74"),
    durable: provided("Active Job + Solid Queue", "Action Mailer hands deliver_later to Active Job. With the database-backed Solid Queue adapter configured, queued jobs survive a web-process restart.", solidQueue),
  },
};
