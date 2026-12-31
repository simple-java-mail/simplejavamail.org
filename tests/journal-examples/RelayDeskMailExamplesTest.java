import org.simplejavamail.api.mailer.config.AsyncExecutionConfig;
import org.simplejavamail.api.mailer.config.ConnectionPoolConfig;
import org.simplejavamail.api.email.EmailPopulatingBuilder;
import org.simplejavamail.api.SimpleJavaMail;
import org.simplejavamail.api.email.Email;
import org.simplejavamail.api.email.SmtpDeliveryEnvelope;
import org.simplejavamail.api.mailer.MailDeliveryRoutePreview;
import org.simplejavamail.api.email.config.DeliveryStatusNotification;
import org.simplejavamail.api.email.config.OpenPgpSigningConfig;
import org.simplejavamail.api.email.config.OpenPgpReceiveConfig;
import org.simplejavamail.api.mailer.MailRecipientResult;
import org.simplejavamail.api.mailer.MailRecipientDisposition;
import org.simplejavamail.api.mailer.MailRetryDisposition;
import org.simplejavamail.api.mailer.Mailer;
import org.simplejavamail.api.mailer.SmtpConnectionReport;
import org.simplejavamail.api.mailer.SmtpProbe;
import org.simplejavamail.api.mailer.SmtpRecipientProbeReport;
import org.simplejavamail.api.mailer.SmtpRecipientProbeReport.RecipientResult;
import org.simplejavamail.api.mailer.SmtpServerResponse;
import org.simplejavamail.converter.EmailConverter;
import org.simplejavamail.api.mailer.MailSendOutcome;
import org.simplejavamail.api.mailer.MailSendHandlers;
import org.simplejavamail.api.integration.MailJobPreparationException;
import org.simplejavamail.api.mailer.MailSubmissionReceipt;
import org.simplejavamail.api.mailer.MailSubmissionStatus;
import org.simplejavamail.config.ConfigLoader;
import org.simplejavamail.mailer.internal.MailSendOutcomeImpl;
import org.simplejavamail.mailer.internal.MailSubmissionReceiptImpl;
import org.simplejavamail.mailer.internal.MailSubmissionImpl;

import java.time.Instant;
import java.time.Duration;
import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.simplejavamail.api.mailer.MailRetryDisposition.*;
import static org.simplejavamail.api.mailer.MailRecipientDisposition.*;

/** Offline preparation and synthetic result checks. Only public test keys; no SMTP connections. */
public final class RelayDeskMailExamplesTest {
    private static int checks;

