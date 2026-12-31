import org.simplejavamail.api.SimpleJavaMail;
import org.simplejavamail.api.email.Email;
import org.simplejavamail.api.email.EmailPopulatingBuilder;
import org.simplejavamail.api.email.SmtpDeliveryEnvelope;
import org.simplejavamail.api.mailer.MailRehearsal;
import org.simplejavamail.api.mailer.MailSubmission;
import org.simplejavamail.api.mailer.MailSendOutcome;
import org.simplejavamail.api.mailer.MailSubmissionReceipt;
import org.simplejavamail.api.mailer.Mailer;

import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import java.util.function.Function;

import static java.util.UUID.randomUUID;
import static java.util.concurrent.TimeUnit.MILLISECONDS;
import static java.util.concurrent.TimeUnit.SECONDS;
import static org.simplejavamail.api.mailer.AsyncQueueRejectionReason.QUEUE_FULL;

/**
 * The application dispatcher from the Polar Meridian case study. Follow dispatchPending
 * for one job and PolarMeridianMailers for locked settings, failover and timings.
 * The README explains the contracts for the application's database adapters.
 */
public final class PolarMeridianDispatcher {
    public enum Workload { URGENT, ROUTINE, BULK }
    public enum Retention { METADATA_ONLY, EXACT_EML }

    private final SimpleJavaMail mail;
    private final MailOutbox outbox;
    private final MessagePreparation preparation;
    private final SendLimits limits;
    private final AttemptArchive archive;
    private final Executor completionWorkers;
    private final Consumer<Throwable> reportFailure;
    private final Clock clock;
    private final ScheduledExecutorService scheduler = Executors.newScheduledThreadPool(3);
    private final AtomicBoolean started = new AtomicBoolean();

    public PolarMeridianDispatcher(SimpleJavaMail mail, MailOutbox outbox,
            MessagePreparation preparation, SendLimits limits, AttemptArchive archive,
            Executor completionWorkers, Consumer<Throwable> reportFailure, Clock clock) {
        this.mail = mail;
        this.outbox = outbox;
        this.preparation = preparation;
        this.limits = limits;
        this.archive = archive;
        this.completionWorkers = completionWorkers;
        this.reportFailure = reportFailure;
        this.clock = clock;
    }

    public void start() {
        if (!started.compareAndSet(false, true)) {
            throw new IllegalStateException("Dispatcher already started");
        }
        // Independent polls: a paused or slow bulk job does not stop urgent claims.
        // Tune this interval against the database and the required peak throughput.
        for (Workload workload : Workload.values()) {
            scheduler.scheduleWithFixedDelay(() -> dispatchPending(workload), 0, 20, MILLISECONDS);
        }
    }

    // One polling pass for one traffic class; the scheduler calls it again.
    void dispatchPending(Workload workload) {
        try {
            Optional<Job> next = outbox.claimNextDue(workload, clock.instant());
            if (next.isEmpty()) {
                return;
            }
            Job job = next.get();
            try {
                preparation.checkPermissions(job);
                ComposedMail composed = preparation.compose(job);
                if (workload == Workload.BULK) {
                    reserveBeforePreparing(job, composed);
                } else {
                    prepareAndSend(job, composed, composed.mailer.async()::sendMail);
                }
            } catch (Exception failure) {
                // Includes revoked permissions, bad certificates and synchronous failures.
                // Any acquired charge remains conservative until the failure is investigated.
                outbox.holdForReview(job, null, null, failure);
            }
        } catch (Exception failure) {
            // An exception escaping a scheduled task would suppress its future polls.
            reportSafely(failure);
        }
    }

    // The draft tells us which Mailer to ask. Defer a busy campaign before signing, charging or archiving.
    private void reserveBeforePreparing(Job job, ComposedMail composed) throws Exception {
        var available = composed.mailer.async().sendReservation().reserveIfAvailable();
        if (available.isEmpty()) {
            outbox.defer(job, clock.instant().plusSeconds(1));
            return;
        }
        try (var place = available.get()) {
            prepareAndSend(job, composed, place::sendMail);
        }
    }

