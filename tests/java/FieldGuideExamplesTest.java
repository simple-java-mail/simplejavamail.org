import org.simplejavamail.api.SimpleJavaMail;
import org.simplejavamail.api.email.ApprovedSigners;
import org.simplejavamail.api.email.Email;
import org.simplejavamail.api.email.SmtpDeliveryEnvelope;
import org.simplejavamail.api.email.ProtectionCheck;
import org.simplejavamail.api.email.ProtectionOutcome;
import org.simplejavamail.api.mailer.MailRecipientDisposition;
import org.simplejavamail.api.mailer.MailRecipientResult;
import org.simplejavamail.api.mailer.MailRetryDisposition;
import org.simplejavamail.api.mailer.MailSubmissionReceipt;
import org.simplejavamail.api.mailer.MailSubmissionStatus;
import org.simplejavamail.api.mailer.Mailer;
import org.simplejavamail.api.mailer.SmtpCapabilities;
import org.simplejavamail.api.mailer.SmtpConnectionReport;
import org.simplejavamail.api.mailer.SmtpProbe;
import org.simplejavamail.api.mailer.SmtpRecipientProbeReport;
import org.simplejavamail.api.mailer.SmtpServerResponse;
import org.simplejavamail.api.mailer.config.AsyncExecutionConfig;
import org.simplejavamail.api.mailer.config.ConnectionPoolConfig;
import org.simplejavamail.config.ConfigLoader;
import org.simplejavamail.mailer.internal.MailSubmissionReceiptImpl;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.AbstractExecutorService;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Offline checks of the example's decisions and shutdown ordering; no SMTP. */
public final class FieldGuideExamplesTest {
    public static void main(String[] args) throws Exception {
        MailRecipientResult accepted = recipient("accepted@example.test", MailRecipientDisposition.ACCEPTED);
        MailRecipientResult unsent = recipient("later@example.test", MailRecipientDisposition.VALID_UNSENT);
        MailRecipientResult invalid = recipient("invalid@example.test", MailRecipientDisposition.INVALID);
        MailSubmissionReceipt partial = receipt(MailSubmissionStatus.PARTIALLY_ACCEPTED,
            MailRetryDisposition.SAFE_TO_RETRY_UNACCEPTED, Arrays.asList(accepted, unsent, invalid));
        check(FieldGuideExamples.recipientsSafeToRetry(partial).equals(Collections.singletonList(unsent)),
            "Only known eligible recipients belong in a retry");
        MailSubmissionReceipt rejected = receipt(MailSubmissionStatus.REJECTED,
            MailRetryDisposition.SAFE_TO_RETRY_ALL, Collections.singletonList(unsent));
        check(FieldGuideExamples.recipientsSafeToRetry(rejected).equals(Collections.singletonList(unsent)),
            "Known unsubmitted envelope can supply retry candidates");
        for (MailRetryDisposition disposition : Arrays.asList(MailRetryDisposition.DUPLICATE_RISK,
                MailRetryDisposition.CALLER_POLICY_REQUIRED, MailRetryDisposition.DO_NOT_RETRY)) {
            check(FieldGuideExamples.recipientsSafeToRetry(receipt(MailSubmissionStatus.UNKNOWN,
                disposition, Collections.singletonList(unsent))).isEmpty(),
                "Unsafe or insufficient advice must not supply automatic retry candidates");
        }
        verifyShutdown(true);
        verifyShutdown(false);
        verifyCapabilities();
        verifyReplacement(true, true, "returns@example.test", List.of("reader@example.test"), true);
        verifyReplacement(true, true, "returns@example.test", List.of("reader@example.test"), false, "qa@example.test");
        verifyReplacement(false, false, null, List.of("reader@example.test"), false);
        verifyReplacement(true, false, "returns@example.test", List.of("reader@example.test"), false);
        verifyReplacement(true, true, "returns@example.test", List.of("qa@example.test"), false);
        verifyReplacement(true, true, "returns@example.test", List.of("reader@example.test", "archive@example.test"), false);
        verifyReplacement(true, true, "other@example.test", List.of("reader@example.test"), false);
        verifyUnsignedPartnerDocumentIsHeld();
        verifyInvoiceClaims();
        System.out.println("PASS: recipient decisions, shutdown order, SMTPUTF8, replacement credentials, "
            + "unsigned partner document and invoice claims through both dispatch paths. No SMTP.");
    }

