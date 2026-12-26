---
title: "Turn incoming mail into application data"
description: "Turn delivery reports into data your application can use, then pass it along with Spring Integration."
stack: "Spring Integration · application HTTP endpoint · PostgreSQL"
demoSlug: "incoming-feedback"
tacticalScenarios:
  - title: "The invoice was accepted, then bounced"
    url: "/email-workload-field-guide.html#the-invoice-was-accepted-then-bounced"
patternOrder: 6
permalink: "/patterns/incoming-feedback.html"
---

## Start here

Download and extract the [complete Simple Java Mail sources](https://github.com/bbottema/simple-java-mail/archive/refs/heads/codex/10.0.0.zip), or use your existing [matching source checkout](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0). Open a terminal in the directory containing `pom.xml` and `tools/`.

You'll need Docker Engine or Docker Desktop with Linux containers and Compose 2.24.4 or newer. Set aside several GB of disk space and at least 4 GB of Docker memory, with more room for brokers and workflow engines. Docker runs the JDK, Maven and the services for each demo. The local examples use synthetic data and run without a real mail account.

Run these commands from that directory:

```text code-small
docker compose -f tools/integration-patterns/incoming-feedback/compose.yaml up --build -d --wait
docker compose -f tools/integration-patterns/incoming-feedback/compose.yaml run --rm scenario
```

Once the demo is running, open [the job records](http://localhost:8787/jobs) and [the test server's capture summary](http://localhost:8788/stats) to compare what the application recorded with what the server received. The first build downloads images and dependencies, which Docker caches for later runs. If you want to run more than one pattern at once, choose different local ports with `PATTERN_PORT` and `PATTERN_SMTP_PORT`.

A successful send should show up as `SUBMITTED`. If the server accepts only some recipients or its reply goes missing, the job stays `HELD` so you can decide what to do. The demo also checks that asking for the same job again doesn't send another email.

## Follow one job

Begin at [`PatternEndpoints.report`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/common/src/main/java/org/simplejavamail/examples/patterns/PatternEndpoints.java) to see how received mail enters the application. It converts the EML into an Email, then passes the report data to [`JobStore.recordFeedback`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/common/src/main/java/org/simplejavamail/examples/patterns/JobStore.java), which matches it to a job and saves it. From there, follow the job ID and action into [`IncomingFeedback`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/incoming-feedback/src/main/java/org/simplejavamail/examples/patterns/IncomingFeedback.java) and its business HTTP endpoint. That endpoint gets a small message it can act on without needing to understand MIME.

Append `delayed` to the scenario command. The HTTP events show `DELAYED` and then `RELAYED`. A second copy of the delay arrives in a different email. The job still says `RELAYED` and the business endpoint receives no second delay.

## The problem

You want a delivery notification to become something the rest of your application can act on, such as a small HTTP message. If every consumer has to parse diagnostic text or understand raw MIME, that simple task soon spreads mail-specific code everywhere.

## Where Simple Java Mail helps

The receiving endpoint converts an EML file into an Email and reads its DeliveryStatusReport. Once the application has matched the report to a send, it passes a job ID and action to Spring Integration, which calls the demo's business HTTP endpoint.

SJM reads the mail and gives you typed report data. You decide whether to trust it, which job it belongs to and what it means for the business. Spring Integration then carries the resulting HTTP request to your service.

The [submission-receipt walkthrough](/analyzing-send-results.html) and [Reading delivery reports](/delivery-reports.html) explain the mail APIs used here.

## Delivery reports into application data

Look for `getDeliveryStatusReport()` after the ordinary Email conversion. The application checks the envelope ID against the saved attempt and the reported mailbox against the accepted recipient. This demo has at most one accepted recipient per job. A report for another mailbox, a rejected address or an attempt without confirmed acceptance needs review. A service sending to more recipients would keep separate delivery results for each.

The example also checks that the action makes sense with the status. A report that says `DELIVERED` alongside `5.1.1` needs review. A temporary problem can mean either a delay or a final failure if the server has given up.

One address can also stand for a mailing list. An `EXPANDED` report says the server expanded that address into others. The demo sends it for review even if the report names only the list.

Check `/events` for `DUPLICATE_REPORT`. PostgreSQL keeps each distinct report and separately records which actions have already been applied for the attempt and mailbox. That second check still works when another action arrived in between. A delay reported after a final failure produces `FEEDBACK_NEEDS_REVIEW` and leaves the failure in place. Only a new matching action reaches the HTTP endpoint.

<span id="inspect-the-failure-not-just-the-happy-path" aria-hidden="true"></span>

## Try a send where the reply goes missing

The demo tries a normal send, a send accepted for only some recipients, and a send whose final reply goes missing. It also submits the same request twice and supplies a delayed delivery notification. Take a look at the job records and the test server's captured messages to see how each case turned out.

```json code-small
{"scenario":"unknown","state":"HELD","submission":"UNKNOWN","smtpSubmissions":1,"duplicateSuppressed":true}
```

*Part of the result after the test server accepted the message but deliberately dropped its final SMTP reply.*

## When the report is saved and the HTTP call fails

The application stores the report, then calls the downstream HTTP service synchronously. If that call fails, look for the `FEEDBACK_HANDOFF_FAILED` event and the `RECORDED_HANDOFF_FAILED` response. The report stays saved.

Submit the same EML again and the application recognizes it as a duplicate. To retry the HTTP work after a failure, record it separately through an outbox or durable messaging.

<span id="keep-the-boundary-honest" aria-hidden="true"></span>

## Before you adapt this example

- **Run one instance per database.** At startup, this demo holds unfinished `SENDING` jobs on the assumption the previous instance has stopped. For a shared database, track which instance claimed each job. See [Polar Meridian](/patterns/polar-meridian.html).
- **Review partial or uncertain sends before retrying.** The local scenario uses a test mail server and synthetic DSNs. In production, SMTP acceptance records submission. Transactions, brokers and workflows leave that SMTP outcome separate from application state.
- **Verify and match reports.** Check where the report came from, match it to the send, and handle duplicates and late arrivals. Pass small application DTOs to brokers or workflows and keep Email, Mailer and private-key objects inside the application.

## Source, resources and cleanup

[Download the example sources](/assets/guides/integration-patterns/strategic-patterns.zip) and extract them into the matching source checkout. The [source and usage notes](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns/incoming-feedback) explain this pattern; the [shared workbench README](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns) covers resource requirements, container images, licensing and supported architectures.

The memory and disk requirements above are a starting point; brokers and workflow engines may need more. The examples pin their container images, but haven't been tested on every CPU architecture. You don't need a paid service or cloud account to run them locally. Check each framework's licensing before using it in production.

```text code-small
docker compose -f tools/integration-patterns/incoming-feedback/compose.yaml down --volumes --remove-orphans
```

*This removes the demo data for this Compose project. Leave out `--volumes` if you want to keep it, and avoid a global Docker prune that could remove unrelated work.*