    public static void main(String[] args) throws Exception {
        SimpleJavaMail mail = SimpleJavaMail.withConfig(ConfigLoader.builder().load());
        mailerSettingsTest(mail);
        UUID conversation = UUID.fromString("e5039a2b-37b3-4200-9cb1-a7d3530b70a7");
        UUID firstAttempt = UUID.fromString("25a4f7f0-6f52-4bd6-9d0b-8b623ce50e62");
        UUID retryAttempt = UUID.fromString("4125c98a-22d4-4c0d-b233-5c8d4862f1fa");
        Email first = reply(mail, conversation, firstAttempt);
        Email retry = reply(mail, conversation, retryAttempt);

        check(first.getId().equals("<" + firstAttempt + "@mail.relaydesk.com>"),
            "Fix the Message-ID before submission");
        check(!first.getId().equals(retry.getId()), "Retries get distinct attempt IDs");
        check(first.getFromRecipient().getAddress().equals("support@kestrel-outfitters.com"),
            "Use the approved customer sender");
        check(first.getReplyToRecipients().size() == 1, "One approved reply route");
        check(first.getReplyToRecipients().get(0).getAddress().equals(
            "ticket+" + conversation + "@replies.kestrel-outfitters.com"),
            "Human replies identify the conversation");
        check(first.getReplyToRecipients().equals(retry.getReplyToRecipients()),
            "A retry stays in the same conversation");
        check(first.getBounceToRecipient().getAddress().equals(
            "bounce+" + firstAttempt + "@bounces.kestrel-outfitters.com"),
            "Bounces identify the original attempt");
        check(!first.getBounceToRecipient().equals(retry.getBounceToRecipient()),
            "Do not confuse a retry's bounce with the previous attempt");
        check(first.getRecipients().get(0).getAddress().equals("shopper@recipient.invalid"),
            "Preserve the intended recipient");
        check(first.getPlainText().equals("Your parcel is waiting at the collection point."),
            "Preserve the reply content");
        check(Boolean.TRUE.equals(first.getSendingToAcceptedRecipients()),
            "The support reply explicitly permits partial submission");
        EmailPopulatingBuilder allRecipients = mail.emailBuilder().copying(first);
        allRecipients.withSmtpDeliveryOptions(allRecipients.getSmtpDeliveryOptions().toBuilder()
                .withSendingToAcceptedRecipients(false).build());
        check(Boolean.FALSE.equals(allRecipients.buildEmail().getSendingToAcceptedRecipients()),
            "Another message can require all recipients without rebuilding its Mailer");

        DeliveryStatusNotification dsn = first.getDeliveryStatusNotification();
        check(dsn.getReturnOption() == DeliveryStatusNotification.ReturnOption.HEADERS_ONLY,
            "Request headers rather than another copy of the content");
        check(dsn.getNotifyOptions().size() == 2
            && dsn.getNotifyOptions().contains(DeliveryStatusNotification.NotifyOption.FAILURE)
            && dsn.getNotifyOptions().contains(DeliveryStatusNotification.NotifyOption.DELAY),
            "Request failure and delay reports, not read receipts");
        check(dsn.getEnvelopeId().equals(firstAttempt.toString()), "DSN envelope ID identifies the attempt");

        Instant now = Instant.parse("2026-09-27T10:00:00Z");
        for (MailSubmissionStatus status : MailSubmissionStatus.values()) {
            // Internal assembly is test-only; the downloadable application example consumes the public read interfaces.
            MailSubmissionReceipt receipt = MailSubmissionReceiptImpl.builder()
                .emailId("<effective@recipient.invalid>").submittedAt(now).status(status)
                .recipientResults(status == MailSubmissionStatus.ACCEPTED
                    ? List.of(new MailRecipientResult("shopper@recipient.invalid", "shopper@recipient.invalid", ACCEPTED, null, null))
                    : Collections.emptyList())
                .retryDisposition(status == MailSubmissionStatus.ACCEPTED ? DO_NOT_RETRY : CALLER_POLICY_REQUIRED).build();
            boolean accepted = status == MailSubmissionStatus.ACCEPTED;
            MailSendOutcome outcome = MailSendOutcomeImpl.builder().initialMessageId(first.getId()).effectiveMessageId(receipt.getEmailId())
                .requestedAt(now).readyAt(now).startedAt(now).completedAt(now).successful(accepted).submissionReceipt(receipt)
                .failure(accepted ? null : new IllegalStateException("Synthetic " + status)).build();
            check(outcome.isSuccessfulAndFullyAccepted() == accepted, "Hold every result except a clean SMTP acceptance");
            MailSendOutcome completed = MailSendOutcomeImpl.builder().requestedAt(now).completedAt(now)
                    .successful(true).submissionReceipt(receipt).build();
            check(completed.isSuccessfulAndFullyAccepted() == accepted, "Check the receipt even for a normal completion");
            MailSendOutcome failed = MailSendOutcomeImpl.builder().requestedAt(now).completedAt(now)
                    .failure(new IllegalStateException("Cleanup failed")).submissionReceipt(receipt).build();
            check(!failed.isSuccessfulAndFullyAccepted(), "A failed operation needs investigation even after SMTP acceptance");
        }

        MailSendOutcome preparationFailure = MailSendOutcomeImpl.builder().initialMessageId(first.getId())
            .requestedAt(now).completedAt(now).failure(new IllegalArgumentException("Synthetic preparation failure")).build();
        check(!preparationFailure.isSuccessfulAndFullyAccepted(), "A failure without a receipt needs review");
        check(preparationFailure.getStartedAt() == null, "A pre-send failure has no start timestamp");
        Feedback noReceiptFeedback = new Feedback();
        RelayDeskMailExamples.presentOutcome(preparationFailure, noReceiptFeedback);
        check(noReceiptFeedback.updates == 0, "No receipt does not invent submission facts for the ticket");
        ExecutorService storage = Executors.newSingleThreadExecutor(task -> new Thread(task, "reply-store"));
        try {
            acceptedReplyWithoutTimings(first, storage);
            submissionTests(mail, first, storage);
            failedIdOrResultWriteHoldsExactlyOneJob(mail, first, storage);
        } finally {
            storage.shutdown();
            check(storage.awaitTermination(5, TimeUnit.SECONDS), "All ticket updates finished");
        }
        storageRejectionLeavesTheTicketAlone(mail, first);
        protectionTests(mail, Path.of(args[0]));
        receiptTests();
        probeTests();
        recipientProbeTests(mail);
        System.out.println("Passed " + checks + " RelayDesk message/observer checks; no mail sent.");
    }