    private static void verifyInvoiceClaims() throws Exception {
        SimpleJavaMail mail = SimpleJavaMail.withConfig(ConfigLoader.builder().load());
        Object claim = new Object();
        var tracked = new CompletableFuture<Object>();
        var claims = new AtomicInteger();
        var dispatcher = FieldGuideExamples.invoiceDispatcher(
            () -> claims.getAndIncrement() == 0 ? Optional.of(claim) : Optional.empty(),
            job -> mail.emailBuilder().startingBlank().fixingMessageId("<attempt@billing.example.test>")
                .from("billing@example.test").to("buyer@example.test")
                .withPlainText("Invoice").buildEmail(),
            (job, send) -> send.getOutcome().thenAccept(result -> tracked.complete(job)),
            (job, failure) -> tracked.completeExceptionally(failure));
        try (Mailer mailer = mail.mailerBuilder().withTransportModeLoggingOnly(true)
                 .withAsyncExecutionConfig(AsyncExecutionConfig.builder().withQueueCapacity(0).build()).buildMailer();
             var invoices = FieldGuideExamples.registerInvoicesPaused(mailer, dispatcher)) {
            invoices.wakeUp();
            check(claims.get() == 0, "A new job waits while the registration is paused");
            invoices.resume();
            check(tracked.get(15, TimeUnit.SECONDS) == claim, "The callback handed off the same claim");
        }

        var held = new ArrayList<Object>();
        var failing = FieldGuideExamples.invoiceDispatcher(() -> Optional.of(claim),
            job -> { throw new IllegalStateException("Cannot sign"); },
            (job, send) -> { throw new AssertionError("A failed preparation cannot be sent"); },
            (job, failure) -> held.add(job));
        try (Mailer mailer = mail.mailerBuilder().withSMTPServer("localhost", 1)
                .withConnectionPoolConfig(ConnectionPoolConfig.builder().withCoreSize(0).withMaxSize(1).build())
                .withAsyncExecutionConfig(AsyncExecutionConfig.builder().withThreadPoolSize(1).withQueueCapacity(0).build())
                .buildMailer()) {
            try (var occupied = mailer.async().sendReservation().reserveIfAvailable().orElseThrow()) {
                FieldGuideExamples.runScheduledTurn(mailer, failing);
                check(held.isEmpty(), "A busy scheduled turn left the job in storage");
            }
            FieldGuideExamples.runScheduledTurn(mailer, failing);
            check(held.size() == 1 && held.get(0) == claim, "Signing failure retained the claim for review");
            check(mailer.getAsyncQueueSnapshot().orElseThrow().getReservedCount() == 0, "Unused place returned");
        }
    }

    private static void verifyUnsignedPartnerDocumentIsHeld() {
        SimpleJavaMail mail = SimpleJavaMail.withConfig(ConfigLoader.builder().load());
        Email source = mail.emailBuilder().startingBlank().from("sender@example.test").to("reader@example.test")
            .withPlainText("An ordinary unsigned document")
            .withAttachment("partner-order.txt", new byte[] {1, 2, 3}, "application/octet-stream").buildEmail();
        Email received = mail.converter().fromEml(mail.converter().fromEmail(source).toEmlBytes()).toEmail();
        ApprovedSigners expected = ApprovedSigners.builder()
            .addOpenPgpSigningKeyFingerprint("0123456789ABCDEF0123456789ABCDEF01234567").build();
        AtomicInteger processed = new AtomicInteger();
        List<ProtectionCheck> held = new ArrayList<>();
        int inputProblems = received.getProblems().size();
        ProtectionCheck decision = FieldGuideExamples.processPartnerDocument(received, 0, expected,
            bytes -> processed.incrementAndGet(), held::add);
        check(decision.getOutcome() == ProtectionOutcome.NOT_SATISFIED, "Known unsigned unencrypted content fails the document requirements");
        check(processed.get() == 0 && held.size() == 1 && held.get(0) == decision,
            "The application holds the returned decision without processing the document");
        check(received.getProblems().size() == inputProblems, "Checking requirements does not add input-processing Problems");
    }

    private static SmtpConnectionReport connectionReport(boolean authenticated, SmtpCapabilities capabilities) {
        return SmtpConnectionReport.builder().host("localhost").port(587).protocol("smtp")
            .startedAt(Instant.EPOCH).completedAt(Instant.EPOCH).supported(true).connected(true)
            .authenticationRequested(true).authenticated(authenticated).beforeTls(capabilities)
            .warnings(Collections.emptyList()).build();
    }

    private static void verifyCapabilities() {
        check(FieldGuideExamples.advertisesSmtpUtf8(connectionReport(true, null)).isEmpty(),
            "Missing capability snapshot is unknown, not false");
        check(!FieldGuideExamples.advertisesSmtpUtf8(connectionReport(true,
            new SmtpCapabilities(Collections.emptyMap()))).orElseThrow(), "Known absence is false");
        check(FieldGuideExamples.advertisesSmtpUtf8(connectionReport(true, new SmtpCapabilities(
            Collections.singletonMap("SMTPUTF8", Collections.singletonList(""))))).orElseThrow(),
            "Known advertisement is true");
    }

    private static void verifyReplacement(boolean authenticated, boolean accepted, String sender,
            List<String> tested, boolean shouldResume) {
        verifyReplacement(authenticated, accepted, sender, tested, shouldResume, "reader@example.test");
    }

