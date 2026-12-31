---
title: "Build a shared enterprise mail service"
description: "Give urgent mail room to send while several application instances share limits, protect messages and keep an archive."
stack: "Java · PostgreSQL · S/MIME · OpenTelemetry"
demoSlug: "polar-meridian"
tacticalScenarios:
  - title: "Login codes behind a newsletter"
    url: "/email-workload-field-guide.html#login-codes-behind-a-newsletter"
  - title: "Three replicas share one account"
    url: "/email-workload-field-guide.html#three-replicas-share-one-account"
  - title: "Reproduce last month's instructions"
    url: "/email-workload-field-guide.html#reproduce-last-month-s-instructions"
caseStudy:
  title: "Polar Meridian case study"
  url: "/case-studies/polar-meridian.html"
patternOrder: 8
permalink: "/patterns/polar-meridian.html"
mermaid: true
---

## Start here

This Docker build needs both the Java library and the case-study helpers. Choose one way to get them.

- **Download two ZIPs.** Extract the [complete Simple Java Mail sources](https://github.com/bbottema/simple-java-mail/archive/refs/heads/codex/10.0.0.zip). Open the directory containing `pom.xml` and `tools/`. Extract the [examples ZIP](/assets/guides/integration-patterns/strategic-patterns.zip) into that same directory, merging the folders. It supplies the helpers under `simplejavamail.org/` that GitHub leaves out of its archive.
- **Use Git.** Clone with the website submodule and enter the checkout.

```text code-small
git clone --recurse-submodules --branch codex/10.0.0 https://github.com/bbottema/simple-java-mail.git
cd simple-java-mail
```

Already have the [matching checkout](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0)? From its root, run `git submodule update --init --recursive` to fetch the matching website sources.

You'll need Docker Engine or Docker Desktop with Linux containers and Compose 2.24.4 or newer. Set aside several GB of disk space and at least 4 GB of Docker memory, with more room for brokers and workflow engines. Docker runs the JDK, Maven and the services for each demo. The local examples use synthetic data and run without a real mail account.

Run these commands from that directory:

```text code-small
docker compose -f tools/integration-patterns/polar-meridian/compose.yaml up --build -d --wait
docker compose -f tools/integration-patterns/polar-meridian/compose.yaml run --rm scenario
```

Open [the jobs](http://localhost:8787/jobs), [attempts](http://localhost:8787/attempts), [limits](http://localhost:8787/limits) and [events](http://localhost:8787/events) to see what the application recorded. These endpoints are only for inspecting the local demo. Its test SMTP servers keep all mail locally.

First, check [which invoice got the last daily place](#shared-sending-limits). Then watch urgent work finish while bulk work waits. You should also see the approved relay switch from A to B and back to A, matching bytes in the protected archive, and an event asking for attention when the scenario makes a result write fail.

## Follow one job

Compare two decisions in [Ravi’s Dispatcher](/assets/journal/articles/polar-meridian/examples/PolarMeridianDispatcher.java). For a bulk job, `reserveBeforePreparing` asks the selected Mailer for [one place](/sending-and-execution.html#section-capacity) before signing. If every place is taken, it defers the job without a quota charge or an archive entry. If the shared quota is exhausted, it gives the place back.

Follow `prepareAndSend` next. In the routine statement scenario, an [envelope preview](/debugging.html#section-preview-envelope) counts the customer and the Finance copy. If the shared budget has only one place left, the statement goes back to the outbox with `waiting_recipients=2`. It skips the full rehearsal and leaves the ledger untouched. Both processes can spend the same budget, so when the statement fits, the dispatcher rehearses it and checks again before charging the rehearsed count in one database transaction.

The demo statement is plain text. To see the same early check save a signing operation, follow a `protected` bulk job while the bulk allowance is exhausted. Only `protected` jobs use S/MIME in this example.

Urgent and routine jobs leave that place available during preparation and risk a full queue afterward. Look in `/attempts` for a request with `_defer_` in its name and a `NO_RECEIPT` entry. The scenario submits five protected jobs while the two dispatchers have room for four. The dispatcher checks `outcome.getAdmissionRejectionReason() == QUEUE_FULL` before deferring the job. That leaves an earlier archived copy under the same request ID. In `/jobs`, match the job’s `submitted_attempt_id` to its later entry in `/attempts`. Query `/archive-proof?id=<job-id>` and check that `attemptId` matches the submitted attempt and `sameBytes` is true.

In the Dispatcher’s `prepare` method, [`finalizeForQueue`](/integration-toolbox.html#section-finalize-for-queue) turns the full rehearsal into the exact Email used for both the archive and the send. The dispatcher still decides which jobs warrant keeping a copy. `PolarStorage` also encrypts the delivery envelope, so the archive preserves instructions that never appear in the visible headers.

The dispatcher uses `send.getOutcome()` to update the original job. The observer records the attempt in the archive. When the scenario deliberately breaks the archive write, check the job’s state alongside the alert in `/events`. An accepted message can need investigation without needing a second send.

Both writes share four workers and 128 waiting places per instance. A slow archive can fill the queue and crowd out a job update. A rejected update leaves the claim in place for reconciliation. If the archive misses a timing, the dispatcher can still record the receipt from `getOutcome()`. A failure generating the observation ID puts the claim on hold before sending.

Find the two held jobs ending in `_observer_partial` and `_observer_unknown`. Their `held_attempt_id` values identify the failed archive updates. PostgreSQL still has the SMTP status and any confirmed recipients on the job itself. Only the partial submission lists an accepted mailbox.

For that job’s code path, start where the application connects the [Dispatcher](/assets/journal/articles/polar-meridian/examples/PolarMeridianDispatcher.java) to the Mailers. Follow `preparation` to see how the protected bytes are produced, then `recordOutcome` to see where the attempt is saved. [Application wiring](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/polar-meridian/src/main/java/PolarMeridianApplication.java) · [Job and attempt storage](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/polar-meridian/src/main/java/PolarStorage.java)

The scenario also injects a result-write failure. Open `/events` for the attention event from that case. The JDBC limiter accounts for recipients across both instances. Each Mailer limits its local workers, queue and SMTP connections. This example does not configure a separate SJM sending rate. [JDBC limiter](/assets/journal/articles/polar-meridian/examples/JdbcDispatchLimits.java) · [Optional telemetry setup](#opentelemetry)

## The problem

Your applications all send through the same mail service. Then Marketing starts a campaign and the login codes get stuck behind it. You need a way to give urgent mail room to go out without letting several instances blow through the shared sending limit.

The [Polar Meridian case study](/case-studies/polar-meridian.html) explains the design. This example uses its [existing Dispatcher helpers](/assets/journal/articles/polar-meridian/examples/README.md) unchanged, adding a database and archive storage so you can run it yourself. It doesn't reproduce the fictional company's throughput or provide a production mail platform.

```mermaid
flowchart LR
    accTitle: Shared enterprise dispatch with separate traffic classes
    accDescr: Two application dispatchers use one database outbox and allowance ledger. Urgent sending can use an approved failover relay; bulk has a separate Mailer. The application stores the protected archive and send results.
    jobs["Application requests"] --> db["PostgreSQL outbox + shared allowance"]
    db --> first["Dispatcher 1"]
    db --> second["Dispatcher 2"]
    first --> urgent["Urgent + routine Mailer → A or approved B"]
    second --> urgent
    first --> bulk["Separate bulk Mailer"]
    second --> bulk
    urgent --> evidence["Archive + result evidence"]
    bulk --> evidence
```

## Urgent mail under bulk load

Two dispatchers share PostgreSQL. Each polls urgent, routine and bulk work independently. Urgent and routine jobs share the primary Mailer and its approved failover route. Bulk jobs use their own Mailer. The scenario queues a bulk backlog and blocks its shared sending allowance, then checks that an urgent job can still finish.

SJM manages the local workers and SMTP connections. Your application decides which jobs can run and how to divide the allowance shared by both instances.

## Shared sending limits

Look for `"routineRecipientCharges": [1, 1, 2, 1]` in the scenario output. Open [the ledger](http://localhost:8787/limits) and follow the `ROUTINE` rows by the end of their request IDs. Both dispatchers share this ledger.

| Request | Recipients charged | What happened |
| --- | ---: | --- |
| `_seed` | 1 | The first email leaves one place in the daily budget. |
| `_invoice` | 1 | The older statement needs two places. This invoice can use the one left today. |
| `_statement` | 2 | Two places become available. The statement gets both before the later invoice. |
| `_later` | 1 | The later invoice goes through when another place opens. |

The scenario changes the test limits through the operator endpoint so you can watch this happen in seconds. In the application, [Ravi’s limiter](/assets/journal/articles/polar-meridian/examples/JdbcDispatchLimits.java) checks the past second and the past 24 hours while it holds the lock for that workload. The number of recipients comes from the rehearsed envelope, including the copy for Finance. Changing relays spends no extra allowance.

A newer invoice might be ready while the other instance is still preparing the statement. Check `olderJobHasPriority` to see why the invoice waits. When the dispatcher picks the statement up again, it keeps priority for up to thirty seconds. Neither a database lock nor an SMTP connection is held during preparation. If the worker stalls, the other invoices can proceed after that interval. The worker that claimed the statement can still finish and submit it.

The original request deadline stays fixed. Look for `EXPIRED` in [the jobs](http://localhost:8787/jobs) if a prolonged daily shortage prevents another turn. Reposting the same ID leaves it expired. A missing result on an already claimed job calls for investigation because SMTP may have accepted it.

If you add [SJM sending limits](/sending-and-execution.html#section-sending-limits), they apply within a single SimpleJavaMail factory. The shared JDBC check still matters across processes. Choose allocations that fit your provider and workload.

## Protected archive

For confidential correspondence, the application uses S/MIME, stores an encrypted archive and submits the finalized EML through the exact-message API. The scenario decrypts urgent and bulk messages, verifies their protection and compares the captured bytes with the copies in the archive.

The Mailers use TLS settings locked by the article's factory configuration. The archive key and generated certificate are public development fixtures. For real correspondence, you'll need to establish partner trust, manage keys securely and decide what your archive must retain.

## Failover and recovery

The demo takes relay A offline, so new connections to it fail. Messages that haven't started sending can go through the approved backup B. Once A is available and due for another check, later jobs go back to A.

Waiting for a worker or a sending allowance doesn't trigger failover. Once submission to the provider begins, SJM won't use connection failover to resend that message. If only some recipients were accepted, or the result is uncertain, your application needs to decide what to do.

## Observation failures

Try making the archive-result write fail and look for the event asking for attention. The mail may have been accepted even though saving the result failed, so a missing record isn't enough reason to send it again.

A client can disconnect while a request is still saving a job. At shutdown the application stops accepting requests and waits for those handlers to finish. Then it stops polling, drains sends and waits for the result workers before closing the database. If a drain times out, the application leaves the resources that worker may need open.

When a dispatcher claims a job, it stores a token that identifies the claim. If the result workers reject the update, look for the attempt ID in the application log. The claim and quota charge stay in place, just as they would if the process disappeared before saving the result. Check the submission records before deciding how to recover it.

## OpenTelemetry

Add the optional Collector file to startup, scenario and cleanup:

```text code-small
docker compose -f tools/integration-patterns/polar-meridian/compose.yaml -f tools/integration-patterns/polar-meridian/observability.yaml up --build -d --wait
docker compose -f tools/integration-patterns/polar-meridian/compose.yaml -f tools/integration-patterns/polar-meridian/observability.yaml run --rm scenario
```

You can read Collector traces with `logs collector` and view metrics at `http://localhost:8789/metrics`. The application creates the SDK and exporters and closes them after the Mailers. It keeps message IDs and recipients out of metric labels.

## Source and cleanup

[Download the examples](/assets/guides/integration-patterns/strategic-patterns.zip). See the [source README](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns/polar-meridian) and [workbench notes](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns) for resource and verification limits.

```text code-small
docker compose -f tools/integration-patterns/polar-meridian/compose.yaml down --volumes --remove-orphans
```

Include the observability file when cleaning that variation. Remove only this project's data, never unrelated Docker resources.

```text code-small
docker compose -f tools/integration-patterns/polar-meridian/compose.yaml -f tools/integration-patterns/polar-meridian/observability.yaml down --volumes --remove-orphans
```
