import { angus205 as angus } from "./angus.mjs";
import { external, provided } from "./evidence.mjs";

const release = "https://github.com/bbottema/simple-java-mail/releases/tag/9.3.11";
const core = "https://github.com/bbottema/simple-java-mail/blob/9.3.11/modules/core-module/src/main/java/org/simplejavamail/api/";
const mailer = core + "mailer/Mailer.java";
const builder = core + "mailer/MailerGenericBuilder.java";
const email = core + "email/EmailPopulatingBuilder.java";
const sending = "https://github.com/bbottema/simple-java-mail/blob/9.3.11/modules/simple-java-mail/src/main/java/org/simplejavamail/mailer/internal/";

export default {
  id: "sjm-9", name: "Simple Java Mail", ecosystem: "Java", version: "9.3.11", release,
  transfer: angus.transfer,
  pipeline: angus.pipeline,
  evidence: {
    smtpUtf8: angus.evidence.smtpUtf8,
    dsn: provided("SJM 9 delivery options", "Request DSN through the Email builder.", email + "#L294-L331"),
    binaryMime: angus.evidence.binaryMime,
    multipart: provided("SJM 9 Email builder", "Build alternate bodies with inline images and attachments.", email + "#L706-L799"),
    dkim: provided("SJM 9 DKIM signing", "Supply the signing key, domain and selector to the Email builder.", email + "#L971-L1008"),
    smime: provided("SJM 9 S/MIME encryption", "Supply the recipient's certificate to the Email builder.", email + "#L1041-L1071"),
    reuse: provided("SJM 9 batching", "Reuse a connected transport through the optional batch module.", sending + "util/TransportRunner.java#L75-L105"),
    rate: external("Application pacing", "The caller decides when to start each send.", mailer),
    connectionLimit: provided("SJM 9 pool maximum", "The batch module limits simultaneous SMTP connections per server.", builder + "#L493-L509"),
    beforeClaim: external("Application admission", "The application secures a place before claiming a job.", mailer + "#L63-L112"),
    shareTurns: external("Application scheduling", "The application coordinates work sources sharing a Mailer.", mailer + "#L63-L112"),
    httpProxy: angus.evidence.httpProxy,
    socksAuth: provided("SJM 9 proxy bridge", "Each Mailer can authenticate to a SOCKS5 proxy through a library-managed local bridge.", builder + "#L172-L199"),
    customRoute: angus.evidence.customRoute,
    capacity: external("Application dispatcher", "The caller decides when to claim another job.", mailer),
    refused: provided("SJM 9 with Angus partial sending", "With partial sending enabled on the Session, inspect the Angus recipient failures through the Mailer exception.", sending + "SendMailClosure.java#L60-L82"),
    uncertain: external("Application receipt handling", "The SJM 9 receipt covers successful submission. The application interprets a missing final reply.", sending + "SendMailClosure.java#L55-L75"),
    failover: external("Application relay selection", "The application chooses another relay and decides when to use it.", mailer),
    probe: provided("SJM 9 connection test", "Connect with the configured credentials without submitting an email.", mailer + "#L43-L61"),
    trace: provided("SJM 9 Session debug", "Enable the provider's SMTP trace through the Mailer.", builder),
    progress: external("Application instrumentation", "Live upload counts require separate instrumentation.", sending + "util/TransportRunner.java#L50-L58"),
    testSender: provided("SJM 9 custom Mailer", "Substitute a CustomMailer when testing the send path.", builder + "#L663-L677"),
    framework: provided("SJM 9 Spring support", "Register the configured builder in Spring.", "https://github.com/bbottema/simple-java-mail/blob/9.3.11/modules/spring-module/src/main/java/org/simplejavamail/springsupport/SimpleJavaMailSpringSupport.java#L142-L173"),
    durable: external("Application queue", "The application stores the job and calls the Mailer when a worker claims it.", mailer),
    capabilities: angus.evidence.capabilities,
    tryEnvelope: angus.evidence.tryEnvelope,
    customCommand: angus.evidence.customCommand,
    requireTls: provided("SJM 9 transport strategies", "Choose SMTP_TLS for mandatory STARTTLS.", core + "mailer/config/TransportStrategy.java#L420-L460"),
    verifyIdentity: provided("SJM 9 TLS settings", "Server identity checks are on by default for TLS.", builder + "#L613-L628"),
    pinSet: angus.evidence.pinSet,
  },
};