    private void prepareAndSend(Job job, ComposedMail composed, Function<Email, MailSubmission> submit) throws Exception {
        // These routes must agree before the platform can budget for a single delivery list.
        var routes = composed.mailer.previewDeliveryRoutes(composed.email);
        var envelope = routes.getCommonDeliveryEnvelope().orElseThrow(() ->
                new IllegalStateException("Check the delivery settings of every route before dispatching this job."));
        if (limits.deferIfInsufficient(job, composed.sendingQuotaGroup, envelope.getRecipients().size())) {
            return;
        }

        // Preparation can take time. Charge against the finished message under the database lock.
        PreparedMail prepared = prepare(job, composed);
        int recipients = prepared.evidence.envelope.getRecipients().size();
        if (!limits.tryAcquireOrDefer(prepared.email.getId(), job, prepared.sendingQuotaGroup, recipients)) {
            return;
        }
        MailSubmission send = sendArchived(prepared, job.requestId, submit);
        recordCompletion(job, prepared.email.getId(), send);
    }

    private PreparedMail prepare(Job job, ComposedMail composed) throws Exception {
        Mailer mailer = composed.mailer;

        EmailPopulatingBuilder attempt = mail.emailBuilder()
                .copying(composed.email)
                .fixingMessageId("<" + randomUUID() + "@mail.polarmeridian.com>");
        Email email = attempt.buildEmail();

        MailRehearsal rehearsal = mailer.rehearse(email);
        preparation.checkFinalMessage(job, mailer, rehearsal);
        if (!rehearsal.isFullRehearsal() || !Objects.equals(email.getId(), rehearsal.getEmailId())) {
            throw new IllegalStateException("Preparation must preserve the attempt ID and apply protection");
        }
        // Polar Meridian needs to know where a bounce will go, even if a different relay takes over.
        boolean retainContent = composed.retention == Retention.EXACT_EML;
        if (retainContent && rehearsal.getDeliveryEnvelope().getSender() == null) {
            throw new IllegalArgumentException("Retained mail needs an explicit envelope sender (withBounceTo)");
        }
        Email submission = retainContent ? mail.integration().finalizeForQueue(rehearsal) : email;
        byte[] archiveCopy = retainContent ? mail.converter().fromEmail(submission).toEmlBytes() : null;
        AttemptEvidence evidence = new AttemptEvidence(rehearsal, archiveCopy);
        return new PreparedMail(composed.sendingQuotaGroup, submission, evidence);
    }

    private MailSubmission sendArchived(PreparedMail prepared, String requestId, Function<Email, MailSubmission> submit) {
        archive.insertAttempt(prepared.email.getId(), requestId, prepared.evidence);
        return submit.apply(prepared.email);
    }

    private CompletableFuture<Void> recordCompletion(Job job, String attemptId, MailSubmission send) {
        var recorded = send.getOutcome().<Void>handleAsync((outcome, startFailure) -> {
            if (startFailure != null) {
                holdUnresolvedClaim(job, attemptId, null, startFailure);
            } else {
                recordResult(job, attemptId, outcome);
            }
            return null;
        }, completionWorkers);
        recorded.exceptionally(failure -> {
            // The executor can reject this task on a sending thread. Even reportFailure can write to SQL.
            System.getLogger(PolarMeridianDispatcher.class.getName()).log(System.Logger.Level.ERROR,
                    "Could not store the result for attempt " + attemptId + ". Reconcile the claim before sending again.");
            return null;
        });
        return recorded;
    }

    private void holdUnresolvedClaim(Job job, String attemptId, MailSubmissionReceipt receipt, Throwable cause) {
        try {
            outbox.holdForReview(job, attemptId, receipt, cause);
        } catch (RuntimeException holdFailure) {
            // A commit acknowledgement can be lost. Leave the existing claim and report both failures.
            if (holdFailure != cause) {
                cause.addSuppressed(holdFailure);
            }
        }
        reportSafely(cause);
    }

