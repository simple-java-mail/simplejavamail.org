# Polar Meridian's dispatcher

This is the assembled application example for the [Polar Meridian case study](/case-studies/polar-meridian.html). Start in `PolarMeridianDispatcher.dispatchPending` and follow a single job from its database claim to its recorded result.

- [PolarMeridianDispatcher.java](PolarMeridianDispatcher.java): polling, permission checks, message preparation, dispatch decisions, attempt insertion, submission, result handling and stopping the polls.
- [PolarMeridianMailers.java](PolarMeridianMailers.java): factory-locked TLS policy, building the approved primary/backup/bulk Mailers, and exporting measured send stages.
- [OrderConfirmationComposer.java](OrderConfirmationComposer.java): the article's concrete conversion of a stored order-confirmation request into an SJM Email, with its Mailer and retention choice.
- [JdbcDispatchLimits.java](JdbcDispatchLimits.java): the shared PostgreSQL-backed admission check.
- [dispatch-limits.sql](dispatch-limits.sql) defines the minimal outbox, shared ledger and illustrative allocations.

## Connect it to your application

The dispatcher is assembled; your existing application supplies the `MailOutbox`, `MessagePreparation` and `AttemptArchive` adapters. Their contracts are documented beside the interfaces. They are intentionally not fake in-memory substitutes for durable storage, certificate validation or authorization.

Keep the configuration separate: SJM's builders configure the Email and Mailer (addresses, message protection, SMTP/TLS, pools and local workers). The application configures sending permissions, traffic classes, database-backed sending limits and archive retention. `ComposedMail` and `PreparedMail` are application classes that carry both kinds of information; they are not SJM APIs.

`sendingQuotaGroup`, for example `"eu-application-mail"`, is the Dispatcher's shared sending-limit group. All instances using that name and the same workload consult the same database counters. The application passes it to `SendLimits.tryAcquireOrDefer(...)` to select the `(sending_quota_group, workload)` database row. It is never passed to an SJM API, pool or SMTP server. `Retention` likewise controls the application archive, not a library setting.

`MessagePreparation.checkPermissions(job)` checks the requesting application's current sending permissions before `compose(job)` loads the request and constructs an Email. Composition returns a `ComposedMail` containing that Email, its permitted Mailer, the shared sending quota group and an approved retention rule. It supplies any required signing/encryption configuration; rehearsal applies that protection later. Use `Retention.EXACT_EML` for order confirmations and maintenance updates, and `METADATA_ONLY` for login codes, newsletters and other streams. Retention is not inferred from traffic priority or accepted unchecked from the requester.

For order-confirmation jobs, the application's `MessagePreparation` implementation connects the repository to the composer as follows. `orderConfirmations` is the application's repository for saved confirmation requests; `orderConfirmationComposer` is an `OrderConfirmationComposer` constructed with the SJM factory. This European deployment selects the SJM `orderConfirmationMailer` and the Dispatcher limit group `"eu-application-mail"`:

```java
@Override
public ComposedMail compose(Job job) {
    OrderConfirmation confirmation =
        orderConfirmations.loadByRequestId(job.requestId);
    return orderConfirmationComposer.composeOrderConfirmation(
        confirmation, orderConfirmationMailer, "eu-application-mail");
}
```

This is the order-confirmation implementation, not a catch-all for login codes, newsletters or maintenance updates. The application selects their corresponding composition logic while keeping the Dispatcher's `preparation.compose(job)` call unchanged. The helper constructs the Email with SJM; it does not implement authorization or load requests from a database. If the application uses a template engine, rendering the subject and body is only one part of composition.

For a bulk job, follow `reserveBeforePreparing`. Composition identifies the Mailer. A full local queue lets the dispatcher defer the claim before generating an attempt ID, signing, charging quota or writing the archive. A successful reservation holds a local place during that work. Leaving the block releases it even when the shared quota is exhausted. For urgent and routine work, `prepareAndSend` uses ordinary async submission and handles a possible rejection afterward.

`previewDeliveryRoutes` counts delivery addresses before signing or reading attachments. These routes must agree. `deferIfInsufficient` can put the claim back without an attempt ID or quota charge. A job that fits still needs a fresh check and an atomic charge after preparation. Keep the delivery and protection settings interchangeable across these routes.

