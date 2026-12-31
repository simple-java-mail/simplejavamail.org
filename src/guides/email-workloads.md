---
title: "Tactical Patterns"
navigationTitle: "Tactical Patterns"
description: "From one email to a million: find a focused solution for scheduled batches, competing priorities, customer-owned servers and recovery after failure."
permalink: "/email-workload-field-guide.html"
typora-root-url: ..
typora-copy-images-to: ../assets/guides/email-workloads
---

Start with the deadline and the consequence of missing it, not the connection-pool size. A million newsletters spread over a day and a hundred login codes needed right now ask for different designs.

The numbers below are **illustrative design inputs, not benchmarks**. Unless stated otherwise, each message has one envelope recipient. A message addressed to ten people is still one message, but consumes ten recipient attempts. [SMTP acceptance is not proof that any of them received it](/analyzing-send-results.html#section-get-receipt).

| What needs doing? | Where it belongs |
| --- | --- |
| Compose, protect and submit messages; bound local asynchronous work; reuse connections; inspect submission results | Simple Java Mail |
| Keep jobs across restarts; decide priority, expiry and retry timing; coordinate quotas across servers | Your application |
| Accept submissions within its limits and attempt onward delivery | Your SMTP service |

The [API reference](/sending-and-execution.html) explains the settings. The [case studies](/case-studies.html) assemble them into larger applications. Here, choose the smallest pattern that meets your target. The snippets use reusable Mailers; a `MailerRegularBuilder` parameter means a builder whose [SMTP address, credentials](/configuration.html#section-programmatic-api-common) and [transport security](/security.html#section-security-routes) you have already configured.

[Download the Java examples](/assets/guides/email-workloads/FieldGuideExamples.java) and their [usage notes](/assets/guides/email-workloads/README.md). They demonstrate the calls below, not a ready-made queue or Dispatcher.

## Choose the sending shape

### A few emails a day

<p class="field-guide-goal"><strong>Target:</strong> Send about twenty confirmations a day without making an HTTP request wait for SMTP; acknowledge the request within two seconds.</p>

At this volume, a connection pool may buy you very little. Build [one reusable Mailer](/configuration.html#section-reusable-mailer) and start with direct sending. If the confirmation must survive a restart, [save a mail job with the business transaction](/case-studies/polar-meridian.html#leonie-places-her-order-and-ravi-gets-to-work) and let a background worker claim it. Moving work to another thread alone does not make it durable.

Once that worker has claimed a job and constructed its `Email`, a blocking send is perfectly reasonable:

```java
static MailSubmissionReceipt submitOne(Mailer mailer, Email email) {
    return mailer.sync().sendMail(email);
}
```

*Let the request finish; a background worker waits for SMTP and records the result.*

This returns a [submission receipt](/analyzing-send-results.html#section-get-receipt) on success; a failed submission can throw an exception carrying receipt facts too. Record the result against the job before choosing whether to retry. If losing an occasional notification is acceptable, an [asynchronous send](/sending-and-execution.html#section-send-execution) may be enough, but someone still needs to inspect its completion.

Try the [transactional outbox application](/patterns/transaction-outbox.html) to follow a saved order through to its recorded email result.

### A nightly invoice run

<p class="field-guide-goal"><strong>Target:</strong> Submit 5,000 invoices between 08:00 and 08:30, preserving progress if the run fails.</p>

That needs an average of about **2.8 messages per second**, including connection setup and failures. Before adding concurrency, measure a [sequential batch over one connection](/sending-and-execution.html#section-not-reusing-connections):

```java
static void submitInvoiceBatch(Mailer mailer, Iterable<Email> invoices) {
    mailer.sync().sendMailsInSimpleBatch(invoices);
}
```

*Reuse one connection before introducing a pool.*

The iterable can produce messages as needed rather than allocating all 5,000 upfront. The batch stops at the first failure; it does not return a receipt list for every invoice. Use the [completion observer](/sending-and-execution.html#section-mail-send-observer) to record attempted messages, and resume from the resulting job state—not from invoice number one.

A simple batch holds its connection between messages. [Long pacing pauses](/sending-and-execution.html#section-sending-limits) may therefore run into the relay's idle timeout. If the run is mostly waiting for permission to send, separately scheduled sends may suit it better. Any configured [whole-operation deadline](/sending-and-execution.html#section-send-deadlines) must also allow the batch to finish.

For a restartable run, a useful failure rehearsal is to reject invoice 101: the next run should neither repeat the hundred known submissions nor skip invoices that were never attempted.

The [restartable batch application](/patterns/restartable-batch.html) lets you stop a run, inspect its checkpoint and resume without starting from invoice one.

### A million before the deadline

<p class="field-guide-goal"><strong>Target:</strong> Decide whether one million one-recipient messages fit the agreed sending window before buying more connections.</p>

The arithmetic changes sharply with the deadline:

| Sending window | Minimum average submission rate |
| --- | ---: |
| 24 hours | 11.6 messages/second |
| 4 hours | 69.4 messages/second |
| 1 hour | 277.8 messages/second |

If your approved upstream limit is 100 recipients per second, the one-hour target is impossible on that route. Even without interruptions, a million recipients need at least **2 hours, 46 minutes and 40 seconds**. Connections cannot negotiate that limit away; [local sending limits](/sending-and-execution.html#section-sending-limits) help pace attempts within the capacity you actually have.

For a rough concurrency estimate, multiply the required rate by the measured time an attempt occupies a connection. At 277.8 attempts/second and an assumed 0.2 seconds per attempt, that's about 56 concurrent attempts. This is a starting estimate, not a pool recommendation: attachment sizes, slow replies, recipient counts and retries change it. Measure the actual messages against a representative fixture, then against an authorized test route.

<p class="field-guide-return"><a href="#scenario-directory">Find another scenario ↑</a></p>

## Control arrival and contention

### The producer outruns SMTP

<p class="field-guide-goal"><strong>Target:</strong> Allow four asynchronous workers and at most twenty waiting jobs, without building an unlimited in-memory backlog.</p>

The producer can enqueue much faster than the relay can accept mail. [Bound that queue](/sending-and-execution.html#section-async-queue), and decide what happens when it fills. With the optional [batch module](/modules.html#batch-module) installed, this configuration separates worker capacity from [SMTP connections](/sending-and-execution.html#section-reusing-connections):

```java
static Mailer boundedPool(MailerRegularBuilder smtpBuilder) {
    return smtpBuilder
        .withAsyncExecutionConfig(smtpBuilder.getAsyncExecutionConfig().toBuilder()
            .withThreadPoolSize(4) // four active asynchronous jobs
            .withQueueCapacity(20) // twenty more may wait in memory
            .rejectWhenFull()
            .build())
        .withConnectionPoolConfig(smtpBuilder.getConnectionPoolConfig().toBuilder()
            .withCoreSize(0) // no permanently warm connections
            .withMaxSize(2) // at most two pooled connections
            .build())
        .buildMailer();
}
```

*Stop admitting more work before the relay's slowdown becomes your heap problem.*

A worker waiting for a pooled connection still occupies a worker slot. Four workers can hold only two simultaneous SMTP conversations when the pool permits two connections.

With one worker and zero waiting places, [starting the next send inside a completion callback](/sending-and-execution.html#section-inline-completion) can still find the worker busy. Use one [grant listener](/sending-and-execution.html#section-invoice-grant) per workload and return `PullResult.CONTINUE` to ask for the next place. A [delayed retry](/sending-and-execution.html#section-retry-contention) competes for a place when it comes due.

If the Mailer is full, [check the outcome of that submission](/analyzing-send-results.html#section-async-results). When `outcome.getAdmissionRejectionReason() == QUEUE_FULL`, the Mailer turned this email away before execution. [Polar Meridian](/case-studies/polar-meridian.html#noor-takes-a-relay-offline-does-urgent-mail-keep-moving) leaves the job pending and schedules a later turn. A rejection thrown inside a callback can refer to a different send. Check the original outcome before deciding whether to try again.

Thousands of callers constructing large attachments before submission can still exhaust memory. If you already know which Mailer will send each job, you can [hold a place before loading the attachment](/sending-and-execution.html#section-pull-dispatch). To leave the next job in storage while all connections are busy, use [`onAdmissionGrantedWhenPoolHasRoom`](/sending-and-execution.html#section-pool-grant) as [RelayDesk does for customer replies](/case-studies/relaydesk.html#when-a-customer-s-pool-has-room).

Already running a scheduled sweep? [`reserveIfPoolHasRoom()`](/sending-and-execution.html#section-scheduled-reservation) lets your scheduler try once for each customer and move on when a route is busy. In the [downloadable examples](/assets/guides/email-workloads/FieldGuideExamples.java), `registerInvoicesPaused` and `runScheduledTurn` both use `invoiceDispatcher`. For the listener, connect the outbox to `wakeUp()` and then call `resume()` to start checking. Follow the [claim token](/integration-toolbox.html#section-track-claim) from the moment the dispatcher takes an invoice to the result write. An older worker’s reply must never settle a newer claim.

The [event-driven communications application](/patterns/event-communications.html) shows how a broker and a bounded worker handle the backlog together.

### The service allows thirty a minute

<p class="field-guide-goal"><strong>Target:</strong> Pace local attempts to thirty messages per minute instead of spending the whole minute's capacity in one burst.</p>

For a limit expressed in messages, use a [message-rate rule](/sending-and-execution.html#section-sending-limits). A service counting recipients needs a recipient-rate rule instead:

```java
static Mailer pacedMailer(MailerRegularBuilder smtpBuilder) {
    return smtpBuilder
        .withSendingLimitsConfig(smtpBuilder.getSendingLimitsConfig().toBuilder()
            .withMessageRateLimit(30, Duration.ofMinutes(1))
            .withRateLimitGroup("transactional-account")
            .withRateLimitBurstsAllowed(false)
            .build())
        .buildMailer();
}
```

*Spread local attempts out rather than turning a minute's quota into a burst.*

Mailers built by the **same `SimpleJavaMail` factory**, with the same group and compatible rules, share this local rate history. A new factory or JVM does not share it. This is not a persisted daily quota or a fleet-wide agreement with the provider.

The limiter counts attempted submissions, not successful inbox deliveries. Once the provider send begins, a rejection or uncertain result does not refund that attempt. Waiting for the rate limit also occupies the sending worker; ordinary pooled sends wait before claiming a connection, while an open-connection batch already holds one. See the [local sending-limit semantics](/sending-and-execution.html#section-sending-limits) before combining the settings.

### Login codes behind a newsletter

<p class="field-guide-goal"><strong>Target:</strong> Keep the 99th-percentile queue wait for login codes below five seconds while sending a 300,000-recipient newsletter.</p>

A ninety-second login code should not spend eighty seconds waiting for bulk mail. Give urgent jobs their own scheduling priority and expiry check. Reserve enough upstream rate and daily quota for them in your Dispatcher; separate executors and connection pools can prevent bulk work from occupying every local slot, but they cannot create additional provider capacity.

Suppose the shared account permits 100 recipients per second. Limiting bulk work to 80 leaves 20 for urgent requests; the newsletter then needs at least **62.5 minutes**. That split is application policy, enforced across the sending fleet—not a Simple Java Mail priority setting. The application must also protect urgent work from exhaustion of any rolling daily quota.

With a shared outbox, [pull one job when both resources have room](/sending-and-execution.html#section-pull-dispatch) and let the database choose a login code first. Use a finite queue to limit how far ahead the dispatcher reads. A later arrival cannot overtake newsletter emails that already have a place. Keep dedicated workers and pools if that wait would miss your target.

[Polar Meridian's Dispatcher](/case-studies/polar-meridian.html#getting-mail-jobs-to-share-not-compete) demonstrates the surrounding scheduling. Use Simple Java Mail for the resulting send, and measure queue wait separately from its [preparation, connection wait and SMTP time](/analyzing-send-results.html#section-send-timings).

<p class="field-guide-return"><a href="#scenario-directory">Find another scenario ↑</a></p>

## Separate connections deliberately

### Three replicas share one account

<p class="field-guide-goal"><strong>Target:</strong> Keep a shared SMTP account within its connection and rate limits when the application scales from one instance to three.</p>

[Pool settings](/sending-and-execution.html#section-reusing-connections) are local. Three application instances, each with two pools capped at five connections, can open **thirty connections**, not five. If each instance has four asynchronous workers, that's twelve workers across the fleet; the connection maximum and active-worker count still describe different resources.

The same multiplication applies to [independent local rate histories](/sending-and-execution.html#section-sending-limits). Three instances configured for thirty attempts per minute can collectively attempt ninety. Assigning the same group name does not turn those JVMs into a distributed limiter.

Divide the permitted capacity between instances, or coordinate admission centrally. Include rolling deployments: old and new instances overlap. Then inspect actual connection counts and quota consumption, rather than assuming that an autoscaling setting describes either.

### Customers bring their own servers

<p class="field-guide-goal"><strong>Target:</strong> Let customer B continue sending when customer A's credentials stop working, without sending A's mail through B's servers.</p>

Keep each customer's approved SMTP configuration and reusable Mailers separate. If you use pooling, distinct [cluster keys](/sending-and-execution.html#section-clustering) prevent those customers' connections from being grouped together:

```java
static Mailer customerMailer(
        MailerRegularBuilder customerSmtpBuilder, UUID customerClusterKey) {
    return customerSmtpBuilder
        .withConnectionPoolConfig(customerSmtpBuilder.getConnectionPoolConfig().toBuilder()
            .withClusterKey(customerClusterKey)
            .withCoreSize(0)
            .withMaxSize(2)
            .build())
        .buildMailer();
}
```

*Reuse a customer's permitted connections without borrowing another customer's route.*

Keep the key in your customer configuration and use it consistently for that customer's equivalent relays. It is a connection-group identifier, not an authorization check or a data-security sandbox. Your application must still check whose message it is, select permitted routes and schedule customers fairly.

When A's credentials fail, hold A's jobs while its administrator supplies replacements. [Build replacement Mailers from the new configuration](/configuration.html#section-config-snapshot); B's working server is not a fallback. [RelayDesk](/case-studies/relaydesk.html) takes this through onboarding, credential replacement and customer-specific protection requirements.

Try the [RelayDesk Docker application](/patterns/relaydesk.html) to break one customer's route and check that another customer's mail keeps moving.

### One hostname or two relays

<p class="field-guide-goal"><strong>Target:</strong> Reuse or balance connections only across SMTP routes that are genuinely interchangeable for the message.</p>

Two server addresses are not automatically two eligible destinations:

| What you were given | A reasonable starting point |
| --- | --- |
| One managed SMTP hostname | [One reusable Mailer](/configuration.html#section-reusable-mailer); the service operator manages the servers behind it |
| Two equivalent, approved relays | [Register both Mailers in one cluster](/sending-and-execution.html#section-clustering) with matching pool settings |
| EU-only and US-only routes | Separate groups; select the permitted region before submitting |
| Different customers' servers | Separate configuration and groups; no cross-customer fallback |

Build the intended Mailers before starting the workload. Shared cluster membership lets eligible Mailers use registered connections; it does not decide which region or customer is allowed to handle a message. For outage-driven routing, configure [connection failover](/smtp-connection-failover.html) explicitly. It stops before any submission replay; after provider entry, [inspect the attempt's result](/analyzing-send-results.html#section-retry-decisions) before deciding on a later retry.

The [clustering reference](/sending-and-execution.html#section-clustering) covers registration and shared pool settings. You don't need that machinery just because a managed hostname resolves to multiple backend servers.

### The primary relay is unavailable

<p class="field-guide-goal"><strong>Target:</strong> Keep submitting through an approved alternative during an outage, then return to the primary without replaying accepted mail.</p>

Configure the relationship on the primary Mailer. A connection failure can move the current, still-unsubmitted Email to the other Mailer; a full pool or a rate-limit wait cannot.

```java
static Mailer failoverMailer(SimpleJavaMail mail, Mailer alternative) {
    return mail.mailerBuilder()
        .withSMTPServer("primary.example.org", 587)
        .withTransportStrategy(TransportStrategy.SMTP_TLS)
        .withFailoverMailer(alternative, FailoverPolicy.builder()
            .withPrimaryRecheckInterval(Duration.ofSeconds(30))
            .build())
        .buildMailer();
}
```

*Borrow an independently configured Mailer; keep ownership of its shutdown in your application.*

A fails, B takes work immediately, and A is reconsidered after the configured interval. B keeps its own sending rates, credentials, ordinary Email templates and message protection. A's mandatory message locks still apply. A due recheck belongs to one operation; other eligible sends can continue through B. A lazy batch may move its untouched remainder back to A between emails, without restarting the iterator.

The [failover walkthrough](/smtp-connection-failover.html) includes the ownership matrix, named/locked configuration, expired-certificate opt-in and recovery output. Once submission starts, failover does not replay through another destination. A separate [mail-send retry policy](/mail-send-retries.html) can replay a safely refused temporary whole-envelope submission on the selected destination. [Use an observer and your job queue](/smtp-connection-failover.html#section-retry) for broader or durable retry decisions after terminal completion; unknown acceptance needs a different decision from connection refusal.

### Only the failover relay should copy operations

<p class="field-guide-goal"><strong>Target:</strong> Add a relay-specific header and maintainer copy only when that destination actually sends.</p>

Put those [Email defaults](/configuration.html#section-config-mailer) on the failover Mailer itself. Its template is not layered on top of the primary's ordinary template:

```java
static Email failoverTemplate(SimpleJavaMail mail) {
    return mail.emailBuilder().startingBlank()
        .withHeader("X-Relay", "secondary")
        .withRecipients(mail.recipientBuilder().withAddress("mail-operations@example.org")
            .withType(Message.RecipientType.BCC).build())
        .buildEmail();
}
```

*Configure this template with `withEmailDefaults(...)` on the selected alternative.*

The BCC is a real delivery, with confidentiality and recipient-quota implications, not merely an alert. It appears only when this Mailer is selected, including through a cluster. An archive recipient that must always be included needs a [mandatory message lock](/smtp-connection-failover.html#section-ownership), not an ordinary default on the primary. Exact emails bypass ordinary templates.

### An approved route must keep its archive copy

<p class="field-guide-goal"><strong>Target:</strong> Allow an operations-managed alternative without letting application customization remove the mandatory archive recipient.</p>

Central configuration can provide `simplejavamail.locked.failover.mailer=secondary`, independently define and lock secondary's connection settings, and retain `simplejavamail.locked.defaults.bcc.address=archive@example.org` on the initiating factory. The [named-configuration walkthrough](/smtp-connection-failover.html#section-named) shows the complete properties.

Switching destinations does not edit the primary's locked hostname. It selects an approved, separately configured destination. The archive requirement survives, together with any compatible requirements on traversed Mailers. Ordinary Java customization cannot replace a locked route with an unrelated Mailer, even one using the same hostname. This is not a sandbox against application code deliberately choosing another factory.

### The primary certificate expires

<p class="field-guide-goal"><strong>Target:</strong> Continue through a separately verified alternative without trusting an expired certificate or treating bad credentials as an outage.</p>

Choose the certificate exception independently from authentication:

```java
static FailoverPolicy certificateIncidentPolicy() {
    return FailoverPolicy.builder()
        .withFailoverOnCertificateVerificationFailure(true)
        .withFailoverOnAuthenticationFailure(false)
        .build();
}
```

*Permit a different destination, not weaker TLS verification.*

Both destinations still apply their own certificate and hostname checks. If secondary's certificate is also invalid, it cannot send either. The incident remains visible in logs and observed connection history even if the email succeeds. Read the [failure policy reference](/smtp-connection-failover.html#section-policy); do not globally disable verification to avoid an outage.

### The primary recovers during a large batch

<p class="field-guide-goal"><strong>Target:</strong> Move the untouched remainder back to the primary without restarting the source or resending completed emails.</p>

Keep one lazy `sendMailsInSimpleBatch(...)` operation. While primary is unavailable, secondary sends under its own message and recipient limits. When a recheck becomes due, one operation tries primary; other sends can continue using secondary. After successful acquisition, the batch switches at an email boundary, after the previous email and its required observer handoff finish.

The iterator is opened once. Failed rechecks can leave the existing secondary connection in use. Each destination keeps its own recent rate-limit history, so recovery cannot reset its allowance. [Batch recovery](/smtp-connection-failover.html#section-batches) can switch between emails. A `withOpenConnection` callback stays on the connection it first acquired and runs once. If you also configure a [mail-send retry policy](/mail-send-retries.html), an eligible refusal can trigger another submission on the retained connection. Allow for the relay’s idle timeout during the wait.

### The customer rotates credentials

<p class="field-guide-goal"><strong>Target:</strong> Resume waiting jobs after verifying a customer's replacement credentials. Keep other customers sending throughout.</p>

The administrator has changed the password, but your existing Mailer and pooled connections still belong to the old configuration. Stop forwarding work to that registration and [wait for its running handlers](/sending-and-execution.html#section-retiring-a-listener) with `registration.closeAsync()`. Then [drain the old Mailers](/sending-and-execution.html#section-mailer-lifecycle). [RelayDesk’s Docker example](/patterns/relaydesk.html#independent-workers-and-route-replacement) changes a password while the old connection is sending a reply.

The new password can work even if the account cannot send to a partner. A test-inbox redirect can also give you a green light for the wrong mailbox. Run an [authenticated recipient probe](/debugging.html#section-probe-recipients) on each replacement and compare the addresses the relay actually saw with the sample the customer approved.

Build the sample with an explicit return address (`withBounceTo`) and one entry per approved mailbox in delivery order, including any required copies. Check the [delivery preview](/debugging.html#section-preview-envelope) first. Keep the approved routes and their settings stable while checking them. The preview reserves nothing, so compare the actual results too.

```java
static void verifyReplacement(Mailer replacementMailer, Email approvedSample) {
    var sender = approvedSample.getBounceToRecipient();
    if (sender == null) {
        throw new IllegalArgumentException("Use withBounceTo(...) to supply the approved return address.");
    }
    var expected = approvedSample.getRecipients().stream()
            .map(Recipient::getAddress).collect(Collectors.toList());
    var preview = replacementMailer.previewDeliveryEnvelope(approvedSample);
    var planned = preview.getRecipients().stream().map(Recipient::getAddress).collect(Collectors.toList());
    if (!sender.getAddress().equals(preview.getSender()) || !expected.equals(planned)) {
        throw new IllegalStateException("Check redirects and archive copies before contacting the relay.");
    }
    var report = replacementMailer.sync().probe().withAuthentication().recipients(approvedSample);
    if (!report.isSuccessful()) {
        throw new IllegalStateException("Check the login, sender and recipient permissions. " + report);
    }
    var tested = report.getRecipientResults().stream()
            .map(reply -> reply.getEnvelopeAddress()).collect(Collectors.toList());
    if (!sender.getAddress().equals(report.getEnvelopeSender()) || !expected.equals(tested)) {
        throw new IllegalStateException("The sample changed. Check the return address, redirects and archive copies.");
    }
}
```

*Check the login and the sample addresses without uploading a customer message.*

The probe opens a fresh connection without sending any email or warming the pool. Follow it with a controlled test email to check content policy and delivery. If either check fails, keep the route paused. On success, publish the new registration created with `registerPaused()` and call `resume()` to find jobs saved during the handover. Review an earlier attempt with uncertain acceptance separately before considering a resend. [RelayDesk's replacement flow](/case-studies/relaydesk.html#update-kestrel-s-settings-without-stopping-juniper) shows the handover.

<p class="field-guide-return"><a href="#scenario-directory">Find another scenario ↑</a></p>

## Prepare before submission

### The PDF fits, but the email does not

<p class="field-guide-goal"><strong>Target:</strong> Detect an oversized invoice before submitting it, using the complete encoded message rather than the PDF's file size.</p>

The customer accepts attachments up to a certain size, but its relay limits the whole email. [MIME encoding](/email-composition.html#section-content-transfer-encoding), headers, other attachments and any signing or encryption all contribute. Measure the prepared message:

```java
static long preparedBytes(Mailer mailer, Email email) {
    return mailer.rehearse(email).getEncodedSize();
}
```

*Measure what would be sent, not just what was attached.*

[Rehearsal](/debugging.html#section-email-validation) applies the Mailer's configuration and prepares the message offline. If it exceeds the Mailer’s [maximum email size](/debugging.html#section-maximum-emailsize), `rehearse` throws `EmailTooBigException` before this helper can return a byte count. Otherwise, compare the result with the relay's advertised `SIZE` maximum, when known. A [probe](/debugging.html#section-smtp-capabilities) can help during onboarding, but the actual sending connection determines the current server limit.

For the managed Angus transport, an oversized message is rejected before `MAIL FROM` when that connection advertises a usable maximum. [Receipt size facts](/analyzing-send-results.html#section-message-size) distinguish the prepared size from the server limit, so ticket feedback can say which constraint the attachment hit. Missing capability information is unknown, not proof that any size is allowed. Offer a smaller document or an approved download link; repeatedly retrying the same bytes won't shrink them.

### A recipient address needs SMTPUTF8

<p class="field-guide-goal"><strong>Target:</strong> Identify whether a customer's configured relay can submit to an internationalized mailbox before enabling that workflow.</p>

A support reply to `采购@partner.com` needs [`SMTPUTF8`](/sending-and-execution.html#section-international-mail) because the mailbox's local part contains non-ASCII characters. A subject saying “Résumé” does not necessarily need it: MIME header encoding can represent that text without raw UTF-8 headers.

Inspect the [effective capabilities](/debugging.html#section-smtp-capabilities) reported by the customer's connection probe:

```java
static Optional<Boolean> advertisesSmtpUtf8(SmtpConnectionReport report) {
    return report.getEffectiveCapabilities()
        .map(capabilities -> capabilities.supports("SMTPUTF8"));
}
```

*Distinguish an advertised capability, its absence and an incomplete probe.*

An empty `Optional` means the probe didn't establish the capability set; `false` means the inspected set lacks `SMTPUTF8`. [`8BITMIME`](/sending-and-execution.html#section-international-mail) answers a different question about raw eight-bit body content. Simple Java Mail checks the actual message against the sending connection, so onboarding information isn't a permanent guarantee. Hold incompatible messages and explain the requirement to the customer's administrator. Don't enable a [legacy content exception](/configuration.html#section-legacy-smtp-content) for every customer to make one failure disappear.

### A partner update must stay confidential

<p class="field-guide-goal"><strong>Target:</strong> Send maintenance instructions only to approved partners, protected for their keys, without silently downgrading required transport encryption.</p>

Prepare a separately encrypted message for each partner using [S/MIME](/security.html#section-sending-smime), or use [OpenPGP](/security.html#section-sending-openpgp) where that is the established partner requirement. Resolve approved recipient keys from your application configuration; if a key is unavailable or expired, hold the message rather than sending plaintext. Choosing who owns a key is not a side effect of [email-address validation](/debugging.html#section-email-validation).

For messages that also require encrypted onward transport, add [`SmtpDeliveryOptions.builder().withTlsRequiredForOnwardDelivery().build()`](/security.html#section-requiretls) through `withSmtpDeliveryOptions(...)` on the email builder. S/MIME protects the content; REQUIRETLS tells cooperating SMTP servers to retain transport encryption. The submission server must support the requirement or the send fails—there is no silent fallback. Neither mechanism proves final delivery.

[Polar Meridian's partner messages](/case-studies/polar-meridian.html#one-protected-message-several-partners) show per-recipient preparation. [RelayDesk](/case-studies/relaydesk.html#protect-kestrel-s-wholesale-replies) instead accommodates a customer's OpenPGP policy. In either design, encrypting the outgoing message leaves any readable application archive unprotected; decide how retained copies and keys will be secured too.

Run the [protected partner documents application](/patterns/protected-partners.html) to inspect signing, encryption and the retained outbound copy together.

### Check a partner document before processing it

<p class="field-guide-goal"><strong>Target:</strong> Process the required received document only when its own captured evidence establishes your approved signing key, full signature coverage and decryption.</p>

Convert supplied mail with the available receive keys, then identify the exact required attachment occurrence under your application's document contract. Successfully parsing the message or seeing a valid signature elsewhere does not approve that document. An independently attached message keeps its own Email view; checking one of its body values is different from checking the parent's whole attachment.

Configure an immutable `ApprovedSigners` value from the partner signing certificates you explicitly approve, including an approved replacement key during rotation. The [received-protection guide](/security.html#section-inspecting-received-protection) shows certificate setup and the full OpenPGP signing-key fingerprint alternative. A claimed From address, decryption key or mathematically valid unapproved signer cannot supply that approval.

```java
static ProtectionCheck processPartnerDocument(
        Email received, int documentIndex, ApprovedSigners approvedPartner,
        Consumer<byte[]> process, Consumer<ProtectionCheck> holdForReview) {
    ProtectionRequirements requirements = ProtectionRequirements.builder()
        .requireVerifiedSignatureFrom(approvedPartner)
        .requireDecryptedContent()
        .build();
    ProtectionCheck check = requirements.check(
        received.getInspection().getAttachment(documentIndex));
    if (check.isSatisfied()) {
        process.accept(received.getAttachments().get(documentIndex).readAllBytes());
    } else {
        holdForReview.accept(check);
    }
    return check;
}
```

*Evaluate captured evidence before your application reads and processes the usable document payload.*

The process and hold callbacks belong to your application. Preserve `check.getOutcome()` and its stable reason codes so a known mismatch remains distinct from unavailable evidence. `MIXED` can satisfy the base approved-signature rule when one same signature is verified, fully covers the value and has an approved key. Add `requireAllSignaturesVerified()` deliberately if your workflow also holds any relevant invalid or unresolved signature. Partial or unknown coverage cannot become that full-coverage witness. A native HTML fallback has its own evidence; a protected plain-text body does not approve it.

Retain [the original input](/email-conversion.html#section-source-inspection) through `received.getInspection().getOriginalMessage()` when evidence or original-preserving forwarding matters. Its format can be EML or MSG; a missing complete original is null, and a diagnostic prefix is not a complete file. The ordinary attachment exposes selected usable bytes, including successful decryption. Keep this receive decision separate from the [outgoing confidentiality recipe](#a-partner-update-must-stay-confidential) and the [submitted-byte archive](#reproduce-last-month-s-instructions). The [protected-partners application](/patterns/protected-partners.html#check-the-required-document) assembles receive, process/hold and original retention while keeping SMTP uncertainty separate.

A child's original file does not include its parent's encryption envelope. If that file was extracted through parent encryption, [original forwarding still needs outgoing protection or explicit conversion permission](/security.html#received-protection-reuse). An encrypted child body can leave child headers clear; retaining original bytes does not make the whole file public.

### Reproduce last month's instructions

<p class="field-guide-goal"><strong>Target:</strong> Retrieve the maintenance instructions actually submitted last month without recreating them from today's template and configuration.</p>

A single request can have several attempts. [Polar Meridian](/case-studies/polar-meridian.html#what-happened-to-leonie-s-confirmation-tracing-the-evidence) archives each maintenance update before handing it to the Mailer. A full queue could leave an archived copy that never reached SMTP. Save the ID of the attempt that actually succeeded when you update the job.

Once you’ve approved a full rehearsal, use [`Email ready = mail.integration().finalizeForQueue(rehearsal)`](/integration-toolbox.html#section-finalize-for-queue). Archive `mail.converter().fromEmail(ready).toEmlBytes()` together with `ready.getDeliveryEnvelope()` and the attempt ID. The envelope keeps the explicit sender, hidden recipients, [notification settings](/email-composition.html#section-delivery-status-notification), [REQUIRETLS](/security.html#section-requiretls) and your choice about partial sending. Submit that same `ready` Email once the archive write commits.

Finalization rejects an unsafe outbound representation, including a top-level `Bcc` header. For an existing archive, [restore the exact bytes with their saved envelope](/integration-toolbox.html#section-stored-envelope). Check the stored submission result before considering a resend.

This can complement corporate journaling. The submission record leaves delivery and reading unconfirmed. Decide who may inspect retained content, how long to keep it and how to decrypt it later. For short-lived login codes, retaining just the attempt metadata may be enough.

The [Polar Meridian Docker application](/patterns/polar-meridian.html#protected-archive) includes a protected archive you can inspect alongside the send results.

<p class="field-guide-return"><a href="#scenario-directory">Find another scenario ↑</a></p>

## Recover without guessing

### A mailbox is temporarily unavailable

<p class="field-guide-goal"><strong>Target:</strong> Retry a safely refused email while unrelated messages continue.</p>

The relay temporarily refuses Alice's message with 451, while Bob's mail still succeeds. Configure a [mail-send retry policy](/mail-send-retries.html)
with a deliberate attempt limit, delay, optional backoff and jitter. There is no default retry schedule and no relay-wide cooldown inferred from Alice's refusal.
The downloadable `retryingMailer` example configures three total attempts, with bounded replay bytes and waiting work.

The selected Mailer owns the schedule, even if clustering or failover selected it through another Mailer. The initiating Mailer owns the executor,
overall deadline, final observer and memory/waiting limits. Ordinary async waits free their worker and connection; retained batches/callbacks keep
their shared connection and must allow for server idle timeouts. Each physical invocation spends the selected destination's sending allowance.

All attempts use the same content and envelope. Partial acceptance and uncertain acceptance stop automatic replay. Keep jobs durable if they must
survive a restart, and inspect the final outcome before scheduling more application-owned work. [Submission history](/analyzing-send-results.html#section-retry-history)
distinguishes intermediate refusals from one final outcome; a connection probe answers a different question.

<p class="field-guide-return"><a href="#scenario-directory">Find another scenario ↑</a></p>

### One support reply, three recipient results

<p class="field-guide-goal"><strong>Target:</strong> Explain a partially submitted support reply and retry only the recipients whose temporary failures permit it.</p>

The buyer, warehouse and supplier are copied on one reply. The relay accepts the buyer, temporarily rejects the warehouse and permanently rejects the supplier. If the workflow permits sending to the recipients it can accept, enable [partial sending](/analyzing-send-results.html#section-partial-send) on this email:

```java
static Email allowPartialReply(SimpleJavaMail mail, Email supportReply) {
    EmailPopulatingBuilder reply = mail.emailBuilder().copying(supportReply);
    return reply
        .withSmtpDeliveryOptions(reply.getSmtpDeliveryOptions().toBuilder()
            .withSendingToAcceptedRecipients(true)
            .build())
        .buildEmail();
}
```

*Let the buyer's copy proceed without pretending every recipient succeeded.*

A partial send still reports a failed operation with receipt facts. Use [`getRecipientResults()`](/analyzing-send-results.html#section-recipient-details) for ticket feedback, and [`getRetryDisposition()` and `getRetryableRecipients()`](/analyzing-send-results.html#section-retry-decisions) to select the next action. The warehouse may qualify for a later attempt; the supplier needs a corrected address or another change. Don't repeat the buyer's known submission.

Your application rebuilds the retry envelope and chooses timing and authorization. If the final acceptance reply was lost, [investigate the uncertainty](/analyzing-send-results.html#section-unknown-acceptance) instead of treating that recipient as unsubmitted. [RelayDesk's support reply](/case-studies/relaydesk.html#retry-the-warehouse-s-copy-not-the-buyer-s) carries these facts back to the ticket.

### SMTP may have accepted the message

<p class="field-guide-goal"><strong>Target:</strong> Retry known unsubmitted recipients without repeating known submissions; hold ambiguous attempts for investigation.</p>

If the connection drops after message data was transmitted, “the send failed” may be all your application knows. The relay could already have accepted it. Retrying the entire message then risks duplicates.

Inspect the `MailSubmissionReceipt` from the successful send, or from the failed attempt's [submission exception or observer result](/analyzing-send-results.html#section-get-receipt). Its retry guidance does not itself schedule anything:

```java
static List<MailRecipientResult> recipientsSafeToRetry(
        MailSubmissionReceipt receipt) {
    switch (receipt.getRetryDisposition()) {
        case SAFE_TO_RETRY_ALL:
        case SAFE_TO_RETRY_UNACCEPTED:
            return receipt.getRetryableRecipients();
        default:
            return Collections.emptyList();
    }
}
```

*Use known recipient results before deciding what another attempt may contain.*

An empty list is **not** a declaration of success. [`DUPLICATE_RISK`](/analyzing-send-results.html#section-unknown-acceptance) needs investigation; [`CALLER_POLICY_REQUIRED`](/analyzing-send-results.html#section-retry-decisions) means the facts are insufficient for automatic advice. `DO_NOT_RETRY` covers accepted messages and rejections that require a change. Record the disposition and recipient results, then apply your own retry timing and attempt limit.

If [partial sending](/analyzing-send-results.html#section-partial-send) is enabled, rebuild the retry envelope from eligible recipients only. Do not resend to recipients already accepted by the relay. [RelayDesk's recipient-specific example](/case-studies/relaydesk.html#retry-the-warehouse-s-copy-not-the-buyer-s) shows the required configuration and ticket feedback; [later bounces](#the-invoice-was-accepted-then-bounced) remain a separate stage.

### The invoice was accepted, then bounced

<p class="field-guide-goal"><strong>Target:</strong> Attach a later delivery failure to the correct invoice attempt without rewriting its earlier SMTP acceptance as final delivery.</p>

The relay accepted the invoice yesterday. Today the destination reports a full mailbox. These are two observations about different stages, not contradictory results. Keep submission state and later-delivery feedback separately so the application can explain both.

Use a monitored [envelope-sender address](/email-composition.html#section-bouncing-emails) for bounce traffic; `Reply-To` directs human replies and is not a substitute. Request the [DSN notifications](/email-composition.html#section-delivery-status-notification) the workflow needs, then retain the receipt's [`getEnvelopeId()`](/email-composition.html#section-dsn-envelope-id) when available. This attempt identifier helps correlate a returned DSN's `Original-Envelope-Id`; keep the [Message-ID](/email-composition.html#section-custom-id) and business-event ID too. Not every relay supports DSN or supplies all those fields.

Convert the received notification through the ordinary MIME/EML converter, then inspect [`Email.getDeliveryStatusReport()`](/delivery-reports.html). Simple Java Mail extracts recipient actions, status codes and the reported envelope identifier; your inbound processor checks trust, matches the report to an attempt and updates invoice follow-up. A later failure may warrant contacting the customer or correcting the address, not blindly sending the invoice again. [RelayDesk's bounce continuation](/case-studies/relaydesk.html#accepted-by-smtp-then-a-bounce-arrives) connects the two stages.

Try the [incoming feedback application](/patterns/incoming-feedback.html) to feed in a delivery report and follow its correlation to a saved job.

### A slow send is not always slow SMTP

<p class="field-guide-goal"><strong>Target:</strong> Identify the dominant wait in slow attempts before changing worker counts, connection pools or provider capacity.</p>

The HTTP request finished quickly, but the confirmation took seconds to leave. Record the [send diagnostics](/analyzing-send-results.html#section-send-timings) from the [completion observer](/analyzing-send-results.html#section-observer-results):

```java
static Mailer observedMailer(MailerRegularBuilder smtpBuilder,
                             Consumer<MailSendDiagnostics> recordTimings) {
    return smtpBuilder
        .withSendHandlers(MailSendHandlers.builder().withResultObserver(outcome ->
            outcome.getDiagnostics().ifPresent(recordTimings)).build())
        .buildMailer();
}
```

*Record measured phases alongside the attempt result, rather than blaming SMTP for every delay.*

For example, an illustrative excerpt might show:

```text
Scheduling: PT0.02S
Sending-limit wait: PT1.8S
Connection acquisition: PT0.002S
Submission: PT0.11S
```

*Most of this wait is deliberate pacing; another connection won't remove it.*

Combine this timing handler with your existing result-recording observer; don't replace the archive callback just to add a metric. Keep the handler lightweight, or delegate storage through the [observer executor](/sending-and-execution.html#section-mail-send-observer).

To record an individual email’s outcome, capture its job ID in a [continuation on the submission](/analyzing-send-results.html#section-async-results). For live progress as well, use the [job-correlation pattern](/sending-and-execution.html#section-correlate-application-jobs). Its complete helper captures the job ID in factory-created handlers and clears the submitting thread's context immediately after each individual async call, including when the same Email is reused.

Scheduling measures local admission-to-worker delay, not time spent in your durable job store. Connection acquisition includes connection setup or pool wait; it is not a separate DNS/TLS stopwatch. Unavailable measurements are not zero. Compare these phases with queue age and outcomes, as [Noor's monitoring](/case-studies/polar-meridian.html#noor-monitors-for-performance-degradation) does, before deciding what to tune. You don't need [raw SMTP debug logs](/debugging.html#section-debug-logging), potentially containing sensitive messages, to measure these waits.

### An outage leaves a backlog

<p class="field-guide-goal"><strong>Target:</strong> Drain 72,000 overdue jobs within an hour without making newly arriving urgent mail wait behind them.</p>

Clearing 72,000 jobs in an hour needs twenty (additional) submissions per second. If normal traffic already consumes eighty of an approved hundred per second, that uses all the remaining capacity—with no room for retries or slower responses. Either allow more time, reduce other work or arrange more upstream capacity.

Start recovery with expired jobs and permanent failures removed from the sending queue. Old login codes are not useful work. [Pace the remaining attempts](/sending-and-execution.html#section-sending-limits), preserve their business-event identity, and give each new attempt its own [Message-ID](/email-composition.html#section-custom-id). [Known submissions and uncertain results](#smtp-may-have-accepted-the-message) need different treatment; replaying the entire outage window is not a recovery strategy.

Watch queue age by priority, current urgent-mail latency and attempts per business event. A declining backlog is encouraging, but not if fresh requests are now late or repeated attempts are making the relay busier. [Polar Meridian](/case-studies/polar-meridian.html#noor-monitors-for-performance-degradation) shows the archive and monitoring behind those questions.

### A deployment must stop cleanly

<p class="field-guide-goal"><strong>Target:</strong> Stop accepting new jobs, account for admitted sends and finish required result-writing callbacks before the deployment terminates the process.</p>

[Closing a Mailer](/sending-and-execution.html#section-mailer-lifecycle) drains its accepted work, but a send can finish before an [executor-backed observer](/sending-and-execution.html#section-mail-send-observer) writes the result. If your application supplied that executor, drain it separately:

```java
static void stopSending(
        Runnable stopAndAwaitDispatch,
        Mailer mailer,
        ExecutorService observationWorkers) throws Exception {
    stopAndAwaitDispatch.run(); // application stops claiming and handing off jobs
    mailer.close();             // drain sends and observer handoff attempts
    observationWorkers.shutdown();
    if (!observationWorkers.awaitTermination(30, TimeUnit.SECONDS)) {
        throw new IllegalStateException("Result-writing callbacks still pending");
    }
}
```

*Drain the sending work, then the application's result-writing workers.*

`stopAndAwaitDispatch` is your application's shutdown step, not a Simple Java Mail method. It must stop new handoffs and wait for any already in progress. Call this from the shutdown coordinator, not inside a send or its observer. The thirty-second callback timeout is an example policy; it does not put a thirty-second deadline on `mailer.close()`.

Choose [send deadlines](/sending-and-execution.html#section-send-deadlines) that fit your deployment grace period. If the process is killed before recording a result, keep that attempt uncertain rather than returning it to the ordinary unsent queue. Closing resources successfully does not establish that every send succeeded.

<p class="field-guide-return"><a href="#scenario-directory">Find another scenario ↑</a></p>