    private static void mailerSettingsTest(SimpleJavaMail mail) throws Exception {
        try (Mailer mailer = RelayDeskMailExamples.createMailer(mail, UUID.randomUUID(),
                "smtp.relaydesk.invalid", "test-user", "test-password",
                3, 6, 7, "kestrel-eu-test", 12, Duration.ofSeconds(1), outcome -> { }, Runnable::run)) {
            check(mailer.getOperationalConfig().getConnectionPoolMaxSize() == 3,
                "Use the selected per-relay connection limit");
            check(mailer.getOperationalConfig().getThreadPoolSize() == 6,
                "Worker count need not equal connection count");
            check(mailer.getOperationalConfig().getAsyncQueueConfig().getCapacity() == 7,
                "Use the selected local waiting capacity");
            check(mailer.getOperationalConfig().getAsyncQueueConfig().getOverflowPolicy()
                    == org.simplejavamail.api.mailer.config.AsyncQueueOverflowPolicy.REJECT,
                "Reject excess local work rather than growing the queue");
            check(mailer.getOperationalConfig().getRecipientRateLimit().getCount() == 12,
                "Use the assigned per-instance recipient rate, not the connection count");
            check(mailer.getOperationalConfig().getRecipientRateLimit().getPeriod().equals(Duration.ofSeconds(1)),
                "Keep the customer's counting period explicit");
            check(mailer.getOperationalConfig().getRateLimitGroup().equals("kestrel-eu-test"),
                "Customer and region identify the local shared rate group");
            check(!mailer.getOperationalConfig().isRateLimitBurstsAllowed(),
                "Recovery does not release the whole window as one burst");
            check(mailer.getSession().getProperty("mail.smtp.sendpartial") == null,
                "Partial sending belongs to the Email, not a blanket provider property");
        }
    }

    private static void protectionTests(SimpleJavaMail mail, Path resources) throws Exception {
        byte[] publicKey = Files.readAllBytes(resources.resolve("openpgpjs/public-key.asc"));
        byte[] privateKey = Files.readAllBytes(resources.resolve("openpgpjs/private-key.asc"));
        OpenPgpSigningConfig signing = OpenPgpSigningConfig.builder().secretKeyRing(privateKey)
                .passphrase("openpgpjs-fixture-passphrase").build();
        List<String> lookups = new ArrayList<>();
        RelayDeskMailExamples.ApprovedOpenPgpKeys keys = new RelayDeskMailExamples.ApprovedOpenPgpKeys() {
            public OpenPgpSigningConfig requireSigningConfig(String customer) {
                if (!customer.equals("kestrel")) throw new IllegalStateException("Tenant not approved");
                return signing;
            }
            public byte[] requireRecipientKey(String customer, String mailbox) {
                if (!customer.equals("kestrel") || mailbox.startsWith("missing")) {
                    throw new IllegalStateException("No approved key for this tenant/recipient");
                }
                lookups.add(mailbox);
                return publicKey;
            }
        };
        Email defaults = mail.emailBuilder().startingBlank().withRecipients(mail.recipientBuilder()
                .withAddress("archive@recipient.invalid").withType(jakarta.mail.Message.RecipientType.BCC).build())
                .buildEmail();
        try (Mailer mailer = mail.mailerBuilder().withSMTPServer("127.0.0.1", 1)
                .withConnectionPoolConfig(ConnectionPoolConfig.builder().withCoreSize(0).build()).withEmailDefaults(defaults).buildMailer()) {
            Email reply = mail.emailBuilder().startingBlank().from("support@kestrel-outfitters.com")
                    .withRecipients(mail.recipientBuilder().withAddress("buyer@recipient.invalid").withType(jakarta.mail.Message.RecipientType.TO).build(),
                            mail.recipientBuilder().withAddress("accounts@recipient.invalid").withType(jakarta.mail.Message.RecipientType.CC).build())
                    .withSubject("Wholesale support").withPlainText("Confidential test reply\r\n").buildEmail();
            Email protectedReply = RelayDeskMailExamples.protectWholesaleReply(mail, mailer, "kestrel", reply, keys);
            check(lookups.containsAll(List.of("buyer@recipient.invalid", "accounts@recipient.invalid", "archive@recipient.invalid")),
                    "Resolve keys for every effective recipient, including configured Bcc");
            check(protectedReply.getOpenPgpSigningConfig() == signing, "Use the approved tenant signing key");
            check(reply.getOpenPgpEncryptionConfig() == null, "Do not mutate ordinary support replies");
            byte[] encrypted = mailer.rehearse(protectedReply).getEmlBytes();
            OpenPgpReceiveConfig receiving = OpenPgpReceiveConfig.builder().addVerificationKeyRing(publicKey)
                    .addDecryptionKeyRing(privateKey, "openpgpjs-fixture-passphrase").build();
            Email decoded = EmailConverter.emlToEmailWithOpenPgp(new ByteArrayInputStream(encrypted), receiving);
            check(decoded.getPlainText().trim().equals("Confidential test reply"), "The example really encrypts a readable PGP/MIME message");
            check(decoded.getInspection().getPlainText().getSignatureStatus().name().equals("VERIFIED"),
                    "The protected reply has a valid signature");
            boolean tenantBlocked = false;
            try { RelayDeskMailExamples.protectWholesaleReply(mail, mailer, "juniper", reply, keys); }
            catch (IllegalStateException expected) { tenantBlocked = true; }
            check(tenantBlocked, "Juniper cannot borrow Kestrel's keys");
            Email missing = mail.emailBuilder().copying(reply).clearRecipients()
                    .withRecipients(mail.recipientBuilder().withAddress("missing@recipient.invalid")
                            .withType(jakarta.mail.Message.RecipientType.TO).build()).buildEmail();
            boolean missingBlocked = false;
            try { RelayDeskMailExamples.protectWholesaleReply(mail, mailer, "kestrel", missing, keys); }
            catch (IllegalStateException expected) { missingBlocked = true; }
            check(missingBlocked, "A missing approved key stops preparation; no plaintext fallback");

            lookups.clear();
            Email redirected = mail.emailBuilder().copying(reply)
                    .withOverrideReceivers(mail.recipientBuilder().withAddress("actual@recipient.invalid")
                            .withType(jakarta.mail.Message.RecipientType.TO).build()).buildEmail();
            Email protectedRedirect = RelayDeskMailExamples.protectWholesaleReply(mail, mailer, "kestrel", redirected, keys);
            check(lookups.equals(List.of("actual@recipient.invalid")), "Key selection follows the actual SMTP envelope");
            check(mailer.rehearse(protectedRedirect).getEnvelopeRecipients().equals(lookups),
                    "Do not lose the approved envelope while copying the message for protection");
        }
    }

