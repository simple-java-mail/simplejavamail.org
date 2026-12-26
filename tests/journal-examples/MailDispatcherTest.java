import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.simplejavamail.api.SimpleJavaMail;
import org.simplejavamail.api.email.Email;
import org.simplejavamail.api.mailer.CustomMailer;
import org.simplejavamail.api.mailer.MailSendHandlers;
import org.simplejavamail.mailer.internal.MailSendOutcomeImpl;
import org.simplejavamail.api.mailer.MailSubmissionReceipt;
import org.simplejavamail.api.mailer.MailSubmissionStatus;
import org.simplejavamail.api.mailer.MailRetryDisposition;
import org.simplejavamail.mailer.internal.MailSubmissionImpl;
import org.simplejavamail.mailer.internal.MailSubmissionReceiptImpl;
import org.simplejavamail.api.mailer.Mailer;
import org.simplejavamail.api.mailer.config.AsyncExecutionConfig;
import org.simplejavamail.api.mailer.config.OperationalConfig;
import org.simplejavamail.api.mailer.config.ConnectionConfig;
import org.simplejavamail.api.mailer.config.ConnectionPoolConfig;
import org.simplejavamail.api.mailer.config.TransportStrategy;
import org.simplejavamail.config.ConfigLoader;
import testutil.smtp.RecordingSmtpServer;

import java.time.Instant;
import java.util.Map;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicReference;

/** Drive the downloadable Staple & Sons dispatcher through real SJM admission with a local blocking transport. */
public final class MailDispatcherTest {
    private static final SimpleJavaMail MAIL = SimpleJavaMail.withConfig(ConfigLoader.builder().load());

    private static final ExecutorService STORAGE = Executors.newSingleThreadExecutor(task -> new Thread(task, "invoice-store"));

    public static void main(String[] args) throws Exception {
        try {
            exerciseDispatcher();
        } finally {
            STORAGE.shutdown();
            check(STORAGE.awaitTermination(5, TimeUnit.SECONDS), "Pending database updates finished");
        }
    }

    private static void exerciseDispatcher() throws Exception {
        recordOneOutcomeEvenWithoutTimings();
        aCommitBeforeStartupIsFoundByTheFirstCheck();
        newWorkDuringInitialInspectionIsNotStranded();
        rejectedStorageLeavesTheClaimForReview();
        staleResultsCannotSettleAnotherClaim();
        requireConfirmationFromTheRelay();
        holdWhenNoObservationIdCanBeCreated();
        leaveTheTwentyThirdJobInTheDatabase();
        wakeAnIdleDispatcherAndHoldFailures();
        System.out.println("Passed Staple & Sons capacity, archive, wake-up, failure and shutdown checks.");
    }

