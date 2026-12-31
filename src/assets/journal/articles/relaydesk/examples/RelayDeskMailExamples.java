import org.simplejavamail.api.mailer.config.AsyncExecutionConfig;
import org.simplejavamail.api.mailer.config.ConnectionPoolConfig;
import org.simplejavamail.api.mailer.config.SendingLimitsConfig;
import org.simplejavamail.api.mailer.config.TlsConfig;
import org.simplejavamail.api.mailer.MailSendHandlers;
import org.simplejavamail.api.SimpleJavaMail;
import org.simplejavamail.api.email.Email;
import org.simplejavamail.api.email.EmailPopulatingBuilder;
import org.simplejavamail.api.email.config.DeliveryStatusNotification;
import org.simplejavamail.api.email.config.OpenPgpEncryptionConfig;
import org.simplejavamail.api.email.config.OpenPgpSigningConfig;
import org.simplejavamail.api.integration.MailJobPreparer;
import org.simplejavamail.api.mailer.AdmissionGrant;
import org.simplejavamail.api.email.Recipient;
import org.simplejavamail.api.mailer.SmtpRecipientProbeReport;
import org.simplejavamail.api.mailer.SmtpServerResponse;
import org.simplejavamail.api.mailer.MailRecipientResult;
import org.simplejavamail.api.mailer.MailRetryDisposition;
import org.simplejavamail.api.mailer.MailSendResultObserver;
import org.simplejavamail.api.mailer.MailSendOutcome;
import org.simplejavamail.api.mailer.Mailer;
import org.simplejavamail.api.mailer.MailSubmissionReceipt;
import org.simplejavamail.api.mailer.MailSubmission;
import org.simplejavamail.api.mailer.PullResult;
import org.simplejavamail.api.mailer.SmtpConnectionReport;
import org.simplejavamail.api.mailer.config.TransportStrategy;

import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executor;
import java.util.function.BiConsumer;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * Small application helpers from the fictional RelayDesk case study.
 * The pooled route uses the batch module. Protected replies also use OpenPGP.
 * See README.md for the surrounding application responsibilities and limitations.
 */
public final class RelayDeskMailExamples {
    private RelayDeskMailExamples() {
    }