    private static void receiptTests() {
        List<MailRecipientResult> recipients = List.of(
                recipient("buyer@recipient.invalid", ACCEPTED, 250),
                recipient("warehouse@recipient.invalid", VALID_UNSENT, 450),
                recipient("former-contact@recipient.invalid", INVALID, 550));
        MailSubmissionReceipt partial = MailSubmissionReceiptImpl.builder().emailId("<test@relaydesk.com>").submittedAt(Instant.now())
                .status(MailSubmissionStatus.PARTIALLY_ACCEPTED).recipientResults(recipients).retryDisposition(SAFE_TO_RETRY_UNACCEPTED).build();
        Feedback feedback = new Feedback();
        Instant now = Instant.now();
        RelayDeskMailExamples.presentOutcome(MailSendOutcomeImpl.builder().initialMessageId("<initial@relaydesk.com>")
                .effectiveMessageId(partial.getEmailId()).requestedAt(now).readyAt(now).startedAt(now).completedAt(now)
                .submissionReceipt(partial).failure(new IllegalStateException("Synthetic partial send")).build(), feedback);
        check(feedback.updates == 3, "A failed attempt can still supply its captured receipt to the ticket");
        check(feedback.recipients.equals(recipients), "Ticket retains each recipient's independent result");
        check(feedback.advice == SAFE_TO_RETRY_UNACCEPTED && feedback.candidates.equals(List.of(recipients.get(1))),
                "Only the temporary, unsubmitted recipient is a retry candidate");
        for (MailRetryDisposition advice : List.of(DUPLICATE_RISK, CALLER_POLICY_REQUIRED, DO_NOT_RETRY)) {
            RelayDeskMailExamples.presentResult(MailSubmissionReceiptImpl.builder().emailId("<test@relaydesk.com>").submittedAt(Instant.now())
                    .status(MailSubmissionStatus.UNKNOWN).recipientResults(recipients).retryDisposition(advice).build(), feedback);
            check(feedback.advice == advice && feedback.candidates.isEmpty(), "No automatic candidates for " + advice);
        }
        for (Long maximum : new Long[]{10_000_000L, 12_000_000L, 13_000_000L, null}) {
            RelayDeskMailExamples.presentResult(MailSubmissionReceiptImpl.builder().emailId("<test@relaydesk.com>").submittedAt(Instant.now())
                    .status(MailSubmissionStatus.REJECTED).recipientResults(List.of()).retryDisposition(CALLER_POLICY_REQUIRED)
                    .messageSize(12_000_000L).serverMaximumMessageSize(maximum).build(), feedback);
            check(feedback.messageSize.equals(12_000_000L) && java.util.Objects.equals(feedback.maximumSize, maximum),
                    "Keep size facts independently of status, including unknown maximum");
        }
        RelayDeskMailExamples.presentResult(partial, feedback);
        check(feedback.messageSize == null && feedback.maximumSize == null, "Unknown size is not zero or unlimited");
    }

