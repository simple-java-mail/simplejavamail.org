---
title: "Case study: Your Mail Server Works for a Troll Farm Now"
description: "Fictional office supplier Staple & Sons runs its own mail servers, and a quotation-sending feature on its customer portal has put them to work for a troll farm. Follow its two developers as they stop the abuse and use Simple Java Mail to get legitimate email moving again, track sends and protect confidential messages."
date: "2026-09-11"
category: "Security"
caseStudy:
  company: "Staple & Sons"
  logo: "/assets/journal/company-logos/staple-and-sons.png"
  label: "Self-managed SMTP"
  description: "A small office supplier discovers its own mail servers are working for a troll farm. Its developers stop the abuse, bring overloaded servers under control and secure the mail they actually want to send."
  order: 1
series:
  title: "Case Studies"
  part: 1
  total: 3
mermaid: true
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/staple-and-sons
banner-type: note
banner-header: "Case Study"
banner-body: |-
  Welcome to the Case Study series!

  This started with the slightly dubious idea of writing from a spammer's point of view. I ended up following the developers whose application was being abused instead. It gave me a way to connect the [mail settings](/journal/benchmarking-your-smtp-server.html#pick-the-mailer-settings) and security features to problems you might actually encounter in your own application. I've given these developers a fairly rough time here. Hopefully you'll honour their suffering by learning from their solutions!
---

Staple & Sons sells things that hold other things together. Shelving, packaging, office furniture. There's nothing really special about Staple & Sons, it's all a little boring, really. Little did they know, their business was going to get a little bit less boring very soon.

There is a warehouse, a sales team and a customer portal. Two developers maintain the portal along with stock integration, a reporting application and several things that were supposed to be temporary. Email is only a small part of their week. This is a perfectly reasonable arrangement for a company whose principal expertise is shelving.

## The setup

Staple & Sons runs its own Linux/Postfix relay. Let's give it about 2,000 outgoing messages on an ordinary working day, with a 20,000-message newsletter now and then. Their mail takes this route:

```mermaid
%%{init: { "flowchart": { "subGraphTitleMargin": { "top": 8, "bottom": 12 }, "padding": 8, "nodeSpacing": 28, "rankSpacing": 24 } } }%%
flowchart TB
    accTitle: Staple & Sons mail topology
    accDescr: The Java customer portal produces quotation-sharing mail and account or order notifications, including password resets and invoices. A newsletter job adds bulk mail to the same database queue. All three streams share one sending deployment with Simple Java Mail workers and an SMTP connection pool, submitting through the company's original Postfix relay to recipient mail servers. These are the same sources and components shown in the expanded setup later in the article.

    customer(["Customer"])

    subgraph company["Staple & Sons"]
        subgraph portal["Java customer portal"]
            sharing["Quotation Portal"]
            account["Accounts & orders"]
        end
        newsletter["Newsletter job"]
        database[("Database<br/>shared mail queue")]

        subgraph deployment1["Deployment 1"]
            workers1["Send workers<br/>Simple Java Mail"]
            pool1["SMTP pool 1"]
        end

        subgraph smtp["SMTP · Linux / Postfix"]
            relay1["Postfix 1<br/>original relay"]
        end
    end

    customer -->|HTTPS| sharing
    customer -->|HTTPS| account
    sharing -->|quotations| database
    account -->|password resets<br/>invoices| database
    newsletter -->|newsletters| database
    database --> workers1
    workers1 --> pool1
    pool1 --> relay1
    relay1 --> recipients["Recipient mail servers"]
```

A customer creates a quotation in the portal. The application saves it, puts a notification in its database queue, and a background worker sends the email through a reusable Mailer. Password resets, invoices and newsletters travel through much the same setup. A few regular customers also exchange pricing agreements through the portal.

Some time ago, a customer asked whether they could email a quotation to a colleague. Sales liked the idea. The developers added a recipient field and a personal note. It saved everyone forwarding PDFs around. Later, someone asked for several recipients and a more flexible note. Customers must sign in and can only share quotations from their own account.

<img src="/assets/journal/articles/staple-and-sons/Stapel & Sons User Story.png" alt="Staple & Sons user story: customers can email their quotations to colleagues with a personal note" class="journal-paragraph-image" style="zoom:65%;" />

## Apparently, we need more servers

It's a Tuesday and the first complaints start coming in. The first one is about invoices arriving late. Then password resets. The database queue is growing, and the developers can see that the sending workers are busy. Not to worry, they just increase the worker count. It's a good sign right, the company is growing!

<img src="/assets/journal/articles/staple-and-sons/Troll-Face.svg" alt="Trollface" class="journal-paragraph-image image-align-left" style="width:40px;" />

That helps briefly. They increase the connection-pool limits too, so workers can handle more load at the same time. When the relay struggles, the hosting provider supplies another one, and a new deployment is wired up with its own sending configuration; they're running a cluster now. Before long, the small company has several SMTP pools and enough infrastructure to look impressive in a diagram.

Let's put numbers on that expansion. For this fictional peak, give each of three deployments 100 send workers and room for 100 SMTP connections. Assume each small, individually addressed message occupies a worker for an average of 200 milliseconds per successful submission, with all 300 workers kept busy:

```text
3 deployments × 100 concurrent sends ÷ 0.2 seconds = 1,500 submissions/second
1,500 submissions/second × (30 × 60 seconds)       = 2,700,000 messages
```

*From 2,000 messages a day to 2.7 million submitted in half an hour, under these assumptions.*