    private void reportSafely(Throwable cause) {
        try {
            reportFailure.accept(cause);
        } catch (RuntimeException unavailable) {
            // The incident recorder may use the very same database. Keep the next poll scheduled.
            System.getLogger(PolarMeridianDispatcher.class.getName()).log(System.Logger.Level.ERROR,
                    "Could not report a dispatcher failure", unavailable);
        }
    }

    private void recordResult(Job job, String attemptId, MailSendOutcome outcome) {
        Throwable failure = outcome.getFailure().orElse(null);
        MailSubmissionReceipt receipt = outcome.getSubmissionReceipt().orElse(null);
        try {
            if (outcome.getAdmissionRejectionReason() == QUEUE_FULL) {
                limits.releaseUnsent(attemptId);
                outbox.defer(job, clock.instant().plusSeconds(5));
            } else if (outcome.isSuccessfulAndFullyAccepted()) {
                limits.complete(attemptId);
                outbox.markSubmitted(job, receipt);
            } else {
                // Partial/unknown acceptance, other failures and logging-only/no-receipt
                // completions are not treated as a successful submission or retried here.
                outbox.holdForReview(job, attemptId, receipt, failure != null ? failure :
                        new IllegalStateException("Submission needs review: " +
                                (receipt == null ? "no receipt" : receipt.getStatus())));
            }
        } catch (Exception persistenceFailure) {
            // The worker accepted this task. It can safely try a guarded hold even if the write itself was rejected.
            holdUnresolvedClaim(job, attemptId, receipt, persistenceFailure);
        }
    }

    public void stopAndAwait() throws InterruptedException {
        scheduler.shutdown();
        if (!scheduler.awaitTermination(30, SECONDS)) {
            throw new IllegalStateException("Dispatchers have not stopped; do not close the Mailers yet");
        }
        // The caller next closes the Mailers, then drains completionWorkers (also
        // used by the article's observer). This method does not cancel admitted sends.
    }

    public static final class Job {
        public final String requestId;
        public final String claimToken;
        public final Workload workload;

        public Job(String requestId, String claimToken, Workload workload) {
            this.requestId = requestId;
            this.claimToken = claimToken;
            this.workload = workload;
        }
    }

    /** Application carrier for SJM objects plus Dispatcher-only limits and retention. */
    public static final class ComposedMail {
        public final Mailer mailer;
        /** Shared database sending-limit group used by SendLimits, not an SJM setting. */
        public final String sendingQuotaGroup;
        public final Email email;
        public final Retention retention;

        public ComposedMail(Mailer mailer, String sendingQuotaGroup, Email email, Retention retention) {
            this.mailer = mailer;
            this.sendingQuotaGroup = sendingQuotaGroup;
            this.email = email;
            this.retention = Objects.requireNonNull(retention);
        }
    }

    private static final class PreparedMail {
        /** Same application limit group selected during composition, not a pool or cluster ID. */
        public final String sendingQuotaGroup;
        public final Email email;
        public final AttemptEvidence evidence;

        PreparedMail(String sendingQuotaGroup, Email email, AttemptEvidence evidence) {
            this.sendingQuotaGroup = sendingQuotaGroup;
            this.email = email;
            this.evidence = evidence;
        }
    }

    /** Storage input deliberately has no Email, subject, signing keys or rehearsal object. */
    public static final class AttemptEvidence {
        public final SmtpDeliveryEnvelope envelope;
        public final long encodedSize;
        private final byte[] eml;

        AttemptEvidence(MailRehearsal rehearsal, byte[] archiveCopy) {
            envelope = rehearsal.getDeliveryEnvelope();
            eml = archiveCopy == null ? null : archiveCopy.clone();
            encodedSize = eml == null ? rehearsal.getEncodedSize() : eml.length;
        }

