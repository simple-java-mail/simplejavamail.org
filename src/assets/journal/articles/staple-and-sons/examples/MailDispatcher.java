import org.simplejavamail.api.SimpleJavaMail;
import org.simplejavamail.api.email.Email;
import org.simplejavamail.api.integration.MailJobPreparer;
import org.simplejavamail.api.mailer.AdmissionGrant;
import org.simplejavamail.api.mailer.CapacityRegistration;
import org.simplejavamail.api.mailer.MailSendOutcome;
import org.simplejavamail.api.mailer.MailSubmission;
import org.simplejavamail.api.mailer.MailSubmissionReceipt;
import org.simplejavamail.api.mailer.Mailer;
import org.simplejavamail.api.mailer.PullResult;

import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;

/**
 * One Staple & Sons dispatcher per workload. The application supplies a filtered database outbox,
 * an archive and a Mailer with a finite async queue. Connect the outbox to workAvailable and
 * start once. Notify the dispatcher after each commit and when a scheduled job becomes due.
 */
public final class MailDispatcher implements AutoCloseable {
    private final MailOutbox outbox;
    private final AttemptArchive archive;
    private final Mailer mailer;
    private final Executor storageWorkers;
    private final MailJobPreparer<QueuedMail> attempts;
    private CapacityRegistration registration;
    private boolean closed;

    public MailDispatcher(SimpleJavaMail mail, MailOutbox outbox, AttemptArchive archive, Mailer mailer, Executor storageWorkers) {
        this.outbox = outbox;
        this.archive = archive;
        this.mailer = mailer;
        this.storageWorkers = Objects.requireNonNull(storageWorkers, "storageWorkers");
        attempts = mail.integration().preparer(job -> mail.emailBuilder()
                .copying(job.getEmail())
                .fixingMessageId("<" + UUID.randomUUID() + "@staple-and-sons.com>")
                .buildEmail());
    }

    public synchronized void startDispatching() {
        if (closed || registration != null) {
            throw new IllegalStateException("Start each dispatcher once.");
        }
        registration = mailer.capacity().listener()
                .onAdmissionGranted(this::sendNext)
                .registerPaused();
        // Publish the handle before the first claim. A commit during setup is covered by the initial check.
        registration.resume();
    }

    /** Connect this to the outbox before starting dispatch. Call it after each commit or scheduled wake-up. */
    public synchronized void workAvailable() {
        if (!closed && registration != null) {
            registration.wakeUp();
        }
    }

    private PullResult sendNext(AdmissionGrant grant) {
        Optional<QueuedMail> next = outbox.claimNextDue(Instant.now());
        if (next.isEmpty()) {
            return PullResult.WAIT_FOR_WORK;
        }
        QueuedMail job = next.get();
        final MailSubmission send;
        try {
            send = sendArchived(grant, job);
        } catch (RuntimeException failure) {
            holdForReview(job, null, failure);
            return PullResult.CONTINUE;
        }
        recordCompletion(job, send);
        return PullResult.CONTINUE;
    }

    private MailSubmission sendArchived(AdmissionGrant grant, QueuedMail job) {
        Email email = attempts.prepare(job);
        archive.insertAttempt(job.getId(), job.getClaimToken(), job.getAccountId(), email);
        return grant.sendMail(email);
    }

    CompletableFuture<Void> recordCompletion(QueuedMail job, MailSubmission send) {
        var recorded = send.getOutcome().<Void>handleAsync((outcome, startFailure) -> {
            if (startFailure != null) {
                holdForReview(job, null, startFailure);
            } else {
                recordResult(job, outcome);
            }
            return null;
        }, storageWorkers);
        recorded.exceptionally(failure -> {
            // Rejection can reach us on an SMTP thread. Leave the claim intact for reconciliation.
            System.getLogger(MailDispatcher.class.getName()).log(System.Logger.Level.ERROR,
                    "Could not record invoice " + job.getId() + ". Check the claim before sending again.");
            return null;
        });
        return recorded;
    }

    private void recordResult(QueuedMail job, MailSendOutcome outcome) {
        if (outcome.isSuccessfulAndFullyAccepted()) {
            try {
                outbox.markSubmitted(job.getId(), job.getClaimToken(), outcome.getInitialMessageId());
            } catch (RuntimeException writeFailed) {
                // The relay already accepted this invoice. Keep that fact with the failed update.
                holdForReview(job, outcome.getSubmissionReceipt().orElseThrow(), writeFailed);
            }
        } else {
            holdForReview(job, outcome.getSubmissionReceipt().orElse(null), outcome.getFailure()
                    .orElseGet(() -> new IllegalStateException("SMTP acceptance could not be confirmed")));
        }
    }

    private void holdForReview(QueuedMail job, MailSubmissionReceipt receipt, Throwable failure) {
        try {
            outbox.holdForReview(job.getId(), job.getClaimToken(), receipt, failure);
        } catch (RuntimeException unavailable) {
            // The relay may already have the email. Leave the claim for reconciliation.
            System.getLogger(MailDispatcher.class.getName()).log(System.Logger.Level.ERROR,
                    "Could not save the hold for job " + job.getId(), unavailable);
        }
    }

    /** Stop new claims and finish any handoff. The application then drains its Mailer and storage workers. */
    @Override
    public void close() {
        final CapacityRegistration current;
        synchronized (this) {
            closed = true;
            current = registration;
        }
        if (current != null) {
            current.closeAsync().join();
        }
    }

    /** Implement these operations with durable transactions. Completions can run concurrently. */
    public interface MailOutbox {
        // Claim and commit one due row with a fresh token, or return empty.
        Optional<QueuedMail> claimNextDue(Instant now);

        // Both updates require WHERE id = ? AND claim_token = ? AND state = 'CLAIMED'.
        // A late completion must leave a newer claim or an already recorded result alone.
        void markSubmitted(String id, UUID claimToken, String messageId);

        // Save the available acceptance details with the failure. A missing receipt gives no evidence of delivery.
        void holdForReview(String id, UUID claimToken, MailSubmissionReceipt receipt, Throwable failure);
    }

    /** Store only approved evidence. Keep signing keys and other secrets out of the archive. */
    public interface AttemptArchive {
        // Check the claim is still current and save email.getId() with it in one transaction.
        // Throw if the claim has changed so the dispatcher stops before sending.
        void insertAttempt(String id, UUID claimToken, String accountId, Email email);
    }

    /** The application loads the draft for the claimed job. Each attempt gets its own Message-ID. */
    public static final class QueuedMail {
        private final String id;
        private final UUID claimToken;
        private final String accountId;
        private final Email email;

        public QueuedMail(String id, UUID claimToken, String accountId, Email email) {
            this.id = id;
            this.claimToken = Objects.requireNonNull(claimToken, "claimToken");
            this.accountId = accountId;
            this.email = email;
        }

        public String getId() { return id; }
        public UUID getClaimToken() { return claimToken; }
        public String getAccountId() { return accountId; }
        public Email getEmail() { return email; }
    }
}