That's an illustrative workload and an educated guesstimate: the application, network and relays must sustain it, of course, but it's entirely plausible. [Parallel sends and reused SMTP connections](/smtp-connection-pooling.html#option-mailer) let workers keep submitting without waiting for every other send or reconnecting each time. We're counting messages accepted by their relays, not retries or confirmed arrivals in recipients' inboxes; [Postfix still has to queue and deliver them onward](https://www.postfix.org/QSHAPE_README.html).

Some time later, some operations time out again under the load. An existing retry job puts failed work back in the queue, where it competes with the original work and the whole thing starts to choke. Apparently, adding capacity hasn't stopped the backlog from growing. At this point, they're starting to wonder where the growth is coming from and they have a call with business. Well, business doesn't have a clue. What is happening at Staple & Sons?

## Who are we sending all this mail for?

So, the developers start digging. A few SQL queries and a look through the relay logs turn up one account that's keeping most of their new servers busy. The recipient addresses and message content they saw are *not* what the sales team had in mind when they greenlit the feature.

<figure class="journal-captioned" style="max-width:815px; margin-inline:auto;">
  <div class="journal-image-overlay">
    <img src="/assets/journal/articles/staple-and-sons/troll_quotation.png" alt="A Staple & Sons quotation email with a fake shopping-voucher offer in the personal note" class="journal-paragraph-image" width="1086" height="814" />
    <img src="/assets/journal/articles/staple-and-sons/Troll-Face.svg" alt="" aria-hidden="true" class="journal-paragraph-image journal-image-overlay-mark" style="top:62.5%; right:6%; width:6.5%; transform:scaleX(-1);" />
  </div>
  <figcaption>a message from the trolls...</figcaption>
</figure>

The account belongs to a **troll farm running spam**, harassment and phishing campaigns through other people's services. It's logged in and the quotations belong to it, so both server checks pass. The farm can choose its recipients, fill the personal note with its own message and repeat the exercise as often as it likes. The quotation is just an excuse. Nobody singled out Staple & Sons because of its shelving; its portal simply offered another way to send mail at somebody else's expense.

By now, the setup had grown, and there's an intruder:

```mermaid
%%{init: { "flowchart": { "subGraphTitleMargin": { "top": 8, "bottom": 12 }, "padding": 8, "nodeSpacing": 28, "rankSpacing": 24 } } }%%
flowchart TB
    accTitle: An illustrative peak of 1,500 submissions per second across three deployments
    accDescr: The Java customer portal still produces quotation-sharing mail and account or order notifications, including password resets and invoices. The newsletter job still adds bulk mail to the same database queue. The troll farm, highlighted in red, abuses only quotation sharing through a customer account; its mail joins those legitimate streams in the growing backlog. Three deployments each have 100 send workers and an SMTP pool limited to 100 connections. Under the article's illustrative assumptions of full worker utilization and 200 milliseconds per accepted message, each submits 500 individually addressed messages per second to its Postfix relay, totalling 1,500 per second or 2.7 million in half an hour. These are fictional submission figures, not a benchmark or a measure of onward delivery. The queue, pools and relays are amber to indicate load, not compromise. The farm has no direct access to those systems; the company's own application is doing the sending.

    farm(["Troll farm<br/>customer account"])
    customer(["Customer"])

    subgraph company["Staple & Sons"]
        subgraph portal["Java customer portal"]
            sharing["Quotation Portal"]
            account["Accounts & orders"]
        end
        newsletter["Newsletter job"]
        database[("Database<br/>shared mail queue<br/>growing backlog")]

        subgraph deployment1["Deployment 1"]
            workers1["Simple Java Mail<br/>100 send workers"]
            pool1["SMTP pool 1<br/>up to 100 connections"]
        end

        subgraph deployment2["Deployment 2"]
            workers2["Simple Java Mail<br/>100 send workers"]
            pool2["SMTP pool 2<br/>up to 100 connections"]
        end

        subgraph deployment3["Deployment 3"]
            workers3["Simple Java Mail<br/>100 send workers"]
            pool3["SMTP pool 3<br/>up to 100 connections"]
        end

        subgraph smtp["SMTP · Linux / Postfix"]
            relay1["Postfix 1<br/>original relay"]
            relay2["Postfix 2<br/>added relay"]
            relay3["Postfix 3<br/>added relay"]
        end
    end

    farm -.->|abuses the<br/>sharing API| sharing
    customer -->|HTTPS| sharing
    customer -->|HTTPS| account
    sharing -->|quotations| database
    account -->|password resets<br/>invoices| database
    newsletter -->|newsletters| database
    database --> workers1 & workers2 & workers3
    workers1 --> pool1
    workers2 --> pool2
    workers3 --> pool3
    pool1 -->|500 submissions/s| relay1
    pool2 -->|500 submissions/s| relay2
    pool3 -->|500 submissions/s| relay3
    relay1 & relay2 & relay3 --> recipients["Recipient mail servers"]

    classDef adversary fill:#FDE8E8,stroke:#B83232,color:#821B1B,stroke-width:2px;
    classDef overloaded fill:#FFF2D8,stroke:#BB7A19,color:#65430C;
    class farm adversary;
    class database,pool1,pool2,pool3,relay1,relay2,relay3 overloaded;
    linkStyle 0 stroke:#B83232,color:#821B1B,stroke-width:2px;
```

*Illustrative peak: 300 concurrent sends feed three relays. Much of that capacity now serves one customer account.*

No SMTP password has been stolen. Nobody has broken TLS. The application is doing the sending for the farm, with its own credentials and its own good name.

## Stop sending their mail

Well, first they need to stop sending the farm's mail. They disable the sharing route, suspend the account and quarantine its pending messages. The developers keep the relay logs and application records so they can investigate what was sent and who received it.

They bring quotation sharing back to what Sales originally asked for. A fixed message with a short personal note, a modest number of recipients and a sending allowance per account. Unusual volumes need approval. They also check whether the account is still allowed to send when its queued work reaches the dispatcher; suspending it shouldn't leave another afternoon's worth of messages waiting to go out.

They also try a subject and recipient name containing CR/LF characters. Simple Java Mail's [header-injection checks](/security.html#section-crlf-scanning) reject those attempts before SMTP submission.

They cap the finished email at five MiB, including MIME encoding and attachments:

```java
mailerBuilder.withValidationConfig(ValidationConfig.builder()
    .withMaximumEmailSize(5 * 1024 * 1024)
    .build());
```

The portal's input limits still apply; this check happens after the message has been built.

## Before we switch it back on

The quotation-sharing loophole is closed, but the extra servers, overeager retry job and delayed password resets still need sorting out. Before changing more settings, the developers want to see what they're sending, on whose behalf and what happens to it. They add a small database-backed email archive and connect it to Simple Java Mail's [completion observer](/sending-and-execution.html#section-mail-send-observer).

They need to tie the queued job to each attempt to send it. One invoice might have two attempts, each with its own Message-ID. In their `MailDispatcher`, they set up an [Integration Toolbox preparer](/integration-toolbox.html#section-prepare-job) once. Each time they give it a job, it makes a fresh copy of the draft and assigns the attempt its own ID.

```java
attempts = mail.integration().preparer(job -> mail.emailBuilder()
    .copying(job.getEmail())
    .fixingMessageId("<" + UUID.randomUUID() + "@staple-and-sons.com>")
    .buildEmail());
```

With a place on the Mailer in hand (the `grant` below), they can record the attempt and submit it. If the archive insert fails, execution never reaches `sendMail`.

```java
private MailSubmission sendArchived(AdmissionGrant grant, QueuedMail job) {
    Email email = attempts.prepare(job);
    archive.insertAttempt(job.getId(), job.getClaimToken(), job.getAccountId(), email);
    return grant.sendMail(email);
}
```

*Give this attempt a Message-ID and save the record before the email leaves.*

Their archive repository implements `insertAttempt` for the dispatcher and `recordOutcome` for the result observer. Say two invoices have the same subject and go to the same customer. Which one did the relay accept? In one transaction, `insertAttempt` checks that the dispatcher still owns this claim and links the job ID and claim token to the attempt’s Message-ID from `email.getId()`. If the claim has changed, it throws before the email can leave.

The observer uses that same Message-ID to add the result. They configure the Mailer once and reuse it.

```java
Mailer mailer = mailerBuilder
    .withSendHandlers(MailSendHandlers.builder().withResultObserver(outcome ->
        archive.recordOutcome(outcome.getInitialMessageId(), outcome)).build())
    .buildMailer();
```

*After send attempt completes: store the result in the database*

An observer failure is logged without changing the send result, so a failed archive update does not mean the email failed to send.

Next time something goes wrong, they can look up what they tried to send and how each attempt ended. Bodies and attachments stay out of ordinary logs, which only need identifiers and results. Access to the stored messages is restricted and they don't keep them indefinitely. This is still something two developers have to look after; Polar Meridian takes the same idea further with [exact-message retention](/email-conversion.html#section-exact-eml) for selected business correspondence.

## Give the servers a chance to breathe

Password resets still sometimes wait behind a newsletter run. The dispatcher takes work from the database as fast as it can and keeps filling the same workers and waiting slots. These messages are legitimate, but the customer trying to reset a password is still staring at an empty inbox:

```mermaid
%%{init: { "flowchart": { "padding": 8, "nodeSpacing": 28, "rankSpacing": 28 } } }%%
flowchart LR
    accTitle: Account mail and newsletters compete for the same sending capacity
    accDescr: Password resets and invoices share Mailer workers and waiting slots with newsletters. Both routes then use the same SMTP relays. These are legitimate messages competing for capacity after the abusive work has been quarantined.

    account["Password resets<br/>and invoices"] --> shared["Shared Mailer<br/>workers + buffer"]
    bulk["Newsletters"] --> shared
    shared --> relay["SMTP relays"]
```

### Where the time goes

They would also like to know what "slow" means before ordering anything else. The completion observer comes in handy again. They use the timestamps to see how long the send waited for a worker and the [diagnostic measurements](/analyzing-send-results.html#section-send-timings) to see how much of the worker's time went into preparing the email.

For a password reset, their completion callback might produce this log entry:

```text
2026-09-11T09:42:02.588Z INFO MailTiming - send completed
    messageId=<3c912d25-5db0-482b-8dd4-1e4e19b6f8f8@staple-and-sons.com>
    requestedAt=2026-09-11T09:42:00.000Z
    readyAt=2026-09-11T09:42:00.008Z
    startedAt=2026-09-11T09:42:02.408Z
    completedAt=2026-09-11T09:42:02.588Z
    ready-to-start=2400ms  execution=180ms  preparation=8ms
    submission=ACCEPTED
```

They waited 2.4 seconds for a worker. The worker spent 180 milliseconds on the email, including eight milliseconds of preparation. Time spent in the application's database queue needs its own measurement, since that happens before the Simple Java Mail attempt.

While work is backing up, a [queue snapshot](/debugging.html#section-async-queue) shows what the Mailer's workers and waiting slots are doing:

```java
mailer.getAsyncQueueSnapshot().ifPresent(queue ->
    log.info("Mail workers={}/{} queued={} reserved={} pendingReports={} rejections={}",
        queue.getActiveCount(), queue.getWorkerLimit(),
        queue.getQueuedCount(), queue.getReservedCount(),
        queue.getPendingCompletionCount(), queue.getRejectionCounts()));
```

These are momentary estimates. A dispatcher can already have a place reserved while it’s still loading the next email. A cancelled invoice can also hold a place while it waits for an earlier result callback to finish. That’s what `pendingReports` counts.

### Two workers, twenty waiting slots

The backlog doesn't need to move into Java heap all at once. Having scaled up to a hundred send workers per deployment, the devs now leave pending messages in the database and try just two workers for bulk mail.

The limits control four different things:

- Workers executing sends
- Tasks waiting for a worker
- Reusable SMTP connections
- Recipient submissions over a rolling period

Two connections don't mean two messages per second. The devs agree a recipient rate for bulk mail, divide it among deployments and store this instance's share in `recipientsPerMinutePerInstance`. SJM's [sending limits](/sending-and-execution.html#section-sending-limits) can pace that share; the [queue](/sending-and-execution.html#section-async-queue) and [pool](/smtp-connection-pooling.html#option-mailer) settings still control different resources.

The Mailer supplies the workers and `batch-module` supplies the connection pool. This trial configuration goes on top of the SMTP settings they already have, before the `buildMailer()` call above:

```java
mailerBuilder
    // at most two async sends at a time from this Mailer
    .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
        .withThreadPoolSize(2) // at most two executing async sends
        .withQueueCapacity(20) // keep the rest in the database
        .rejectWhenFull() // direct callers get an immediate rejection if all places are taken
        .build())
    // this instance's agreed share, counted by actual envelope recipients
    .withSendingLimitsConfig(SendingLimitsConfig.builder()
        .withRecipientRateLimit(recipientsPerMinutePerInstance, Duration.ofMinutes(1))
        .withRateLimitGroup("portal-bulk") // Mailers in this factory share the same local rate
        .withRateLimitBurstsAllowed(false) // spread starts; don't dump a minute's mail at once
        .build())
    // no need to stay connected at all times
    .withConnectionPoolConfig(ConnectionPoolConfig.builder()
        .withCoreSize(0) // no need to stay connected at all times
        .withMaxSize(2) // at most two connections to this relay
        .withClaimTimeout(Duration.ofSeconds(2)) // don't wait indefinitely for a lease
        .build())
    // budget for the send, including preparation and time in the queue
    .withMailSendTimeout(Duration.ofSeconds(30));
```

The local rate group doesn't coordinate other processes or enforce an organisation-wide daily quota. Waiting for SJM's rate limit does consume the thirty-second [send budget](/sending-and-execution.html#section-send-deadlines), so the dispatcher shouldn't flood the local queue with jobs that cannot start in time. The two-second claim limit only covers obtaining a connection; managed Angus can also abort stuck socket I/O. A timeout still doesn't prove that the relay rejected the message, as the retry job is about to find out.

#### Leave the 23rd job in the database

Suppose 100 newsletter emails are due. Two workers are busy and twenty more emails are already waiting. The old dispatcher would fetch number 23, give it a Message-ID, write an archive entry and try to send it, only to hear that the queue was full. Then it would put that job back and wait five seconds before trying again. All that work just to find out it was too early!

Now they let the Mailer [give the dispatcher a place](/sending-and-execution.html#section-pull-dispatch) before it touches the next row. If none of those first 22 sends finishes, all 78 remaining jobs stay in the database. As soon as a place comes back, the Mailer invites the dispatcher to take another job.

```java
registration = mailer.capacity().listener()
    .onAdmissionGranted(this::sendNext)
    .registerPaused();
registration.resume(); // The first claim can now use the registration.
```

*Each call to `sendNext` has room for one email. The database decides which one.*

Why take a job while both connections are busy? That gives the dispatcher time to prepare and archive the next email. The team is happy to keep up to twenty waiting. [Sam at RelayDesk](/case-studies/relaydesk.html#when-a-customer-s-pool-has-room) makes a different choice. He wants each customer’s replies to stay in the database while their SMTP pool is full.

### Before sending that invoice again

Then there's that retry job, which has been helpfully putting work back into the queue. Consider an invoice that has been transmitted when the connection drops, before the final SMTP reply reaches the client. Did the relay accept it? The old job would schedule another send. That might give the customer *two copies* of the invoice.

Simple Java Mail reports an [unknown submission result](/analyzing-send-results.html#section-unknown-acceptance) when it cannot establish whether the server accepted the message. The developers can inspect the archived submission result and recipient details before deciding whether to try again. A job that’s still waiting in the database has no attempt to retry. Once they’ve claimed a job, their dispatcher holds any failure for review.

### The dispatcher, in full

[Download MailDispatcher.java](/assets/journal/articles/staple-and-sons/examples/MailDispatcher.java) to follow the whole class. Its constructor takes the `mail` factory, a view of the database queue for one workload, the archive, a Mailer and the application’s storage executor. Here's the method the Mailer calls each time it grants a place.

```java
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
```

The database claims one due row atomically and checks that the account is still allowed to send. So even if two deployments wake up at once, only one gets the job. The database gives that claim a fresh token. The job ID identifies the invoice, the token identifies the current claim and the Message-ID identifies the email attempt. A callback that finds the outbox empty returns `WAIT_FOR_WORK`. SJM gives back the unused place and waits for a wake-up.

The portal connects the outbox to `workAvailable()` before starting each dispatcher. A job might arrive while the dispatcher is still starting up. That's fine. The first check on `resume()` will find it. From then on the portal calls `workAvailable()` after committing a new job. For a newsletter scheduled for Monday morning, the application's scheduler calls it when the newsletter becomes due. The same call can restart the checks after the developers have dealt with a database outage.

```java
public synchronized void workAvailable() {
    if (!closed && registration != null) {
        registration.wakeUp();
    }
}
```

Returning `CONTINUE` lets the Mailer offer another place while the last email is still going out. The dispatcher keeps the `MailSubmission` for that particular job. Its `getOutcome()` gives the dispatcher the same result the archive observer sees, even when SMTP refused the invoice.

The developers want “submitted” to mean the relay accepted the invoice for every recipient and the send finished cleanly. A logging-only run, for example, can finish perfectly well without sending anything. If the application’s ID generator fails before SJM can create an outcome, they still know which job to hold.

If cleanup fails after the relay accepts the invoice, the same outcome carries both facts. The dispatcher can keep the receipt with the hold, even if SJM couldn’t collect the timings. Resending that invoice could give the customer a second copy.

```java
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
```

`markSubmitted` saves the Message-ID with the job’s new state. That links the invoice to the copy the relay accepted, even if an earlier attempt is still in the archive.

With `handleAsync`, the team moves the database work onto its own bounded executor, `storageWorkers`. The dispatcher returns `recorded` so the caller can wait for that work to finish. If the executor refuses the task, the caller still sees the failure. The separate `exceptionally` callback logs the job ID and leaves the claim for review. It can run on a sending thread, so it avoids another database call.

Suppose the relay accepted an invoice, then the database connection dropped while the portal was saving the result. The next person looking at that invoice needs to see both facts. So `holdForReview` saves the available receipt alongside the error. A missing receipt leaves acceptance unresolved.

The database might already have committed the first update. Both `markSubmitted` and `holdForReview` check the job ID, the claim token and the `CLAIMED` state in the same update. A late result can’t overwrite a newer claim or undo a committed update. If the hold also fails, the dispatcher logs the job ID and leaves the claim off the ready list while the developers check the archive and relay logs.

If a job runner already manages concurrency, the [Integration Toolbox worker](/integration-toolbox.html#section-send-claimed-job) can also send a claimed invoice and return the receipt directly to that runner.

They keep the two-worker `mailer` for bulk work and build a smaller one for account messages. Reusing the builder's SMTP, archive-observer and security settings doesn't change the Mailer they already built. Account mail gets its own pool and rate group, with its agreed share in `accountRecipientsPerMinutePerInstance`; the two shares together must fit their allocation across deployments:

```java
Mailer accountMailer = mailerBuilder
    .withConnectionPoolConfig(mailerBuilder.getConnectionPoolConfig().toBuilder()
        .withClusterKey(randomUUID())
        .withMaxSize(1)
        .build())
    .withAsyncExecutionConfig(mailerBuilder.getAsyncExecutionConfig().toBuilder()
        .withThreadPoolSize(1)
        .withQueueCapacity(5)
        .build())
    .withSendingLimitsConfig(mailerBuilder.getSendingLimitsConfig().toBuilder()
        .withRecipientRateLimit(accountRecipientsPerMinutePerInstance, Duration.ofMinutes(1))
        .withRateLimitGroup("portal-account") // don't inherit bulk's pacing group
        .build())
    .buildMailer();

MailDispatcher accountDispatcher = new MailDispatcher(
    mail, outbox.forWorkload("account"), archive, accountMailer, storageWorkers);
MailDispatcher bulkDispatcher = new MailDispatcher(
    mail, outbox.forWorkload("bulk"), archive, mailer, storageWorkers);

outbox.onAccountJobReady(accountDispatcher::workAvailable);
outbox.onBulkJobReady(bulkDispatcher::workAvailable);
accountDispatcher.startDispatching();
bulkDispatcher.startDispatching();
```

The application's `forWorkload()` returns a `MailDispatcher.MailOutbox` for one workload. Both views use the same database. Their claim queries select password resets and invoices marked `account`, or newsletters and quotation sharing marked `bulk`. Each dispatcher has its own registration, Mailer workers and waiting slots, so newsletters cannot fill the account-mail queue. Both still use the relays, of course, and the developers have to watch the combined load from all those deployments.

At shutdown the portal stops issuing wake-ups and closes both dispatchers. Each waits for `registration.closeAsync()` so a claim already underway can finish handing off its email. Then the portal closes the Mailers, lets `storageWorkers` finish writing the results and closes the database. [Why the order matters](/sending-and-execution.html#section-retiring-a-listener).

They compare the timing figures while adjusting limits and watching the relays. Their ordinary 2,000 messages a day and occasional 20,000-message newsletter are a rather different workload from that 2.7-million-message half-hour. Once the legitimate traffic is comfortably handled, they can retire the extra relays. They're no longer trying to find the largest number that fits in `ConnectionPoolConfig.Builder.withMaxSize(...)`.

---

### What changes at RelayDesk and Polar Meridian?

<a href="/case-studies/relaydesk.html" aria-label="Read the RelayDesk case study" style="display:block; width:fit-content;">
  <img src="/assets/journal/company-logos/relaydesk.png" alt="RelayDesk" class="journal-paragraph-image image-align-left" style="width:200px;" />
</a>

RelayDesk's quiet customer routes also suit a core size of zero. For a busy support team, though, `ConnectionPoolConfig.Builder.withCoreSize(1)` could be worth keeping a connection ready, saving repeated connection, TLS and authentication setup between bursts. That costs a connection per pool and worker replica, so it would be a choice for that route, not a default for every customer.

<a href="/case-studies/polar-meridian.html" aria-label="Read the Polar Meridian Systems case study" style="display:block; width:fit-content;">
  <img src="/assets/journal/company-logos/polar-meridian-systems.png" alt="Polar Meridian Systems" class="journal-paragraph-image image-align-left" style="width:200px;" />
</a>

Polar Meridian budgets workers and connections across its deployments and reserves capacity by workload. Its urgent service notices and bulk runs don't get the same allocation. Where Staple & Sons starts small and watches its relays, Polar Meridian sizes those allocations against submission targets and load tests. A larger pool has to earn its keep there too.

---

## We locked them out. Why are people still getting spam from us?

Not long after, a recipient forwards another suspicious email to Sales. Then another. They're spam and still appear to come from Staple & Sons. Wasn't that account suspended?

<img src="/assets/journal/articles/staple-and-sons/Troll-Face.svg" alt="Trollface" class="journal-paragraph-image image-align-left" style="width:40px;" />

### Where is the mail coming from?

Back to the archive and relay logs, this time with the original message headers from the recipients. The developers compare the records and can't match them at all; these messages never even went through their portal or relays.

The troll farm still has its own campaigns and losing access to the portal hasn't stopped it from spamming the same people. This time it forges the `From` address to make the messages look like they came from Staple & Sons:

```mermaid
%%{init: { "flowchart": { "padding": 8, "nodeSpacing": 28, "rankSpacing": 28 } } }%%
flowchart LR
    accTitle: The troll farm sends from outside Staple & Sons
    accDescr: Staple & Sons' relay sends legitimate mail to a recipient mail server. The troll farm, highlighted in red, uses its own external SMTP server to send messages with a forged Staple & Sons From address to that same recipient system. This route bypasses the portal entirely.

    relay["Staple & Sons<br/>SMTP relay"] -->|legitimate mail| receiver["Recipient<br/>mail server"]
    farm["Troll farm<br/>outside SMTP server"] -->|forged From| receiver
    receiver --> recipient["Recipient"]

    classDef adversary fill:#FDE8E8,stroke:#B83232,color:#821B1B,stroke-width:2px;
    class farm adversary;
    linkStyle 1 stroke:#B83232,color:#821B1B,stroke-width:2px;
```

It's a simple trick to write the company's domain into a From header, really, and anybody can do it. The question is whether the *recipient's* mail server can *authenticate* that claim. There's nothing the developers can change in the quotation-sharing endpoint to answer it.

### SPF, DKIM and DMARC

The developers need to give receiving mail servers something to check against. Staple & Sons can publish which systems may send for its domain, sign its outgoing messages and publish a policy for messages that don't check out. There are established standards for each of those jobs.

SPF, short for [Sender Policy Framework](https://www.rfc-editor.org/rfc/rfc7208.html#section-1), identifies the authorized sending hosts for the envelope-sender domain. DKIM, or [DomainKeys Identified Mail](https://www.rfc-editor.org/rfc/rfc6376.html#section-1), gives the message a verifiable signature associated with a signing domain.

Neither, on its own, requires that domain to match the one the recipient sees in the From address. DMARC (Domain-Based Message Authentication, Reporting, and Conformance) adds that connection through alignment. An aligned pass from either SPF or DKIM can satisfy DMARC; they don't both have to pass.

Staple & Sons can publish a DMARC policy in DNS specifying how messages that fail should be handled, such as quarantining or rejecting them. The same record can specify a mailbox for reports showing which servers sent mail using the company's domain and whether the authentication checks passed. [The DMARC specification](https://www.rfc-editor.org/rfc/rfc9989.html#section-1) explains how those pieces fit together.

Their starting record will look like this, in DNS zone-file notation:

```text
_dmarc.staple-and-sons.com. 3600 IN TXT (
    "v=DMARC1; p=none; "
    "rua=mailto:dmarc-reports@staple-and-sons.com"
)
```

`p=none` starts them in [monitoring mode](https://www.rfc-editor.org/rfc/rfc9989.html#section-5.1.5), without changing how receivers handle mail because of this policy. `rua` points to a mailbox they set up to receive aggregate reports. It won't stop the spoofing yet, but they want to find any legitimate mail that would fail before changing the policy to `quarantine` or `reject`.

At the receiving server, the checks fit together like this:

```mermaid
%%{init: { "flowchart": { "padding": 8, "nodeSpacing": 28, "rankSpacing": 28 } } }%%
flowchart TB
    accTitle: SPF and DKIM give a message two ways to pass DMARC
    accDescr: The receiving mail server checks the sending IP against the envelope-sender domain's SPF record and verifies any DKIM signature using the signing domain's DNS key. DMARC passes if at least one of those checks passes with a domain aligned to the visible From domain. Without an aligned pass, DMARC fails; the receiver considers the domain's published policy and its own filtering rules. Passing DMARC does not guarantee inbox delivery.

    spf["SPF<br/>Sending IP allowed by the<br/>envelope domain's DNS record?"]
    dkim["DKIM<br/>Signature verifies with the<br/>signing domain's DNS key?"]
    spf -->|result + domain| dmarc("DMARC<br/>At least one pass with a domain<br/>aligned to the visible From?")
    dkim -->|result + domain| dmarc
    dmarc -->|yes| passed["DMARC passes<br/>Other mail checks still apply"]
    dmarc -->|no| failed["DMARC fails<br/>Receiver weighs domain policy<br/>alongside its own checks"]

    classDef passedCheck fill:#E8F3EA,stroke:#3D8054,color:#234D32;
    classDef failedCheck fill:#FFF2D8,stroke:#B7791F,color:#704A13;
    class passed passedCheck;
    class failed failedCheck;
```

### Start with the legitimate senders

First they inventory the legitimate senders, including an accounting service everybody had forgotten about. That still needs to send invoices after the cleanup. For the portal's mail they choose [DKIM signing](/security.html#section-sending-dkim) in Simple Java Mail, using the same signing configuration across the sending deployments. They could also arrange signing on the Postfix relays. Here they keep it with the application that produces the messages.

With the `dkim-module` on the classpath, they add this to the existing Mailer builder, before `buildMailer()`. They use the same `mail` factory as the builder and retain its other message defaults:

```java
import org.simplejavamail.api.email.Email;
import org.simplejavamail.api.email.config.DkimConfig;

Email defaults = mailerBuilder.getEmailDefaults();
if (defaults == null) {
    defaults = mail.emailBuilder().startingBlank()
        .buildEmailCompletedWithDefaultsAndOverrides();
}

mailerBuilder.withEmailDefaults(mail.emailBuilder().copying(defaults)
    .signWithDomainKey(DkimConfig.builder()
        .dkimPrivateKeyPath("/run/secrets/portal-dkim-private-key.pem")
        .dkimSigningDomain("staple-and-sons.com")
        .dkimSelector("portal2026")
        .build())
    .buildEmail());
```

The PKCS#8 RSA private key is mounted as a deployment secret, not kept in source control. Its matching public key goes into a [DNS TXT record](https://www.rfc-editor.org/rfc/rfc6376.html#section-3.6.2.1):

```text
portal2026._domainkey.staple-and-sons.com. 3600 IN TXT (
    "v=DKIM1; k=rsa; "
    "p=BASE64_ENCODED_PUBLIC_KEY"
)
```

They replace `BASE64_ENCODED_PUBLIC_KEY` with the public key's Base64 data, without the PEM markers. The selector `portal2026` tells receivers which key to look up. The signing domain matches the domain in `From: quotations@staple-and-sons.com`, so a valid signature also gives them the alignment DMARC needs.

They check the signatures on sample messages sent through the relays, check the alignment of their sending identities and inspect DMARC reports before tightening the policy. The reports arrive as [XML attachments](https://www.rfc-editor.org/rfc/rfc9990.html#section-3.5.2), usually compressed. A small, fictional summary might look like this, with the source labels added by the developers after checking the sending IPs:

| Sending source | Messages | DMARC result |
| --- | ---: | --- |
| Company relay | 1,240 | Pass |
| Accounting service | 38 | Fail |
| Unrecognized sender | 860 | Fail |

They fix the accounting service's authentication so those 38 invoices pass, then check the reports as they move from `p=none` to `p=quarantine` and eventually `p=reject`. Receiving servers can use that policy against forged mail, but it wouldn't have stopped the first campaign: Staple & Sons really was sending those messages. A valid signature would only have confirmed that. They still had to close the quotation-sharing loophole.

## "But the connection was encrypted."

A developer sets up a test SMTP server to impersonate the real relay, using a certificate the application should reject. The message goes through just fine. Unfortunately, this was the test that was supposed to fail. An old workaround explains why: somebody had enabled trust for every SMTP certificate and disabled server-identity verification to get mail working again, and those settings were still in production. There's no evidence of an actual interception, but their test has just shown that the client wouldn't object.

```java
// Unsafe workaround left in production:
mailerBuilder
    .withTlsConfig(TlsConfig.builder()
        .trustingAllHosts(true) // trust any server certificate
        .verifyingServerIdentity(false)
        .build()); // don't check the hostname
```

```mermaid
%%{init: { "flowchart": { "padding": 8, "nodeSpacing": 28, "rankSpacing": 28 } } }%%
flowchart LR
    accTitle: A controlled test of SMTP impersonation
    accDescr: In a controlled test, the Java worker uses the same trust overrides as production and accepts a certificate it should reject. The developers' test proxy, highlighted in red, impersonates the intended SMTP server and forwards the test message to a test relay. The proxy can read the message despite TLS. No production interception has been established.

    app["Java worker<br/>trust overrides"] -->|TLS| proxy["Test proxy<br/>SMTP impersonator"]
    proxy -->|forwards mail| relay["Test SMTP relay"]

    classDef impersonator fill:#FDE8E8,stroke:#B83232,color:#821B1B,stroke-width:2px;
    class proxy impersonator;
    linkStyle 0 stroke:#B83232,color:#821B1B,stroke-width:2px;
```

The connection is encrypted, but their impersonator can still read the message. If TLS is optional, an attacker on the network path could also [suppress the STARTTLS advertisement](https://www.rfc-editor.org/rfc/rfc3207.html#section-6) and leave the client sending unencrypted. They remove the certificate workarounds, configure the proper trust store and require an encrypted connection to their actual relay:

```java
mailerBuilder
    .withTransportStrategy(TransportStrategy.SMTP_TLS)
    .withTlsConfig(TlsConfig.builder()
        .trustingAllHosts(false)
        .trustingSSLHosts()
        .verifyingServerIdentity(true)
        .build());
```

These settings restore the normal [certificate and hostname checks](https://www.rfc-editor.org/rfc/rfc8314.html#section-5.3). The empty `trustingSSLHosts()` call clears host-specific exceptions too. They remove unsafe declarations from property sources and supplied Session settings because the default [connection conflict policy](/understanding-configuration.html#connection-conflicts) rejects contradictory imported values. They also check custom socket factories and add the relay's private CA to the trust store if needed. On the next test run, untrusted certificates, wrong hostnames and missing TLS all stop the send.

Once they've rebuilt the Mailer with those settings, they can repeat connection checks without sending a test email, using the [connection probe](/debugging.html#section-smtp-capabilities):

```java
SmtpConnectionReport report = mailer.sync().probe().connection();
log.info("SMTP connection check: {}", report);
```

Three lines from an example report tell them how far the check went.

```text code-small code-compact
STARTTLS: completed
TLS active during setup: true
Authentication: not requested
```

The connection is encrypted. Would the relay also accept the shipping account’s password? They can check with `mailer.sync().probe().withAuthentication().connection()`. If the login works but the relay refuses a destination, they can [check an approved sample address](/debugging.html#section-probe-recipients) without uploading a shipping label.

That fixes the application's connection to its relay. The email, however, still has some travelling to do.

## Some of these emails contain more than shipping labels

One of their regular customers has another question: who else can read the pricing agreements they exchange through the portal? Those PDFs contain negotiated prices and discounts, after all. The developers have a good answer about the connection to their relay. What about the rest?

### The relay can still read it

That TLS connection ends at the relay, which receives the message and forwards it to the partner's mail service. Even if every connection along the route uses TLS, the servers at either end can still read the PDF. Each connection being encrypted doesn't make the content unreadable to the systems handling it:

```mermaid
%%{init: { "flowchart": { "padding": 8, "nodeSpacing": 28, "rankSpacing": 20 } } }%%
flowchart LR
    accTitle: TLS encrypts each connection, but every system can read the pricing agreement
    accDescr: A Java worker sends a pricing agreement through Staple & Sons' SMTP relay and the partner's mail service to the intended recipient. Even with TLS on every connection, all four nodes can read the PDF. TLS protects the connections, not the message from the systems at either end. The message has no S/MIME encryption yet; no compromise of those systems is assumed here.

    app["Java worker<br/>(can read the PDF)"] -->|TLS| relay["Staple & Sons<br/>SMTP relay<br/>(can read the PDF)"]
    relay -->|SMTP + TLS| mailbox[("Partner's<br/>mail service<br/>(can read the PDF)")]
    mailbox -->|TLS| reader["Intended<br/>recipient<br/>(can read the PDF)"]

    classDef readable fill:#FDE8E8,stroke:#B83232,color:#821B1B,stroke-width:2px;
    class app,relay,mailbox,reader readable;
    linkStyle default stroke:#3D8054,color:#234D32,stroke-width:2px;
```

### Signing and encrypting the pricing agreement

To protect the pricing agreement itself, they decide to use [S/MIME](/security.html#section-sending-smime). A recipient can validate a signature to check the signing identity and detect changes to the signed content. Reading the encrypted content requires the matching private key, so the mail servers can pass along the PDF without being able to read it. The [S/MIME specification](https://www.rfc-editor.org/rfc/rfc8551.html#section-1) describes that message protection; it doesn't depend on every SMTP hop providing it.

They start with those few partners, which also makes the certificate arrangements manageable. They establish which certificates belong to which recipients through a trusted process, agree how signatures will be checked and decide what happens when certificates change or expire. The signing keys stay out of the source repository and only the sending component that needs them gets access. If a valid recipient certificate is missing, the mail waits. Quietly falling back to plaintext would undo the arrangement they just made with the customer.

With `smime-module` installed, they take their usual email builder, already containing the pricing agreement PDF and one partner recipient. They've loaded their signing-key configuration into `companySigningConfig` and that partner's verified certificate into `partnerEncryptionConfig`:

```java
Email protectedPricingAgreement = pricingAgreementEmailBuilder
    .signWithSmime(companySigningConfig)
    .encryptWithSmime(partnerEncryptionConfig)
    .buildEmail();
```

Their outbox adapter builds this Email when loading the claimed agreement. Only the sending process needs access to the signing key. The archive keeps the approved document and attempt details, leaving the signing configuration out of storage. The dispatcher uses the same grant and completion handling as before. In a test exchange, the partner decrypts the message and verifies the signature. A test client without the corresponding private key cannot read the PDF. The relays still forward the email as usual.

If the partner automates processing of that PDF, its application can check [the selected document's protection](/security.html#section-inspecting-received-protection) against an explicitly approved signing key before acting. A mathematically valid signature elsewhere or a claimed From address does not supply that approval. The [receiving recipe](/email-workload-field-guide.html#check-a-partner-document-before-processing-it) shows a process-or-hold decision while keeping usable bytes and retained original input distinct.

---

<a href="/case-studies/polar-meridian.html" aria-label="Read the Polar Meridian Systems case study" style="display:block; width:fit-content;">
  <img src="/assets/journal/company-logos/polar-meridian-systems.png" alt="Polar Meridian Systems" class="journal-paragraph-image image-align-left" style="width:200px;" />
</a>

Polar Meridian Systems attaches an encryption certificate to each `Recipient`, so one message can go to several partners with different keys. Staple & Sons keeps it on the email builder for these one-partner exchanges. RelayDesk's wholesale conversations use [OpenPGP](/security.html#section-sending-openpgp) where that is what its customer's partners already use.

---

### Protecting the archived copy

Security by design means protecting the copy they kept too: they encrypt the archived PDF, with separately managed keys and restricted access to decryption.

## Back to selling office furniture

After testing the troublesome cases once more, the developers switch quotation sharing back on without ordering another server. They have records to investigate and a retry job that is now more discerning about what to retry. Bounces and complaints still need attention, but email can go back to being a small part of their week.

The troll farm is still operating, but Staple & Sons is now as uninteresting to them as they already were to everyone else.

*The next two case studies visit Polar Meridian Systems for an enterprise mail setup, and RelayDesk, where the customers bring their own mail servers.*
