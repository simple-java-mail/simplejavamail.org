import { angus205 as angus } from "./angus.mjs";
import { provided, external } from "./evidence.mjs";

const springMail = "https://github.com/spring-projects/spring-framework/blob/v7.1.0/spring-context-support/src/main/java/org/springframework/mail/javamail/";
const sender = springMail + "JavaMailSenderImpl.java";
const boot = "https://github.com/spring-projects/spring-boot/blob/v4.2.0/documentation/spring-boot-docs/src/docs/antora/modules/reference/pages/io/email.adoc";
const integration = "https://docs.spring.io/spring-integration/reference/7.2/";
const adapter = { label: "Spring Integration mail adapter", url: integration + "mail.html#configuring-outbound-channel-adapters" };

const polling = "https://github.com/spring-projects/spring-integration/blob/v7.2.0/spring-integration-core/src/main/java/org/springframework/integration/endpoint/AbstractPollingEndpoint.java";

export default {
  id: "spring-mail", name: "Spring Mail", ecosystem: "Java", version: "7.1.0",
  release: "https://github.com/spring-projects/spring-framework/releases/tag/v7.1.0",
  transfer: angus.transfer,
  pipeline: {
    ...angus.pipeline,
    text: "Spring Boot 4.2.0 selects Angus 2.0.5. It sends envelope commands sequentially and waits for each BDAT reply.",
    references: [{ label: "Boot provider version", url: "https://github.com/spring-projects/spring-boot/blob/v4.2.0/platform/spring-boot-dependencies/build.gradle#L38-L47" }],
  },
  evidence: {
    requireTls: angus.evidence.requireTls,
    verifyIdentity: angus.evidence.verifyIdentity,
    pinSet: angus.evidence.pinSet,
    capabilities: provided("Spring sender Session + Angus", "Obtain the Session from JavaMailSenderImpl and open its Angus transport to query negotiated extensions.", sender + "#L148-L163", [{ label: "Angus extensions", url: angus.evidence.capabilities.source }]),
    tryEnvelope: angus.evidence.tryEnvelope,
    customCommand: provided("Spring sender Session + Angus", "Use a separate provider connection from the sender’s Session for simpleCommand and its reply.", sender + "#L148-L163", [{ label: "Angus command API", url: angus.evidence.customCommand.source }]),
    smtpUtf8: provided("Spring Boot mail properties", "Pass `mail.mime.allowutf8=true` through `spring.mail.properties`. Spring Boot 4.2.0 uses Angus 2.0.5, which negotiates SMTPUTF8.", boot, [
      { label: "Angus SMTPUTF8 handling", url: angus.evidence.smtpUtf8.source },
    ]),
    dsn: provided("Angus DSN settings through Spring", "Pass `mail.smtp.dsn.notify` and `mail.smtp.dsn.ret` through `spring.mail.properties` to request DSNs on the envelope.", angus.evidence.dsn.source),
    binaryMime: angus.evidence.binaryMime,
    multipart: provided("Spring MimeMessageHelper", "Create a multipart message, set its plain and HTML alternatives, then add the inline image and attachment.", springMail + "MimeMessageHelper.java#L52-L79"),
    dkim: external("Spring JavaMailSender", "The sender submits the MIME message through Jakarta Mail. Supply a DKIM signer before handing it to the transport.", sender + "#L401-L414"),
    smime: external("Spring MimeMessageHelper", "Use a separate S/MIME library to encrypt the content with the recipient’s certificate.", springMail + "MimeMessageHelper.java"),
    reuse: provided("Spring JavaMailSenderImpl", "Pass several messages in one `send` call. Spring reuses the authenticated transport within that batch and closes it at the end of the call.", sender + "#L367-L426"),
    rate: provided("Spring Integration rate limiter advice", "Attach `RateLimiterRequestHandlerAdvice` to the mail adapter. Configure how many sends can start per period using its Resilience4j limiter.", integration + "handler-advice/classes.html#rate-limiter-advice", [adapter]),
    connectionLimit: external("Spring batch sending", "A batch reuses one connection. Limit concurrent calls in the application or add a pool.", sender + "#L367-L426"),
    beforeClaim: provided("Spring Integration poller", "Use a bounded executor. Fetch the job and send the email synchronously in the same worker task.", polling + "#L336-L351", [
      { label: "Receive and handle", url: polling + "#L443-L478" }, adapter,
    ]),
    shareTurns: provided("Polling endpoints", "Give both endpoints the same bounded executor and poll one message per task. The executor schedules their turns.", "https://github.com/spring-projects/spring-integration/blob/v7.2.0/spring-integration-core/src/main/java/org/springframework/integration/config/ConsumerEndpointFactoryBean.java#L394-L405", [
      { label: "Executor queue", url: "https://github.com/spring-projects/spring-framework/blob/v7.1.0/spring-context/src/main/java/org/springframework/scheduling/concurrent/ThreadPoolTaskExecutor.java#L317-L331" },
    ]),
    httpProxy: angus.evidence.httpProxy,
    socksAuth: angus.evidence.socksAuth,
    customRoute: provided("Spring mail Session", "Pass a Session with an Angus socket factory. Angus can upgrade the connection with STARTTLS.", sender + "#L113-L163", [
      { label: "Provider factory", url: angus.evidence.customRoute.source },
    ]),
    capacity: external("Spring JavaMailSenderImpl", "The sender manages a transport per batch. A dispatcher that owns multiple workers signals when it has capacity for another job.", sender + "#L367-L426"),
    refused: provided("Angus partial sending through Spring", "Enable `mail.smtp.sendpartial` on the underlying Session. The failed-message map on `MailSendException` retains Angus’s recipient details.", sender + "#L413-L440", [
      { label: "Angus partial send settings", url: angus.evidence.refused.source },
    ]),
    uncertain: external("Spring MailSendException", "Spring retains the provider failure for each message. The application has to account for a missing final reply when deciding whether to resend.", sender + "#L413-L440"),
    failover: provided("Spring Integration channel failover", "Wire mail adapters for the two relays to an ordered `DirectChannel`. Use a failover predicate to limit the fallback to failures your application can safely retry.", integration + "channel/configuration.html#channelWithFixedOrderSequenceFailover", [adapter]),
    probe: provided("Spring JavaMailSenderImpl", "Call `testConnection()` on the configured sender. It opens and closes an authenticated connection without sending a message.", sender + "#L340-L354"),
    trace: provided("Spring Boot mail properties", "Pass `mail.debug=true` through `spring.mail.properties` to enable the underlying Session trace.", boot),
    progress: external("Spring JavaMailSenderImpl", "The send delegates upload to the transport. Live byte counts need separate instrumentation.", sender + "#L401-L418"),
    testSender: provided("Spring JavaMailSender", "Inject a test double that implements `JavaMailSender` so the application can exercise its send path without SMTP.", springMail + "JavaMailSender.java#L35-L59"),
    framework: provided("Spring Boot mail starter", "With the mail starter and `spring.mail.host` configured, Boot supplies a `JavaMailSender` the application can inject.", boot),
    durable: provided("Spring Integration persistent queue", "A JDBC-backed `QueueChannel` stores a serializable payload such as `SimpleMailMessage`. A polling outbound mail adapter sends the queued messages.", integration + "channel/configuration.html#persistent-queuechannel-configuration", [adapter]),
  },
};