    private static MailRecipientResult recipient(String address, MailRecipientDisposition disposition, int code) {
        return new MailRecipientResult(address, address, disposition, true, new SmtpServerResponse(code, null));
    }

    private static void acceptedReplyWithoutTimings(Email reply, ExecutorService storage) throws Exception {
        var accepted = MailSubmissionReceiptImpl.builder().emailId(reply.getId()).submittedAt(Instant.now())
                .status(MailSubmissionStatus.ACCEPTED).recipientResults(List.of()).retryDisposition(DO_NOT_RETRY).build();
        var snapshot = new MailSubmissionImpl.Snapshot();
        var cleanup = new IllegalStateException("Cleanup failed");
        snapshot.record(MailSendOutcomeImpl.builder().requestedAt(Instant.EPOCH).completedAt(Instant.now())
                .submissionReceipt(accepted).failure(cleanup).build());
        var send = new MailSubmissionImpl(CompletableFuture.failedFuture(cleanup), () -> { }, snapshot);
        var recorded = new CompletableFuture<MailSendOutcome>();
        RelayDeskMailExamples.dispatchNextReply(email -> send, () -> Optional.of("KD-1046"), job -> reply, storage,
                (job, outcome) -> {
                    check("reply-store".equals(Thread.currentThread().getName()), "Update the ticket on a storage worker");
                    recorded.complete(outcome);
                }, (job, receipt, observation, failure) -> recorded.completeExceptionally(failure));
        var outcome = recorded.get(5, TimeUnit.SECONDS);
        check(outcome.getDiagnostics().isEmpty() && outcome.getSubmissionReceipt().orElseThrow() == accepted
                && outcome.getFailure().orElseThrow() == cleanup, "The ticket keeps the receipt when cleanup fails");
    }

    private static void submissionTests(SimpleJavaMail mail, Email reply, ExecutorService storage) throws Exception {
        CompletableFuture<MailSendOutcome> recorded = new CompletableFuture<>();
        AtomicInteger rejectedObservations = new AtomicInteger();
        LinkedBlockingQueue<Runnable> callbacks = new LinkedBlockingQueue<>();
        List<String> held = new ArrayList<>();
        List<String> ready = new ArrayList<>();
        var replies = mail.integration().preparer((String id) -> {
            if (id.equals("KD-1042")) {
                throw new IllegalStateException("Partner key missing");
            }
            return reply;
        });

        // Exercise the same grant and helper offline. The Docker case uses the customer's actual SMTP pool.
        try (Mailer mailer = mail.mailerBuilder().withTransportModeLoggingOnly(true)
                .withAsyncExecutionConfig(AsyncExecutionConfig.builder().withThreadPoolSize(1).withQueueCapacity(0).build())
                .withSendHandlers(MailSendHandlers.builder().withResultObserver(
                        outcome -> { throw new AssertionError("Rejected monitoring task ran"); },
                        task -> {
                            rejectedObservations.incrementAndGet();
                            throw new RejectedExecutionException("Monitoring queue full");
                        }).build()).buildMailer();
             var registration = mailer.capacity().listener().withExecutor(callbacks::add)
                     .onAdmissionGranted(grant -> RelayDeskMailExamples.dispatchNextReply(grant,
                             () -> ready.isEmpty() ? Optional.empty() : Optional.of(ready.remove(0)), replies, storage,
                             (job, outcome) -> {
                                 check(job.equals("KD-1043"), "Correlate the outcome with the original claim");
                                 check(Thread.currentThread().getName().equals("reply-store"), "Database work belongs on the storage executor");
                                 recorded.complete(outcome);
                             }, (job, receipt, observation, failure) -> {
                                 check(receipt == null && observation == null, "A preparation failure has no submission result");
                                 check(failure instanceof MailJobPreparationException, "Keep preparation failures distinct from submission results");
                                 held.add(job);
                             })).registerPaused()) {
            registration.wakeUp();
            check(callbacks.isEmpty(), "Publish the listener before allowing any claims");
            registration.resume();
            runNextCallback(callbacks);
            check(mailer.capacity().hasAsyncCapacity() && !recorded.isDone(), "An empty outbox gives the place back");

            ready.add("KD-1042");
            ready.add("KD-1043");
            registration.wakeUp();
            runNextCallback(callbacks);
            check(held.equals(List.of("KD-1042")) && !recorded.isDone() && mailer.capacity().hasAsyncCapacity(),
                    "A failed composition holds only its own job and releases the place");
            runNextCallback(callbacks);
            MailSendOutcome outcome = recorded.get(5, TimeUnit.SECONDS);
            check(outcome.getInitialMessageId().equals(reply.getId()) && rejectedObservations.get() == 1,
                    "The returned submission keeps the original attempt ID even if monitoring rejects the callback");
            check(outcome.isSuccessful() && outcome.isLoggingOnly() && !outcome.isSuccessfulAndFullyAccepted(),
                    "Logging-only success is held for review");
            check(ready.isEmpty() && held.equals(List.of("KD-1042")), "Continue with the next job without claiming the failed one again");
        }
    }