After fixing a fresh Message-ID, the dispatcher calls `mailer.rehearse(email)`. `checkFinalMessage()` inspects that full rehearsal's effective message, actual envelope, size and protection, including factory defaults and Mailer configuration. It rejects logging-only Mailers for real requests. Preparation checks happen outside the send timeout, so bound template/certificate/storage work and measure it in the application's end-to-end target. No SMTP connection is made by rehearsal.

Quota accounting uses the rehearsed SMTP envelope, not just visible To/Cc headers. The `copying(...)` API retains override recipients, so the example preserves their occurrences without adding them again. Do not mutate the selected Mailer/Session/configuration while a job is being prepared or sent. Metadata-only sends use the original composed inputs after rehearsal; their later MIME rendering is not claimed to be byte-identical.

Configure reusable Mailers, their bounded worker queues and the `MailSendResultObserver` as shown in the article. `PolarMeridianMailers.productionFactory(deploymentSources)` adds locked STARTTLS, certificate-trust and server-identity requirements to the application's `ConfigLoader` before loading its snapshot. Those locks prevent conflicting customization within this factory, not deliberate use of a different factory. Sending permissions, partner approval and retention remain application decisions.

SJM rejects conflicting explicit connection declarations by default. Keep route-specific hosts and credentials out of shared factory defaults, or supply matching values in the article's builders. Remove obsolete trust exceptions at their sources. Review the intended route before choosing the advanced [override policy](https://www.simplejavamail.org/configuration.html#connection-conflicts).

Pass the same bounded `observationWorkers` executor as `completionWorkers` here. Configure it to throw on rejection. The observer updates the archive. The dispatcher uses `send.getOutcome()` to update the job independently. If the executor rejects the task, the dispatcher logs the attempt ID and leaves the claim and charge intact. Keep database writes, including incident reporting, off the sending thread. An accepted task can try a guarded hold and report a failed observation ID generator or result write. Match the unfinished claim, its owner and token before changing the row. If the hold also fails, reconcile the claim before considering another send.

### Build the approved relay relationship

After configuring the three builders as in the article, construct the Mailers before starting dispatch:

```java
PolarMeridianMailers.Mailers configured = PolarMeridianMailers.build(
    urgentABuilder, urgentBBuilder, bulkBuilder,
    FailoverPolicy.builder().build(), observationSink, observationWorkers);
Mailer orderConfirmationMailer = configured.urgent;
List<Mailer> mailers = configured.all();
```

Only `configured.urgent` accepts urgent jobs; it owns ten workers and twenty waiting slots. `configured.backup` provides B's separately pooled connection when permitted, without another executor handoff. Both endpoints must be approved for the same message, envelope recipients, sender and transport requirements. Keep any ordinary templates consistent on these destinations; destination selection uses the selected Mailer's own templates, not A's ordinary defaults carried over to B. Exact archived EML remains authoritative and is not rewritten or signed again.

The default policy stops on authentication and certificate-verification failures. Pool/rate waiting, preparation failures and uncertain submission never authorize routing elsewhere. Connection failure can select the approved backup before provider submission; the same operation retains its deadline, cancellation control, observer, Message-ID and application quota charge. Once submission begins, no automatic replay occurs. A due successful recheck lets later work use A again.

`recordTimings(outcome, metrics::recordDuration)` exports fixed stage labels and present durations, including measured zero. Absent diagnostics or unmeasured stages produce no fabricated sample. Store connection history with the restricted attempt outcome; recipient addresses, attempt IDs and raw exception text do not belong in metric labels.

Then construct and start the dispatcher:

```java
PolarMeridianDispatcher dispatcher = new PolarMeridianDispatcher(
    mail, outbox, preparation, new JdbcDispatchLimits(dataSource, dispatcherInstanceId), archive,
    observationWorkers, failure -> log.error("Dispatcher needs attention", failure),
    Clock.systemUTC());
dispatcher.start();
```

Each workload has its own polling task, running one job per pass. The 20ms polling delay is illustrative, not a throughput guarantee. Tune polling, database timeouts, preparation concurrency and upstream margins together. Use a finite, bounded-time database connection pool; do not share an exhausted bulk-only resource with urgent processing.

## What the quota code does