    // All arguments come from approved configuration, never directly from a request.
    // Shared factory connection declarations must agree with these per-route choices.
    // Reuse the result and close it when its route is safely retired.
    // Rate values are this backend instance's share; the group joins Mailers in one factory.
    public static Mailer createMailer(SimpleJavaMail mail, UUID clusterKey,
            String smtpHost, String username, String password,
            int maxConnectionsPerRelay, int asyncWorkersPerMailer,
            int waitingOperationsPerMailer,
            String sendingRateGroup, int recipientsPerPeriod, Duration sendingRatePeriod,
            MailSendResultObserver observer, Executor observerWorkers) {
        return mail.mailerBuilder()
            .withSMTPServer(smtpHost, 587, username, password)
            .withTransportStrategy(TransportStrategy.SMTP_TLS)
            .withTlsConfig(TlsConfig.builder()
                .trustingAllHosts(false)
                .trustingSSLHosts() // clear any host-specific trust exceptions
                .verifyingServerIdentity(true)
                .build())
            .withConnectionPoolConfig(ConnectionPoolConfig.builder()
                .withClusterKey(clusterKey)
                .withCoreSize(0) // no need to stay connected while quiet
                .withMaxSize(maxConnectionsPerRelay) // within Kestrel's connection allocation
                .withExpireAfter(Duration.ofSeconds(30)) // retire idle connections
                .withClaimTimeout(Duration.ofSeconds(2)) // don't wait forever for a pool
                .build())
            .withMailSendTimeout(Duration.ofSeconds(20)) // bound each send attempt
            .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
                .withThreadPoolSize(asyncWorkersPerMailer) // operations executing, including preparation
                .withQueueCapacity(waitingOperationsPerMailer) // waiting in memory, not the durable backlog
                .rejectWhenFull() // refuse work when workers and queue are full
                .build())
            .withSendingLimitsConfig(SendingLimitsConfig.builder()
                .withRecipientRateLimit(recipientsPerPeriod, sendingRatePeriod) // this instance's share of the customer's rate
                .withRateLimitGroup(sendingRateGroup) // both approved relays spend the same local share
                .withRateLimitBurstsAllowed(false) // spread the recovered backlog instead of releasing a burst
                .build())
            .withSendHandlers(MailSendHandlers.builder().withResultObserver(observer, observerWorkers).build())
            .buildMailer();
    }

    /** A failure before submission has no receipt. A failed storage write can follow acceptance. */
    @FunctionalInterface
    public interface Review<T> {
        void hold(T job, MailSubmissionReceipt receipt, UUID observationId, Throwable reason);
    }

    /**
     * The Mailer has saved a place for one reply. Only now does RelayDesk claim the job and assign
     * its Message-ID. If there is no work, returning gives the unused place back to the Mailer.
     */
    public static <T> PullResult dispatchNextReply(AdmissionGrant grant, Supplier<Optional<T>> claimNext,
            MailJobPreparer<T> replies, Executor storageWorkers, BiConsumer<T, MailSendOutcome> recordOutcome,
            Review<T> review) {
        Optional<T> next = claimNext.get();
        if (next.isEmpty()) {
            return PullResult.WAIT_FOR_WORK;
        }
        T job = next.get();
        final MailSubmission send;
        final String attemptId;
        try {
            Email reply = replies.prepare(job);
            attemptId = reply.getId();
            send = grant.sendMail(reply);
        } catch (RuntimeException failure) {
            review.hold(job, null, null, failure);
            return PullResult.CONTINUE;
        }
        // Only a storage worker updates the ticket. An unavailable worker leaves the attempt in SENDING.
        var recorded = send.getOutcome().<Void>handleAsync((outcome, startFailure) -> {
            if (startFailure != null) {
                review.hold(job, null, null, startFailure);
            } else {
                try {
                    recordOutcome.accept(job, outcome);
                } catch (RuntimeException writeFailed) {
                    review.hold(job, outcome.getSubmissionReceipt().orElse(null), outcome.getObservationId(), writeFailed);
                }
            }
            return null;
        }, storageWorkers);
        recorded.exceptionally(failure -> {
            System.getLogger(RelayDeskMailExamples.class.getName()).log(System.Logger.Level.ERROR,
                    "Could not store reply attempt " + attemptId + " (" + originalFailure(failure).getClass().getSimpleName()
                            + "). Reconcile this attempt before retrying.");
            return null;
        });
        return PullResult.CONTINUE;
    }

    private static Throwable originalFailure(Throwable failure) {
        return failure instanceof CompletionException && failure.getCause() != null ? failure.getCause() : failure;
    }

    // Destination approval and TLS configuration precede this dedicated, no-message probe.
    // Failure/unsupported inspection keeps onboarding or replacement paused.
    public static SmtpConnectionReport checkCredentials(Mailer mailer) {
        SmtpConnectionReport report = mailer.sync().probe().withAuthentication().connection();
        if (!report.isSuccessful()) {
            throw new IllegalStateException("SMTP credential check did not pass: " + report);
        }
        return report;
    }

    /** A staging redirect could pass without testing the warehouse. Check the addresses before login
     * and compare the relay's answers afterwards. Keep the approved configuration stable throughout. */
    public static SmtpRecipientProbeReport checkRecipients(Mailer mailer, Email sample) {
        requireApprovedPreview(mailer, sample);
        SmtpRecipientProbeReport report = mailer.sync().probe().withAuthentication().recipients(sample);
        requireApprovedSample(sample, report);
        return report;
    }

    /** RelayDesk only groups interchangeable relays. A missing result or a difference needs an operator's review. */
    public static void requireApprovedPreview(Mailer mailer, Email sample) {
        var envelope = mailer.previewDeliveryRoutes(sample).getCommonDeliveryEnvelope()
                .orElseThrow(() -> new RoutePaused("Could not confirm the approved sample on every route."));
        requireApprovedAddresses(sample, envelope.getSender(), addresses(envelope.getRecipients()));
    }

    private static List<String> addresses(List<Recipient> recipients) {
        return recipients.stream().map(Recipient::getAddress).collect(Collectors.toList());
    }

    private static void requireApprovedAddresses(Email sample, String sender, List<String> recipients) {
        // Anika lists each approved mailbox in delivery order, including any required archive copy.
        if (sample.getBounceToRecipient() == null || !sample.getBounceToRecipient().getAddress().equals(sender)
                || !addresses(sample.getRecipients()).equals(recipients)) {
            throw new RoutePaused("The delivery settings differ from the approved sample. Check redirects and configured copies.");
        }
    }

    public static void requireApprovedSample(Email sample, SmtpRecipientProbeReport report) {
        SmtpConnectionReport connection = report.getConnectionReport();
        if (!connection.isAuthenticated()) {
            throw new RoutePaused("Could not confirm the SMTP login. Check the connection and credentials.");
        }
        if (!report.getSenderResponse().filter(reply -> reply.getReturnCode() == 250).isPresent()) {
            throw new RoutePaused("The relay did not confirm the sender.");
        }
        List<String> tested = report.getRecipientResults().stream()
                .map(result -> result.getEnvelopeAddress()).collect(Collectors.toList());
        requireApprovedAddresses(sample, report.getEnvelopeSender(), tested);
        if (!report.isSuccessful()) {
            throw new RoutePaused(operatorSummary(report));
        }
    }

    // The operator can look up the approved addresses privately. Never copy a relay's free text into this summary.
    private static String operatorSummary(SmtpRecipientProbeReport report) {
        StringBuilder summary = new StringBuilder("SMTP login succeeded.");
        int position = 0;
        for (var recipient : report.getRecipientResults()) {
            summary.append("\nRecipient #").append(++position).append(": ").append(recipient.getRcptStatus());
            recipient.getRcptResponse().ifPresent(reply -> summary.append(' ').append(code(reply)));
        }
        summary.append("\nReset: ").append(report.getResetResponse().map(RelayDeskMailExamples::code).orElse("unconfirmed"));
        if (report.getConnectionReport().getFailurePhase() != null) {
            summary.append("\nConnection failure at ").append(report.getConnectionReport().getFailurePhase());
        } else if (report.areAllRecipientsAccepted() && report.getResetResponse().filter(SmtpServerResponse::isPositiveCompletionReply).isPresent()) {
            // Even after the last positive reply, an interruption can prevent the check from completing.
            summary.append("\nThe check did not finish normally. It may have been interrupted. Repeat it before enabling this route.");
        }
        return summary.toString();
    }

    private static String code(SmtpServerResponse reply) {
        return reply.getReturnCode() + reply.getEnhancedStatusCode().map(status -> " " + status).orElse("");
    }

    /** Only this exception's purpose-built summary is suitable for the authenticated operator endpoint. */
    public static final class RoutePaused extends IllegalStateException {
        private RoutePaused(String reason) {
            super(reason + "\nRoute paused.");
        }
    }

    // Call only for conversations that Kestrel's approved policy marks as protected.
    // Ordinary parcel replies do not acquire an encryption requirement here.
    public static Email protectWholesaleReply(SimpleJavaMail mail, Mailer mailer,
            String customerId, Email reply, ApprovedOpenPgpKeys keys) {
        // Require interchangeable routes for this customer. Keep a single completed draft for the selected keys.
        var envelope = mailer.previewDeliveryEnvelope(reply);
        Email effectiveReply = mailer.getEmailGovernance().produceEmailApplyingDefaultsAndOverrides(reply);

        OpenPgpEncryptionConfig.OpenPgpEncryptionConfigBuilder encryption =
                OpenPgpEncryptionConfig.builder();
        for (Recipient recipient : envelope.getRecipients()) {
            encryption.addRecipientPublicKeyRing(Objects.requireNonNull(
                    keys.requireRecipientKey(customerId, recipient.getAddress()), "Missing approved recipient key"));
        }

        EmailPopulatingBuilder protectedReplyBuilder = mail.emailBuilder().copying(effectiveReply);
        protectedReplyBuilder
                .withTemplateOptions(protectedReplyBuilder.getTemplateOptions().toBuilder()
                    .ignoringDefaults()
                    .ignoringOverrides() // don't apply them again after key selection
                    .build())
                .signWithOpenPgp(Objects.requireNonNull(keys.requireSigningConfig(customerId)))
                .encryptWithOpenPgp(encryption.build());
        Email protectedReply = protectedReplyBuilder.buildEmail();
        return protectedReply;
    }

    // Load the saved outcome only after authorizing access to its customer and ticket.
    // An attempt without a receipt still retains its failure/status in the attempt record.
    public static void presentOutcome(MailSendOutcome outcome, TicketFeedback ticket) {
        outcome.getSubmissionReceipt().ifPresent(receipt -> presentResult(receipt, ticket));
    }

    // Render these facts inside the authorized ticket, not in general application logs.
    // This offers evidence for a decision; it does not schedule another send.
    public static void presentResult(MailSubmissionReceipt receipt, TicketFeedback ticket) {
        ticket.showRecipients(receipt.getRecipientResults());
        ticket.showRetryAdvice(receipt.getRetryDisposition(), receipt.getRetryableRecipients());
        ticket.showMessageSize(receipt.getMessageSize(), receipt.getServerMaximumMessageSize());
    }

    // Kestrel-specific example: these domains and return addresses must be approved
    // and connected to the incoming-mail integration before using them for real mail.
    // The builder already contains the intended recipient, content and attachments.
    public static Email prepareKestrelReply(EmailPopulatingBuilder replyEmailBuilder,
            UUID conversationToken, UUID attemptToken) {
        return replyEmailBuilder
            .withSmtpDeliveryOptions(replyEmailBuilder.getSmtpDeliveryOptions().toBuilder()
                .withSendingToAcceptedRecipients(true) // this reply may proceed for recipients the relay accepts
                .withDeliveryStatusNotification(
                    DeliveryStatusNotification.ReturnOption.HEADERS_ONLY,
                    DeliveryStatusNotification.NotifyOption.FAILURE,
                    DeliveryStatusNotification.NotifyOption.DELAY)
                .fixingEnvelopeId(attemptToken.toString())
                .build())
            .fixingMessageId("<" + attemptToken + "@mail.relaydesk.com>")
            .from("Kestrel Support", "support@kestrel-outfitters.com")
            .withReplyTo("Kestrel Support",
                "ticket+" + conversationToken + "@replies.kestrel-outfitters.com")
            .withBounceTo("bounce+" + attemptToken + "@bounces.kestrel-outfitters.com")
            .buildEmail();
    }

    /**
     * Application adapter: verify tenant, mailbox identity, key fingerprint, approval,
     * expiry/revocation and signing authorization. Resolve current keys from protected
     * storage, not a browser-supplied key or automatic key-server lookup. Throw on failure.
     */
    public interface ApprovedOpenPgpKeys {
        OpenPgpSigningConfig requireSigningConfig(String customerId);
        byte[] requireRecipientKey(String customerId, String mailbox);
    }

    /** Application UI adapter. Null sizes mean unknown, never zero or unlimited. */
    public interface TicketFeedback {
        void showRecipients(List<MailRecipientResult> recipients);
        void showRetryAdvice(MailRetryDisposition advice, List<MailRecipientResult> candidates);
        void showMessageSize(Long messageBytes, Long serverMaximumBytes);
    }
}