    private static void failedIdOrResultWriteHoldsExactlyOneJob(SimpleJavaMail mail, Email reply, ExecutorService storage) throws Exception {
        for (boolean failBeforeSend : new boolean[]{true, false}) {
            IllegalStateException injected = new IllegalStateException(failBeforeSend ? "ID generator failed" : "Write failed");
            AtomicInteger preparations = new AtomicInteger();
            AtomicInteger writes = new AtomicInteger();
            AtomicInteger holds = new AtomicInteger();
            CompletableFuture<Throwable> held = new CompletableFuture<>();
            var builder = mail.mailerBuilder().withTransportModeLoggingOnly(true)
                    .withAsyncExecutionConfig(AsyncExecutionConfig.builder().withThreadPoolSize(1).withQueueCapacity(0).build());
            if (failBeforeSend) {
                builder.withSendIdGenerator(() -> { throw injected; });
            }
            try (Mailer mailer = builder.buildMailer();
                 var grant = mailer.async().sendReservation().reserveIfAvailable().orElseThrow()) {
                RelayDeskMailExamples.dispatchNextReply(grant, () -> Optional.of("KD-1044"),
                        mail.integration().preparer(id -> { preparations.incrementAndGet(); return reply; }), storage,
                        (id, outcome) -> { writes.incrementAndGet(); throw injected; },
                        (id, receipt, observation, failure) -> {
                            check(id.equals("KD-1044"), "Hold only the claimed attempt");
                            check(failBeforeSend ? receipt == null && observation == null : observation != null && reply.getId().equals(receipt.getEmailId()),
                                    "Keep the original outcome with the hold when a write fails");
                            holds.incrementAndGet();
                            held.complete(failure);
                        });
                check(held.get(5, TimeUnit.SECONDS) == injected, "Retain the original reason for reconciliation");
            }
            check(preparations.get() == 1 && holds.get() == 1 && writes.get() == (failBeforeSend ? 0 : 1),
                    "Never retry a send or write merely because its result is missing");
        }
    }

    private static void storageRejectionLeavesTheTicketAlone(SimpleJavaMail mail, Email reply) throws Exception {
        AtomicInteger writes = new AtomicInteger();
        AtomicInteger rejections = new AtomicInteger();
        try (Mailer mailer = mail.mailerBuilder().withTransportModeLoggingOnly(true).buildMailer();
             var grant = mailer.async().sendReservation().reserveIfAvailable().orElseThrow()) {
            RelayDeskMailExamples.dispatchNextReply(grant, () -> Optional.of("KD-1045"),
                    mail.integration().preparer(id -> reply), task -> {
                        rejections.incrementAndGet();
                        throw new RejectedExecutionException("Storage queue full");
                    }, (id, outcome) -> writes.incrementAndGet(), (id, receipt, observation, error) -> writes.incrementAndGet());
        }
        check(rejections.get() == 1 && writes.get() == 0, "A rejected write leaves the claim for reconciliation");
    }

    private static void runNextCallback(LinkedBlockingQueue<Runnable> callbacks) throws InterruptedException {
        Runnable next = callbacks.poll(5, TimeUnit.SECONDS);
        check(next != null, "Expected an admission grant");
        next.run();
    }