    private static void verifyReplacement(boolean authenticated, boolean accepted, String sender,
            List<String> tested, boolean shouldResume, String destination) {
        Email sample = SimpleJavaMail.withConfig(ConfigLoader.builder().load()).emailBuilder()
            .startingBlank().from("orders@example.test").withBounceTo("returns@example.test").to("reader@example.test").buildEmail();
        var ok = new SmtpServerResponse(250, "250 OK");
        var answers = new ArrayList<SmtpRecipientProbeReport.RecipientResult>();
        for (String address : tested) {
            answers.add(new SmtpRecipientProbeReport.RecipientResult(address, authenticated,
                    !authenticated ? null : accepted ? ok : new SmtpServerResponse(550, "550 refused")));
        }
        var result = SmtpRecipientProbeReport.builder().connectionReport(connectionReport(authenticated, null))
            .envelopeSender(sender).senderResponse(authenticated ? ok : null).resetResponse(authenticated ? ok : null)
            .recipientResults(answers)
            .build();
        var calls = new ArrayList<String>();
        SmtpProbe.Sync probe = (SmtpProbe.Sync) Proxy.newProxyInstance(SmtpProbe.Sync.class.getClassLoader(),
            new Class<?>[] { SmtpProbe.Sync.class }, (proxy, method, arguments) -> {
                calls.add(method.getName());
                if (method.getName().equals("withAuthentication")) return proxy;
                check(arguments[0] == sample, "Use only the customer's approved sample");
                return result;
            });
        Mailer.Sync sync = (Mailer.Sync) Proxy.newProxyInstance(Mailer.Sync.class.getClassLoader(),
            new Class<?>[] { Mailer.Sync.class }, (proxy, method, arguments) -> {
                check(method.getName().equals("probe"), "Use a fresh probe");
                return probe;
            });
        Mailer mailer = (Mailer) Proxy.newProxyInstance(Mailer.class.getClassLoader(),
            new Class<?>[] { Mailer.class }, (proxy, method, arguments) -> {
                if (method.getName().equals("previewDeliveryEnvelope")) {
                    calls.add(method.getName());
                    check(arguments[0] == sample, "Preview the approved sample");
                    return SmtpDeliveryEnvelope.builder().withSender("returns@example.test")
                            .withRecipients(List.of(new org.simplejavamail.api.email.Recipient(null, destination, null, null))).build();
                }
                check(method.getName().equals("sync"), "Probe example must not send mail");
                return sync;
            });
        boolean refused = false;
        try {
            FieldGuideExamples.verifyReplacement(mailer, sample);
        } catch (IllegalStateException expected) {
            refused = true;
        }
        var expectedCalls = destination.equals("reader@example.test")
                ? List.of("previewDeliveryEnvelope", "withAuthentication", "recipients") : List.of("previewDeliveryEnvelope");
        check(calls.equals(expectedCalls), "Only probe after checking the preview");
        check(refused != shouldResume, "Check the approved sender and recipients before resuming the route");
    }

    private static void verifyShutdown(boolean callbacksFinished) throws Exception {
        List<String> order = new ArrayList<>();
        Mailer mailer = (Mailer) Proxy.newProxyInstance(Mailer.class.getClassLoader(), new Class<?>[] { Mailer.class },
            (proxy, method, args) -> {
                if (!method.getName().equals("close")) throw new AssertionError("Unexpected Mailer method: " + method);
                order.add("close");
                return null;
            });
        AbstractExecutorService executor = new AbstractExecutorService() {
            public void shutdown() { order.add("shutdown"); }
            public List<Runnable> shutdownNow() { throw new AssertionError("Callbacks must not be discarded"); }
            public boolean isShutdown() { return order.contains("shutdown"); }
            public boolean isTerminated() { return callbacksFinished; }
            public boolean awaitTermination(long timeout, TimeUnit unit) {
                check(timeout == 30 && unit == TimeUnit.SECONDS, "Explicit callback timeout");
                order.add("await");
                return callbacksFinished;
            }
            public void execute(Runnable command) { throw new AssertionError("No new callback work"); }
        };
        boolean pendingReported = false;
        try {
            FieldGuideExamples.stopSending(() -> order.add("stop-dispatch"), mailer, executor);
        } catch (IllegalStateException expected) {
            pendingReported = true;
        }
        check(pendingReported != callbacksFinished, "Pending callbacks must be reported, not silently lost");
        check(order.equals(Arrays.asList("stop-dispatch", "close", "shutdown", "await")), "Shutdown order");
    }

    private static MailRecipientResult recipient(String address, MailRecipientDisposition disposition) {
        return new MailRecipientResult(address, address, disposition, null, null);
    }
    private static MailSubmissionReceipt receipt(MailSubmissionStatus status, MailRetryDisposition retry,
            List<MailRecipientResult> recipients) {
        // Test-only assembly: the downloadable application example consumes the public read interface.
        return MailSubmissionReceiptImpl.builder().submittedAt(Instant.EPOCH).status(status)
                .recipientResults(recipients).retryDisposition(retry).build();
    }
    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