    private static void recordOneOutcomeEvenWithoutTimings() throws Exception {
        Outbox outbox = new Outbox(1);
        outbox.enqueue("receipt-without-timings");
        var claim = outbox.claimNextDue(Instant.now()).orElseThrow();
        var accepted = MailSubmissionReceiptImpl.builder().emailId("<invoice@example.test>").submittedAt(Instant.now())
                .status(MailSubmissionStatus.ACCEPTED).recipientResults(List.of()).retryDisposition(MailRetryDisposition.DO_NOT_RETRY).build();
        var cleanup = new IllegalStateException("Cleanup failed");
        var snapshot = new MailSubmissionImpl.Snapshot();
        snapshot.record(MailSendOutcomeImpl.builder().requestedAt(Instant.EPOCH).completedAt(Instant.now())
                .submissionReceipt(accepted).failure(cleanup).build());
        var send = new MailSubmissionImpl(CompletableFuture.failedFuture(cleanup), () -> { }, snapshot);
        try (Mailer mailer = mailer(new LocalTransport(), outbox);
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer, STORAGE)) {
            dispatcher.recordCompletion(claim, send).get(5, TimeUnit.SECONDS);
            check(outbox.heldReceipts.get(claim.getId()) == accepted && outbox.heldReason == cleanup,
                    "The stored hold keeps both the acceptance and cleanup failure without timings");
            check("invoice-store".equals(outbox.writer.get()), "Storage work must stay off the send thread");
        }
        outbox.enqueue("receipt-no-store");
        var unresolved = outbox.claimNextDue(Instant.now()).orElseThrow();
        try (Mailer mailer = mailer(new LocalTransport(), outbox);
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer,
                     task -> { throw new RejectedExecutionException("Storage full"); })) {
            var recorded = dispatcher.recordCompletion(unresolved, send);
            check(recorded.isCompletedExceptionally() && outbox.claims.containsKey(unresolved.getId()),
                    "Reporting a rejected storage task cannot make it a successful write or consume the claim");
        }
    }

    private static void aCommitBeforeStartupIsFoundByTheFirstCheck() throws Exception {
        Outbox outbox = new Outbox(1);
        LocalTransport transport = new LocalTransport();
        transport.release.countDown();
        try (Mailer mailer = mailer(transport, outbox);
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer, STORAGE)) {
            outbox.enqueue("before-startup");
            dispatcher.workAvailable();
            check(outbox.claims.isEmpty(), "Wiring the outbox cannot start a claim");
            dispatcher.startDispatching();
            await(outbox.completed, "resuming included the earlier commit without another event");
            check(transport.sent.size() == 1, "The existing job ran once");
        }
    }

    private static void newWorkDuringInitialInspectionIsNotStranded() throws Exception {
        Outbox outbox = new Outbox(1);
        LocalTransport transport = new LocalTransport();
        transport.release.countDown();
        try (Mailer mailer = mailer(transport, outbox);
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer, STORAGE)) {
            dispatcher.startDispatching();
            await(outbox.empty, "the initial inspection ran before subscription");
            outbox.enqueue("during-startup");
            // A commit before the listener was attached did not deliver an event.
            dispatcher.workAvailable();
            await(outbox.completed, "the explicit recheck found the missed commit");
            check(outbox.archived.size() == 1 && transport.sent.size() == 1, "The startup job ran once");
            check(outbox.writer.get().startsWith("invoice-store"), "Storage runs on the application's database workers");
        }
    }

    private static void rejectedStorageLeavesTheClaimForReview() throws Exception {
        Outbox outbox = new Outbox(1);
        LocalTransport transport = new LocalTransport();
        transport.release.countDown();
        outbox.enqueue("full-store");
        CountDownLatch rejected = new CountDownLatch(1);
        try (Mailer mailer = mailer(transport, outbox);
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer, task -> {
                 rejected.countDown();
                 throw new java.util.concurrent.RejectedExecutionException("Store is full");
             })) {
            dispatcher.startDispatching();
            await(rejected, "the store turned down the write");
        }
        check(outbox.claims.containsKey("full-store") && outbox.held.isEmpty(), "Never fall back to SQL on a sending thread");
        check(transport.sent.size() == 1, "Never resubmit after storage rejection");
        check(Map.entry("full-store", outbox.claims.get("full-store")).equals(outbox.attempts.get(transport.sent.iterator().next())),
                "The archive still identifies the unfinished claim when a result worker refuses its update");
    }

    private static void staleResultsCannotSettleAnotherClaim() {
        Outbox outbox = new Outbox(1);
        outbox.enqueue("invoice");
        MailDispatcher.QueuedMail first = outbox.claimNextDue(Instant.now()).orElseThrow();
        // Simulate reconciliation and a second claim before the first worker's completion arrives.
        outbox.enqueue("invoice");
        MailDispatcher.QueuedMail second = outbox.claimNextDue(Instant.now()).orElseThrow();
        check(!first.getClaimToken().equals(second.getClaimToken()), "Each claim needs its own token");
        outbox.markSubmitted(first.getId(), first.getClaimToken(), "<old@example.test>");
        outbox.holdForReview(first.getId(), first.getClaimToken(), null, new IllegalStateException("late failure"));
        check(outbox.submitted.isEmpty() && outbox.held.isEmpty(), "Neither late result can change a newer claim");
        outbox.markSubmitted(second.getId(), second.getClaimToken(), "<new@example.test>");
        outbox.holdForReview(second.getId(), second.getClaimToken(), null, new IllegalStateException("acknowledgement lost"));
        check(outbox.submitted.equals(Set.of("invoice")) && outbox.held.isEmpty(), "A committed result stays submitted");
    }

    private static void requireConfirmationFromTheRelay() throws Exception {
        Outbox outbox = new Outbox(1);
        outbox.enqueue("preview");
        try (Mailer mailer = MAIL.mailerBuilder().withTransportModeLoggingOnly(true)
                .withAsyncExecutionConfig(AsyncExecutionConfig.builder().withThreadPoolSize(1).withQueueCapacity(0).build())
                .buildMailer();
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer, STORAGE)) {
            dispatcher.startDispatching();
            await(outbox.completed, "logging-only attempt was settled");
            check(outbox.held.equals(Set.of("preview")) && outbox.submitted.isEmpty(),
                    "A logging-only success is not SMTP acceptance");
        }

        Outbox live = new Outbox(3);
        // The invoice ID and claim token must distinguish jobs even when the drafts look identical.
        live.enqueue("confirmed", "Invoice");
        live.enqueue("failed-write", "Invoice");
        live.enqueue("lost-ack", "Invoice");
        try (RecordingSmtpServer server = new RecordingSmtpServer();
             Mailer mailer = MAIL.mailerBuilder().withSMTPServer("localhost", server.port())
                     .withTransportStrategy(TransportStrategy.SMTP)
                     .withConnectionConfig(ConnectionConfig.builder().withSmtpClientHostname("probe.example.test").build())
                     .withConnectionPoolConfig(ConnectionPoolConfig.builder().withCoreSize(0).build())
                     .withAsyncExecutionConfig(AsyncExecutionConfig.builder().withThreadPoolSize(1).withQueueCapacity(0).build())
                     .buildMailer();
             MailDispatcher dispatcher = new MailDispatcher(MAIL, live, live, mailer, STORAGE)) {
            dispatcher.startDispatching();
            await(live.completed, "the loopback relay accepted the invoice");
            check(live.submitted.equals(Set.of("confirmed", "lost-ack")) && live.held.equals(Set.of("failed-write")),
                    "Hold an accepted invoice if recording its success failed");
            MailSubmissionReceipt accepted = live.heldReceipts.get("failed-write");
            check(accepted != null && accepted.isFullyAcceptedForSubmission(),
                    "The hold must preserve the relay's acceptance even without a result observer");
            check(live.attempts.get(accepted.getEmailId()).getKey().equals("failed-write"),
                    "The receipt belongs to the held invoice's archived attempt");
            check(!live.heldReceipts.containsKey("lost-ack"), "A hold cannot overwrite an acknowledged submission");
            check(server.messages().size() == 3, "Submit each invoice only once");
            check(live.attempts.size() == 3 && live.submittedAttempts.size() == 2,
                    "A failed settlement still has an archived attempt");
            for (String id : live.submitted) {
                String attempt = live.submittedAttempts.get(id);
                check(live.attempts.get(attempt).getKey().equals(id), "The recorded submission points to this invoice's archive");
            }
            check(live.attempts.values().stream().anyMatch(claim -> claim.getKey().equals("failed-write")),
                    "Find the failed write by job ID without guessing from the subject");
        }
    }

    private static void holdWhenNoObservationIdCanBeCreated() throws Exception {
        Outbox outbox = new Outbox(1);
        outbox.enqueue("id-failure");
        try (Mailer mailer = MAIL.mailerBuilder().withTransportModeLoggingOnly(true)
                .withSendIdGenerator(() -> { throw new IllegalStateException("ID generator unavailable"); })
                .withAsyncExecutionConfig(AsyncExecutionConfig.builder().withThreadPoolSize(1).withQueueCapacity(0).build())
                .buildMailer();
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer, STORAGE)) {
            dispatcher.startDispatching();
            await(outbox.completed, "the application still owns a claim when no outcome could be created");
            check(outbox.held.equals(Set.of("id-failure")), "Hold an attempt that failed before observation");
            check(outbox.heldReceipts.isEmpty(), "There is no receipt before submission");
        }
    }

    private static void leaveTheTwentyThirdJobInTheDatabase() throws Exception {
        Outbox outbox = new Outbox(100);
        for (int id = 1; id <= 100; id++) {
            outbox.enqueue("item-" + id);
        }
        LocalTransport transport = new LocalTransport();
        try (Mailer mailer = mailer(transport, outbox);
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer, STORAGE)) {
            try {
                dispatcher.startDispatching();
                await(transport.busy, "both workers reached the transport");
                await(outbox.firstTwentyTwo, "twenty-two attempts were archived");
                check(outbox.pending.size() == 78, "Only 22 rows can be claimed");
                check(outbox.pending.peek().getKey().equals("item-23"), "The next job is still pending");
                check(outbox.archived.size() == 22, "No archive entry for a rejected twenty-third send");
            } finally {
                transport.release.countDown();
            }
            await(outbox.completed, "capacity returns drained the entire backlog");
            check(outbox.held.size() == 100 && outbox.submitted.isEmpty(), "An opaque transport supplies no SMTP acceptance");
            check(outbox.archived.size() == 100 && outbox.archived.equals(transport.sent),
                    "Each attempt was archived before submission using the same Message-ID");
            check(outbox.outcomes.equals(transport.sent), "There was one observed result per archived send");
        }
    }

    private static void wakeAnIdleDispatcherAndHoldFailures() throws Exception {
        Outbox outbox = new Outbox(3);
        LocalTransport transport = new LocalTransport();
        transport.release.countDown();
        try (Mailer mailer = mailer(transport, outbox);
             MailDispatcher dispatcher = new MailDispatcher(MAIL, outbox, outbox, mailer, STORAGE)) {
            dispatcher.startDispatching();
            await(outbox.empty, "the initial inspection found an empty outbox");
            outbox.enqueue("archive-failure");
            outbox.enqueue("send-failure");
            outbox.enqueue("good");
            dispatcher.workAvailable();
            await(outbox.completed, "the woken dispatcher settled each job");
            check(outbox.held.equals(Set.of("archive-failure", "send-failure", "good")), "Hold failures and unconfirmed submissions");
            check(outbox.submitted.isEmpty(), "A successful custom handoff cannot confirm SMTP acceptance");
            check(transport.sent.size() == 2 && transport.sent.equals(outbox.archived),
                    "An archive failure prevents submission, and a failed send is never replayed");
            dispatcher.close();
            outbox.enqueue("late");
            dispatcher.workAvailable();
        }
        check(outbox.pending.size() == 1, "Closing stops new claims");
    }

    private static Mailer mailer(LocalTransport transport, Outbox outbox) {
        transport.archive = outbox.archived;
        return MAIL.mailerBuilder()
                .withCustomMailer(transport)
                .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
                        .withThreadPoolSize(2).withQueueCapacity(20).rejectWhenFull().build())
                .withSendHandlers(MailSendHandlers.builder()
                        .withResultObserver(outcome -> outbox.outcomes.add(outcome.getInitialMessageId())).build())
                .buildMailer();
    }

    private static final class Outbox implements MailDispatcher.MailOutbox, MailDispatcher.AttemptArchive {
        final ConcurrentLinkedQueue<Map.Entry<String, Email>> pending = new ConcurrentLinkedQueue<>();
        final ConcurrentHashMap<String, UUID> claims = new ConcurrentHashMap<>();
        final Map<String, Map.Entry<String, UUID>> attempts = new ConcurrentHashMap<>();
        final Map<String, String> submittedAttempts = new ConcurrentHashMap<>();
        Throwable heldReason;
        final Map<String, MailSubmissionReceipt> heldReceipts = new ConcurrentHashMap<>();
        final CountDownLatch completed;
        final CountDownLatch firstTwentyTwo = new CountDownLatch(22);
        final CountDownLatch empty = new CountDownLatch(1);
        final AtomicReference<String> writer = new AtomicReference<>();
        final Set<String> submitted = ConcurrentHashMap.newKeySet();
        final Set<String> held = ConcurrentHashMap.newKeySet();
        final Set<String> archived = ConcurrentHashMap.newKeySet();
        final Set<String> outcomes = ConcurrentHashMap.newKeySet();

        Outbox(int jobs) {
            completed = new CountDownLatch(jobs);
        }

        void enqueue(String id) {
            enqueue(id, id);
        }

        void enqueue(String id, String subject) {
            Email email = MAIL.emailBuilder().startingBlank().from("orders@example.test").to("buyer@example.test")
                    .withSubject(subject).withPlainText("Local test").buildEmail();
            pending.add(Map.entry(id, email));
        }

        @Override public Optional<MailDispatcher.QueuedMail> claimNextDue(Instant now) {
            var job = pending.poll();
            if (job == null) {
                empty.countDown();
                return Optional.empty();
            }
            UUID token = UUID.randomUUID();
            claims.put(job.getKey(), token);
            return Optional.of(new MailDispatcher.QueuedMail(job.getKey(), token, "customer", job.getValue()));
        }

        @Override public void insertAttempt(String id, UUID claimToken, String accountId, Email email) {
            if (id.equals("archive-failure")) throw new IllegalStateException("Archive unavailable");
            check(accountId.equals("customer") && claimToken.equals(claims.get(id)), "Archive the current claim for this customer");
            check(archived.add(email.getId()), "Each attempt gets its own ID");
            attempts.put(email.getId(), Map.entry(id, claimToken));
            firstTwentyTwo.countDown();
        }

        @Override public void markSubmitted(String id, UUID claimToken, String messageId) {
            if (id.equals("failed-write")) throw new IllegalStateException("Status update failed");
            if (!claims.remove(id, claimToken)) return;
            submittedAttempts.put(id, messageId);
            check(submitted.add(id), "No duplicate completion");
            completed.countDown();
            if (id.equals("lost-ack")) throw new IllegalStateException("Commit acknowledgement lost");
        }

        @Override public void holdForReview(String id, UUID claimToken, MailSubmissionReceipt receipt, Throwable failure) {
            if (!claims.remove(id, claimToken)) return;
            writer.set(Thread.currentThread().getName());
            if (receipt != null) {
                heldReceipts.put(id, receipt);
            }
            heldReason = failure;
            check(failure != null && held.add(id), "Keep the original reason for review");
            completed.countDown();
        }
    }

    private static final class LocalTransport implements CustomMailer {
        final CountDownLatch busy = new CountDownLatch(2);
        final CountDownLatch release = new CountDownLatch(1);
        final Set<String> sent = ConcurrentHashMap.newKeySet();
        Set<String> archive;

        @Override public void sendMessage(OperationalConfig config, Session session, Email email, MimeMessage message) {
            check(archive.contains(email.getId()) && sent.add(email.getId()), "An archived attempt was submitted exactly once");
            busy.countDown();
            await(release, "the test released the blocked sends");
            if (email.getSubject().equals("send-failure")) throw new IllegalStateException("Synthetic failure");
        }

        @Override public void testConnection(OperationalConfig config, Session session) { }
    }

    private static void await(CountDownLatch latch, String description) {
        try {
            check(latch.await(20, TimeUnit.SECONDS), description);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new AssertionError(description, interrupted);
        }
    }

    private static void check(boolean passed, String description) {
        if (!passed) throw new AssertionError(description);
    }
}