    private static void probeTests() {
        for (boolean authenticated : new boolean[]{true, false}) {
            SmtpConnectionReport report = SmtpConnectionReport.builder().host("127.0.0.1").port(1).protocol("smtp")
                    .startedAt(Instant.now()).completedAt(Instant.now()).supported(true).connected(authenticated)
                    .authenticationRequested(true).authenticated(authenticated).warnings(List.of()).build();
            AtomicInteger logins = new AtomicInteger();
            SmtpProbe.Sync probe = (SmtpProbe.Sync) Proxy.newProxyInstance(Mailer.class.getClassLoader(),
                    new Class<?>[]{SmtpProbe.Sync.class}, (proxy, method, args) -> {
                        if (method.getName().equals("withAuthentication")) {
                            logins.incrementAndGet();
                            return proxy;
                        }
                        check(method.getName().equals("connection") && logins.get() == 1,
                                "Credential check must request authentication, never send a message");
                        return report;
                    });
            Mailer.Sync sync = (Mailer.Sync) Proxy.newProxyInstance(Mailer.class.getClassLoader(), new Class<?>[]{Mailer.Sync.class},
                    (proxy, method, args) -> {
                        check(method.getName().equals("probe"), "Use a dedicated diagnostic connection");
                        return probe;
                    });
            Mailer mailer = (Mailer) Proxy.newProxyInstance(Mailer.class.getClassLoader(), new Class<?>[]{Mailer.class},
                    (proxy, method, args) -> {
                        if (method.getName().equals("sync")) return sync;
                        throw new AssertionError("Unexpected call: " + method.getName());
                    });
            boolean passed = false;
            try { passed = RelayDeskMailExamples.checkCredentials(mailer) == report; }
            catch (IllegalStateException expected) { }
            check(passed == authenticated, "Failed credential checks must keep the route paused");
        }
    }

    private static void recipientProbeTests(SimpleJavaMail mail) {
        Email sample = mail.emailBuilder().startingBlank().withBounceTo("support@tenant.example")
                .to("buyer@example.org").cc("warehouse@example.org").buildEmail();
        var connection = SmtpConnectionReport.builder().host("relay.example").port(587).protocol("smtp")
                .startedAt(Instant.now()).completedAt(Instant.now()).supported(true).connected(true)
                .authenticationRequested(true).authenticated(true).build();
        var ok = new SmtpServerResponse(250, "250 2.1.5 OK");
        var buyer = new RecipientResult("buyer@example.org", true, ok);
        var warehouse = new RecipientResult("warehouse@example.org", true, ok);
        var approved = SmtpRecipientProbeReport.builder().connectionReport(connection).envelopeSender("support@tenant.example")
                .senderResponse(ok).recipientResults(List.of(buyer, warehouse)).resetResponse(ok).build();
        var expected = approvedEnvelope(sample);
        for (var changed : List.of(expected.toBuilder().withSender("other@example.org").build(),
                expected.toBuilder().withRecipients(List.of(mail.recipientBuilder().to("qa@example.org"))).build(),
                expected.toBuilder().withRecipients(List.of(expected.getRecipients().get(0), expected.getRecipients().get(1),
                        mail.recipientBuilder().to("archive@example.org"))).build())) {
            check(checkSample(sample, approved, Optional.of(changed), false).contains("sample"), "Pause before login");
        }
        check(checkSample(sample, approved, Optional.empty(), false).contains("sample"), "Unresolved routes stay paused");
        check(checkSample(sample, approved).isEmpty(), "Both approved mailboxes passed");
        var interrupted = approved.toBuilder().failureDescription("The recipient check was interrupted.").build();
        var interruptedConnection = connection.toBuilder().failureDescription("The connection check was interrupted.").build();
        for (var incomplete : List.of(interrupted, approved.toBuilder().connectionReport(interruptedConnection).build())) {
            String summary = checkSample(sample, incomplete);
            check(summary.contains("250") && summary.contains("interrupted") && summary.contains("paused"),
                    "Explain why positive replies and a successful reset can still leave the route paused");
        }
        var untrusted = approved.toBuilder().failureDescription("private reply for buyer@example.org").build();
        check(checkSample(sample, untrusted).contains("paused"), "Do not copy provider descriptions into the operator response");
        for (var changed : List.of(approved.toBuilder().recipientResults(List.of(buyer)).build(),
                approved.toBuilder().recipientResults(List.of(warehouse, buyer)).build(),
                approved.toBuilder().envelopeSender("another@example.org").build(),
                approved.toBuilder().recipientResults(List.of(buyer, buyer)).build())) {
            check(checkSample(sample, changed).contains("sample"), "An accepted redirect cannot approve a different sample");
        }
        var refused = new RecipientResult("warehouse@example.org", true,
                new SmtpServerResponse(550, "550 5.7.1 warehouse@example.org private reply"));
        String paused = checkSample(sample, approved.toBuilder().recipientResults(List.of(buyer, refused)).build());
        check(paused.contains("Recipient #2") && paused.contains("550 5.7.1") && paused.contains("paused"),
                "The operator can identify the refused recipient");
        var failedLogin = connection.toBuilder().authenticated(false).build();
        check(checkSample(sample, approved.toBuilder().connectionReport(failedLogin).build()).contains("login"),
                "A failed login has its own explanation");
    }