Use the same database and the same dispatcher instance ID for outbox claims and for `JdbcDispatchLimits`. The [schema](dispatch-limits.sql) includes the outbox columns the limiter needs. See `PolarStorage` in the [runnable example](/patterns/polar-meridian.html#shared-sending-limits) for the corresponding claim and settlement operations.

The dispatcher checks a job twice.

1. `deferIfInsufficient` uses the recipient count from the envelope preview. If the job fits and has its turn, the method returns `false`. The dispatcher can prepare the message. No shared quota has been charged or reserved.
2. `tryAcquireOrDefer` uses the count from the full rehearsal. Another dispatcher may have spent the available allowance during preparation. Only a job that still fits and has its turn gets a charge and an attempt ID recorded in the same transaction.

Each check locks the pre-provisioned `(sending_quota_group, workload)` row and checks the job’s owner and token. It reads the database clock after both locks. Either check can return the unsent job to the outbox with the count it just checked in `waiting_recipients`, or mark it expired if its deadline has passed. A deferral releases any reserved place on the local Mailer.

### Why the older job sometimes waits

Suppose a statement needs two places and an invoice needs one. If the statement fits the remaining daily budget, the invoice waits for it even if one place is free right now. If the statement cannot fit the daily remainder, the invoice may use it. The statement keeps its original age and gets priority again when it fits. A continuous shortage can still outlast its deadline.

The example uses `created_at` and then `id` to order requests within a quota group and workload. `waiting_recipients` records the cost on the previous deferral. If the next attempt succeeds at the quota check, it pays for the newly rehearsed envelope. A request that exceeds an enabled limit on its own goes to review. A zero allocation pauses the workload.

After a worker reclaims a waiting job, `priority_until` protects its turn for up to thirty seconds while it prepares the message. This interval is independent of the job deadline and the Mailer’s send timeout. A slower worker may still submit if its claim is valid and the job still fits. Losing priority never releases its claim. A local reservation refusal, a hold or expiry clears the wait. No transaction spans signing, archiving or SMTP.

Workload allocations are separate, so bulk cannot spend the urgent allocation. Their sums must fit the messaging team's allocation to this service, accounting for every other sender using the upstream quota. The examples do not configure AWS, automatically discover provider quotas or promise extra SMTP capacity. A sending quota group is a shared accounting key, not a pool or cluster UUID.

These are **application admission limits**. SJM's recipient/message rules can pace submissions within one factory, but neither they nor bounded local queues coordinate separate processes. The shared database ledger, relay-side enforcement and operational margin remain necessary. Switching to B does not acquire another application charge or reset allowance.

Successful charges remain counted until 24 hours after completion, conservatively covering time spent queued before SMTP. Unfinished, failed or uncertain attempts remain charged pending investigation. Only `outcome.getAdmissionRejectionReason() == QUEUE_FULL` earns an automatic refund. The Mailer refused this specific operation before execution. A rejection thrown by a nested send could refer to a different email. Reconcile outstanding charges against durable attempt and relay evidence before allowing another send.

The ledger query favours an inspectable example over optimized high-volume accounting. Profile it with real retention and concurrency, and use tested rollups or a dedicated shared limiter if it becomes a bottleneck. Do not infer the article's throughput from this sample.

## Queue and failure handling

The outbox atomically claims only due, unexpired work. Updates must match the current owner and claim token. Deferring a request keeps its original deadline. The PostgreSQL example marks known-unsent work `EXPIRED` when the owner returns it after that deadline or a poll finds that the deadline has passed. Submitting the same request ID again leaves that record in place.

An old `CLAIMED` job needs reconciliation. A process could have died after SMTP acceptance and before recording the result. The passage of time alone cannot tell the dispatcher whether it is safe to send again.

Preparation failures hold the job before submission. Missing or invalid certificates never cause plaintext fallback. If a bulk reservation is unavailable, the dispatcher defers for one second without an attempt. A later `QUEUE_FULL` at ordinary admission refunds the known-unsent charge and defers for five seconds. Only a clean operation with full acceptance marks the request submitted. The dispatcher passes any available receipt and archived attempt ID to `holdForReview` alongside the failure. Even if the observer missed the result, the job can show `HELD` and `ACCEPTED` together after cleanup failed. Partial or unknown acceptance and missing receipts also require review. The example deliberately avoids automatic recipient retries.

The application archive and the quota ledger are separate concerns. Failure to insert an attempt prevents its send; uncertain database failures after a charge leave that charge for review.

## Retaining the attempted communication

`AttemptArchive.insertAttempt()` receives `AttemptEvidence`. Its `envelope` comes from `rehearsal.getDeliveryEnvelope()` and keeps the sender, ordered recipients and individual notification choices, shared notifications and envelope ID, mandatory DSN support, onward TLS and the choice to continue after rejection. It also records the encoded size. The attempt Message-ID and business-event ID connect it to the request. `getEmlBytes()` is empty for metadata-only messages. Recipients and metadata still require restricted access.

For retained messages, `mail.integration().finalizeForQueue(rehearsal)` keeps the prepared message and its delivery envelope together. The dispatcher takes its archive copy from that exact Email. The helper adds a final CRLF to a composed message if needed, rejects bare CR or LF and refuses top-level Bcc, Resent-Bcc and Content-Length headers. Use a separate approved envelope for hidden recipients. Ravi also checks for an explicit `withBounceTo(...)` sender because both relays must use the same return address.

Use `mail.emailBuilder().startingFromExactEml(archivedBytes).withDeliveryEnvelope(savedEnvelope).buildEmail()` to inspect a retained message later. The exact send skips a second template or signing pass, so approve the retained content for both relays. The archive encrypts and commits its copy before submission. The observer calls `recordOutcome()` on the same archive adapter to update that attempt by Message-ID, including failures. Outcome writes must be thread-safe and idempotent. These submission records can complement corporate journaling. They cannot establish delivery or legal compliance.

Implement storage encryption, access auditing and retention in the archive adapter. Retaining encrypted S/MIME without an approved means of decrypting it later is not a readable long-term record: arrange archival key access or a separately protected readable record under the company's records policy. Private signing keys and passwords must not be serialized as archive content.

When inspecting a recovered archive, check the exact value the application consumes through `getInspection()`. A signature status for the selected plain-text body does not approve every header or attachment, and mathematical validity does not establish a trusted partner. The [partner-document workflow](https://www.simplejavamail.org/security.html#section-inspecting-received-protection) adds explicit approved signing keys and process-or-hold requirements. Keep an exact archive as original bytes; reconstructed interpreted Email output does not promise continuing old signatures.

On shutdown, call `dispatcher.stopAndAwait()`, close the primary, supplied backup and bulk Mailers in `configured.all()` order, then shut down and await `observationWorkers`. Closing A does not close a borrowed B. A failed wait is an operational failure, not permission to pretend all work finished. In-flight result callbacks may still use the outbox, archive and quota database until the executor drains.

Stop polling and wait for `stopAndAwait()` to return before closing the primary, failover and bulk Mailers. Then drain the result workers before closing storage. Stop at a failed drain and investigate while the next resource is still available.

The archive observer and dispatcher share a bounded executor in the example. Each send can enqueue two tasks. Slow archive writes can delay or crowd out job updates, so monitor rejections and unfinished claims. The dispatcher keeps its storage stage before attaching the warning. The dispatcher reads `getOutcome()` once. It can keep an acceptance receipt alongside a cleanup failure even if the timings are missing.

## Verification and further work

Save the receipt’s Message-ID with the job when marking it submitted. The dispatcher assigned this ID before archiving the attempt. A full queue can leave several copies under the same request ID, and the archive observer may still be waiting to write its result. The Docker example joins the job to its submitted attempt before comparing the retained copy with the relay’s bytes.

The focused tests under `tests/journal-examples/` exercise real offline MIME/S/MIME preparation, simulated send outcomes and JDBC accounting on an in-memory H2 database. They cover selective retention, restoration of archived delivery instructions, unsafe headers, rejected preparations, failed ID generation, callback rejection and archive/result failures. Use the Docker example to exercise the application with PostgreSQL and SMTP fixtures.

`PolarMeridianMailersTest` also uses the Java checkout's public `testutil.smtp` fixtures on loopback: A's failed greeting selects B, retained bytes and envelope stay intact, later work returns to A, and loss of the final acceptance reply does not replay through B. It checks locked-policy conflicts and absent-versus-zero timing measurements offline. The wire fixtures use plain SMTP, not production TLS; no external mail is sent.

Before deployment, implement and test the application adapters, PostgreSQL concurrency, outages/recovery, permissions, certificate/PKI validation, encrypted storage, callback rejection and fleet shutdown in your own environment. The example is not a substitute for those integrations.

References: [PostgreSQL row locking](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS), [database clock functions](https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT).