        public Optional<byte[]> getEmlBytes() {
            return eml == null ? Optional.empty() : Optional.of(eml.clone());
        }
    }

    /**
     * Application database adapter. claimNextDue atomically claims and commits one
     * eligible row with a fresh claim token. It uses the workload assigned during
     * onboarding, checks expiry/suspension and retains the original request age.
     * Updates must match the owner, claim token and unfinished state, commit durably and be idempotent.
     * A crashed/expired claim goes to review, not straight back to pending: SMTP
     * might have accepted it. A timed-out Java process is not proof of an unsent mail.
     */
    public interface MailOutbox {
        Optional<Job> claimNextDue(Workload workload, Instant now);
        void defer(Job job, Instant notBefore);
        void markSubmitted(Job job, MailSubmissionReceipt receipt);
        // An early failure may have no archived attempt or receipt. Keep any SMTP evidence
        // alongside the failure even if the independent result observer could not persist it.
        void holdForReview(Job job, String attemptId, MailSubmissionReceipt receipt, Throwable reason);
    }

    /**
     * Application permission/composition adapter, including the article's partnerDirectory.
     * Check current permissions, sender, expiry, recipient approvals and any required
     * signing/encryption; resolve current trusted certificates when composing.
     * compose builds an Email and selects its Mailer and shared sending quota group.
     * Retention comes from approved message rules, never from traffic priority or
     * an unchecked request: orders/maintenance retain EML, login codes/bulk do not.
     * For the concrete order-confirmation path, see OrderConfirmationComposer.
     * Composition supplies protection settings; rehearsal performs the MIME preparation,
     * signing and encryption. Neither step contacts SMTP.
     * checkFinalMessage checks the full rehearsal's effective Email, envelope, size and
     * protection, including configured recipients. It rejects logging-only Mailers.
     * Retained mail needs withBounceTo and safe outbound headers; use explicit envelope
     * recipients instead of Bcc headers. Do not mutate Mailer/Session settings mid-flight.
     * Approve every failover destination for the same effective envelope and protection.
     * The selected destination's ordinary templates must not change rehearsed recipients
     * or undo those requirements; archived exact bytes remain authoritative.
     * Metadata-only sends use the same composed inputs/configuration after rehearsal;
     * their later MIME rendering is not claimed to be byte-identical. The sending quota group is assigned
     * by platform configuration, never supplied unchecked by the requesting application.
     */
    public interface MessagePreparation {
        void checkPermissions(Job job) throws Exception;
        ComposedMail compose(Job job) throws Exception;
        void checkFinalMessage(Job job, Mailer mailer, MailRehearsal rehearsal) throws Exception;
    }

    /** See JdbcDispatchLimits for the database-backed implementation. */
    public interface SendLimits {
        /** Defer or expire a known-unsent job if it cannot proceed. Leave a job that fits uncharged. */
        boolean deferIfInsufficient(Job job, String sendingQuotaGroup, int recipientCount) throws Exception;
        /** Charge the claim or return the unsent job to the outbox in one transaction. Only a charge permits submission. */
        boolean tryAcquireOrDefer(String attemptId, Job job, String sendingQuotaGroup, int recipientCount) throws Exception;
        void complete(String attemptId) throws Exception;
        void releaseUnsent(String attemptId) throws Exception;
    }

    /**
     * Commit metadata, plus encrypted EML only when present, before SMTP. Enforce
     * access/retention controls; keep decryption possible for retained protected mail.
     * Do not persist a body for metadata-only attempts. The observer records outcomes
     * separately. Stored bytes prove the submitted content, not receipt or legal compliance.
     */
    public interface AttemptArchive {
        void insertAttempt(String attemptId, String requestId, AttemptEvidence evidence);

        /** Update the existing attempt by Message-ID; safe for concurrent or repeated observations. */
        void recordOutcome(String attemptId, MailSendOutcome outcome);
    }
}