    private static SmtpDeliveryEnvelope approvedEnvelope(Email sample) {
        return SmtpDeliveryEnvelope.builder().withSender(sample.getBounceToRecipient().getAddress())
                .withRecipients(sample.getRecipients()).build();
    }

    private static String checkSample(Email sample, SmtpRecipientProbeReport feedback) {
        return checkSample(sample, feedback, Optional.of(approvedEnvelope(sample)), true);
    }

    private static String checkSample(Email sample, SmtpRecipientProbeReport feedback,
            Optional<SmtpDeliveryEnvelope> envelope, boolean allowProbe) {
        var previews = new AtomicInteger();
        var preview = (MailDeliveryRoutePreview) Proxy.newProxyInstance(Mailer.class.getClassLoader(),
                new Class<?>[]{MailDeliveryRoutePreview.class}, (proxy, method, args) -> {
                    check(method.getName().equals("getCommonDeliveryEnvelope"), "Require agreement before sharing the sample");
                    previews.incrementAndGet();
                    return envelope;
                });
        var probe = mockProbe(sample, feedback);
        Mailer.Sync sync = (Mailer.Sync) Proxy.newProxyInstance(Mailer.class.getClassLoader(), new Class<?>[]{Mailer.Sync.class},
                (proxy, method, args) -> {
                    check(method.getName().equals("probe"), "Use a probe, never send a sample");
                    return probe;
                });
        Mailer mailer = (Mailer) Proxy.newProxyInstance(Mailer.class.getClassLoader(), new Class<?>[]{Mailer.class},
                (proxy, method, args) -> {
                    if (method.getName().equals("previewDeliveryRoutes")) {
                        check(args[0] == sample, "Preview the approved draft");
                        return preview;
                    }
                    check(method.getName().equals("sync") && allowProbe && previews.get() == 1, "Review the sample before probing");
                    return sync;
                });
        try {
            check(RelayDeskMailExamples.checkRecipients(mailer, sample) == feedback, "Retain the original report");
            return "";
        } catch (RelayDeskMailExamples.RoutePaused refused) {
            check(!refused.getMessage().contains("@") && !refused.getMessage().contains("private reply"), "Private operator summary");
            return refused.getMessage();
        } finally {
            check(previews.get() == 1, "Check the actual delivery list before asking a relay");
        }
    }

    private static SmtpProbe.Sync mockProbe(Email sample, SmtpRecipientProbeReport feedback) {
        AtomicInteger logins = new AtomicInteger();
        return (SmtpProbe.Sync) Proxy.newProxyInstance(Mailer.class.getClassLoader(), new Class<?>[]{SmtpProbe.Sync.class},
                (proxy, method, args) -> {
                    if (method.getName().equals("withAuthentication")) {
                        logins.incrementAndGet();
                        return proxy;
                    }
                    check(method.getName().equals("recipients") && args[0] == sample && logins.get() == 1, "Use the governed sample");
                    return feedback;
                });
    }

    private static final class Feedback implements RelayDeskMailExamples.TicketFeedback {
        int updates;
        List<MailRecipientResult> recipients, candidates;
        MailRetryDisposition advice;
        Long messageSize, maximumSize;
        public void showRecipients(List<MailRecipientResult> values) { updates++; recipients = values; }
        public void showRetryAdvice(MailRetryDisposition value, List<MailRecipientResult> values) { updates++; advice = value; candidates = values; }
        public void showMessageSize(Long size, Long maximum) { updates++; messageSize = size; maximumSize = maximum; }
    }

    private static Email reply(SimpleJavaMail mail, UUID conversation, UUID attempt) {
        return RelayDeskMailExamples.prepareKestrelReply(mail.emailBuilder().startingBlank()
            .withRecipients(mail.recipientBuilder().withAddress("shopper@recipient.invalid").withType(jakarta.mail.Message.RecipientType.TO).build())
            .withSubject("Re: Your parcel")
            .withPlainText("Your parcel is waiting at the collection point."), conversation, attempt);
    }

    private static void check(boolean condition, String description) {
        checks++;
        if (!condition) {
            throw new AssertionError(description);
        }
    }
}
