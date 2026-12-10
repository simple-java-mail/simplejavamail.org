---
title: "A committed order needs an email"
description: "When you save an order, also save a request to send the customer a confirmation email. A background job can then send it without creating duplicates on retry."
stack: "Spring Boot · PostgreSQL · JobRunr"
demoSlug: "transaction-outbox"
tacticalScenarios:
  - title: "A few emails a day"
    url: "/email-workload-field-guide.html#a-few-emails-a-day"
  - title: "SMTP may have accepted the message"
    url: "/email-workload-field-guide.html#smtp-may-have-accepted-the-message"
patternOrder: 1
permalink: "/patterns/transaction-outbox.html"
---

## Start here

Download and extract the [complete Simple Java Mail sources](https://github.com/bbottema/simple-java-mail/archive/refs/heads/codex/10.0.0.zip), or use your existing [matching source checkout](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0). Open a terminal in the directory containing `pom.xml` and `tools/`.

You'll need Docker Engine or Docker Desktop with Linux containers and Compose 2.24.4 or newer. Set aside several GB of disk space and at least 4 GB of Docker memory, with more room for brokers and workflow engines. Docker runs the JDK, Maven and the services for each demo. The local examples use synthetic data and run without a real mail account.

Run these commands from that directory:

```text code-small
docker compose -f tools/integration-patterns/transaction-outbox/compose.yaml up --build -d --wait
docker compose -f tools/integration-patterns/transaction-outbox/compose.yaml run --rm scenario
```

Once the demo is running, open [the job records](http://localhost:8787/jobs) and [the test server's capture summary](http://localhost:8788/stats) to compare what the application recorded with what the server received. The first build downloads images and dependencies, which Docker caches for later runs. If you want to run more than one pattern at once, choose different local ports with `PATTERN_PORT` and `PATTERN_SMTP_PORT`.

A successful send should show up as `SUBMITTED`. If the server accepts only some recipients or its reply goes missing, the job stays `HELD` so you can decide what to do. The demo also checks that asking for the same job again doesn't send another email.

## Follow one job

Start at [`PatternEndpoints.submit`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/common/src/main/java/org/simplejavamail/examples/patterns/PatternEndpoints.java), which saves the job before waking a worker. Follow [`OutboxJobs.dispatchCommittedIntents`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/transaction-outbox/src/main/java/org/simplejavamail/examples/patterns/OutboxJobs.java) into [`MailWork.deliver`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/common/src/main/java/org/simplejavamail/examples/patterns/MailWork.java). Before sending, the worker claims the job in a separate database commit. That stops a repeated JobRunr job from sending the same email again. Once you have that flow in mind, read [`JobStore`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/common/src/main/java/org/simplejavamail/examples/patterns/JobStore.java) to see the SQL and how it saves the result.

Try a lost final reply with `docker compose -f tools/integration-patterns/transaction-outbox/compose.yaml run --rm scenario unknown`. Expect one capture and a `HELD` job with `UNKNOWN` acceptance, not an automatic resend.

## The problem

Your customer places an order. The database saves it, but your application crashes before sending the confirmation. Moving the email onto another thread won't help if the process stops before that thread gets to run.

## Where Simple Java Mail helps

The example saves a request to send an email in PostgreSQL. An outbox poller finds that request and creates a JobRunr job with a stable ID. Before calling SJM, the worker records its claim in a separate database commit; after the send, it saves the SMTP result.

JobRunr runs the background work and keeps its job history. Your application still needs to manage the outbox and decide what to do when it can't tell whether mail was accepted. SJM handles the SMTP submission, but that submission can't be part of the database transaction.

The worker uses the [SJM Integration Toolbox](/integration-toolbox.html) to compose and submit the claimed job. The [submission-receipt walkthrough](/analyzing-send-results.html) and [Reading delivery reports](/delivery-reports.html) explain the two kinds of mail evidence the application can save.

<span id="inspect-the-failure-not-just-the-happy-path" aria-hidden="true"></span>

## Try a send where the reply goes missing

The demo tries a normal send, a send accepted for only some recipients, and a send whose final reply goes missing. It also submits the same request twice and supplies a delayed delivery notification. Take a look at the job records and the test server's captured messages to see how each case turned out.

```json code-small
{"scenario":"unknown","state":"HELD","submission":"UNKNOWN","smtpSubmissions":1,"duplicateSuppressed":true}
```

*Part of the result after the test server accepted the message but deliberately dropped its final SMTP reply.*

If the process crashes after SMTP acceptance but before saving the result, the job stays `SENDING`. On restart, the application puts it on hold so you can check what happened before retrying. This avoids automatic duplicates, though it also means some mail that never left may need manual recovery.

<span id="keep-the-boundary-honest" aria-hidden="true"></span>

## Before you adapt this example

- **Run one instance per database.** At startup, this demo holds unfinished `SENDING` jobs on the assumption the previous instance has stopped. For a shared database, track which instance claimed each job. See [Polar Meridian](/patterns/polar-meridian.html).
- **Review partial or uncertain sends before retrying.** The local scenario uses a test mail server and synthetic DSNs. In production, SMTP acceptance records submission. Transactions, brokers and workflows leave that SMTP outcome separate from application state.
- **Verify and match reports.** Check where the report came from, match it to the send, and handle duplicates and late arrivals. Pass small application DTOs to brokers or workflows and keep Email, Mailer and private-key objects inside the application.

## Source, resources and cleanup

[Download the example sources](/assets/guides/integration-patterns/strategic-patterns.zip) and extract them into the matching source checkout. The [source and usage notes](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns/transaction-outbox) explain this pattern; the [shared workbench README](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns) covers resource requirements, container images, licensing and supported architectures.

The memory and disk requirements above are a starting point; brokers and workflow engines may need more. The examples pin their container images, but haven't been tested on every CPU architecture. You don't need a paid service or cloud account to run them locally. Check each framework's licensing before using it in production.

```text code-small
docker compose -f tools/integration-patterns/transaction-outbox/compose.yaml down --volumes --remove-orphans
```

*This removes the demo data for this Compose project. Leave out `--volumes` if you want to keep it, and avoid a global Docker prune that could remove unrelated work.*
