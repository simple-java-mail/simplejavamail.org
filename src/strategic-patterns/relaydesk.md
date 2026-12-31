---
title: "Operate customer-owned mail routes"
description: "Give each customer its own approved SMTP route without making one customer's outage everybody's problem."
stack: "Java · PostgreSQL · authenticated SMTP"
demoSlug: "relaydesk"
tacticalScenarios:
  - title: "Customers bring their own servers"
    url: "/email-workload-field-guide.html#customers-bring-their-own-servers"
  - title: "The customer rotates credentials"
    url: "/email-workload-field-guide.html#the-customer-rotates-credentials"
caseStudy:
  title: "RelayDesk case study"
  url: "/case-studies/relaydesk.html"
patternOrder: 7
permalink: "/patterns/relaydesk.html"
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

```text
docker compose -f tools/integration-patterns/relaydesk/compose.yaml up --build -d --wait
docker compose -f tools/integration-patterns/relaydesk/compose.yaml run --rm scenario
```

The jobs endpoint at `http://localhost:8787/jobs` needs a demo token to show a customer's records. Use the HTTP client inside the application container to ask for customer A's jobs:

```text code-small
docker compose -f tools/integration-patterns/relaydesk/compose.yaml exec app curl --silent -H "X-Demo-Tenant-Token: tenant-a-local" http://localhost:8080/jobs
```

The fixtures capture synthetic `.test` messages and have no forwarding implementation. TLS uses a development certificate trusted only inside the example images, never in your computer's trust store.

On first startup the demo checks both customers’ routes. If either check fails, the application closes the resources it opened and stops. Check the startup logs before running the scenario.

Once both routes are active, expect ordinary jobs to reach `SUBMITTED`, with partial or uncertain attempts held. A failed credential replacement pauses only A. B should still complete.

## Follow one job

Begin at [`RelayDeskApplication.enqueue`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/relaydesk/src/main/java/RelayDeskApplication.java). After the insert commits, `route.wakeUp()` tells the current registration a reply is waiting. If the connection broke during the commit, repeat the same job ID. RelayDesk checks that the job belongs to this customer and wakes it only if it’s still `READY`.

After an outage, check unfinished sends against the relay first. Once the outbox is available again, ask the route to look for eligible replies. This leaves `SENDING` and held replies alone.

```text
docker compose -f tools/integration-patterns/relaydesk/compose.yaml exec app curl --silent -X POST -H "X-Demo-Tenant-Token: tenant-a-local" http://localhost:8080/wake
```

Look at the callback in `TenantRoute.activate`. When the Mailer calls `dispatchNext`, it has already saved a place for one email and checked that the customer’s pool has room. Follow the grant into the [article’s Java helper](/assets/journal/articles/relaydesk/examples/RelayDeskMailExamples.java). Only then does `claimNextReadyJob` take a row from PostgreSQL. The helper prepares the reply and calls `grant.sendMail(...)`.

Follow `send.getOutcome()` back to `recordOutcome` on the storage executor. It updates only the matching tenant, job and attempt while the row is still marked `SENDING`. The check `outcome.isSuccessfulAndFullyAccepted()` moves it to `SUBMITTED` only after a clean send with full SMTP acceptance. If a write fails, the application checks that the same attempt is still unfinished before placing it on hold. The separate observer can miss a timing sample without losing the ticket update.

If the Mailer cannot generate an observation ID, the helper holds the claim with the startup error. Once the attempt has an ID, a missing timing or history leaves the receipt and failure available through the same outcome.

Look at A's jobs after the scenario. A bad replacement password should pause A while B keeps sending; a valid password lets A resume. These tokens are just for the demo, so you'll need real authentication in your own service.

## The problem

Your support platform sends mail through each customer's own server. When one server stalls, the other customers still need to send. You also need to replace credentials without losing work that's already been accepted for sending.

The [RelayDesk case study](/case-studies/relaydesk.html) explains that setup, and you can use its [original helpers](/assets/journal/articles/relaydesk/examples/README.md) on their own. This Docker application gives you a way to try the ideas with a database and test servers, though it isn't a production service for multiple customers.

```mermaid
flowchart LR
    accTitle: Separate customer sending routes
    accDescr: The application checks each customer's access and selects their approved Mailer. Separate Mailers connect to separate test SMTP servers, and the application saves each result with that customer's jobs.
    requests["Customer requests"] --> app["Authorization + durable dispatch"]
    app --> a["Tenant A Mailer"] --> smtpA["Tenant A SMTP"]
    app --> b["Tenant B Mailer"] --> smtpB["Tenant B SMTP"]
    a --> records["Tenant-scoped attempt evidence"]
    b --> records
```

## Tenant isolation

Each customer's approved host, credentials and sender defaults come from a registry, so a request can't choose arbitrary SMTP settings. The demo uses a separate token per customer to keep requests on their own route and prevent access to another customer's jobs.

The scenario stalls customer A at its only SMTP connection, then queues another reply for A. There’s still room in the Mailer’s waiting queue. With [`onAdmissionGrantedWhenPoolHasRoom`](/sending-and-execution.html#section-pool-grant), the second job stays `READY` in PostgreSQL with an empty Message-ID while B completes a send. Releasing A’s connection lets the next job proceed, even if nobody queues another reply.

You can use the public development tokens to inspect the demo. For a real service, you'll need authentication and authorization, a way to approve destinations, and restrictions on DNS resolution and outgoing connections.

## Independent workers and route replacement

Each customer gets separate workers and local sending limits, so one can't use up another's workers. If you also need to enforce a provider quota across several application instances, you'll need a shared limit.

1. **Pause that customer’s route.** In `TenantRoute.replace`, the application saves the pause in PostgreSQL. Each claim locks that same route row and checks its revision and pause. Even a callback that started earlier leaves the reply alone if the pause won. Then `registration.closeAsync()` stops new callbacks and lets an already claimed reply finish its handoff.
2. **Replace the Mailer.** Close the old Mailer to drain accepted sends, then build the replacement. Check the [delivery preview](/debugging.html#section-preview-envelope) against the approved sample before login. If the addresses match, use [one authenticated recipient probe](/debugging.html#section-probe-recipients) to check the login and relay permissions.
3. **Resume on success.** The new callback captures the approved revision. The application uses `registerPaused()`, publishes the registration and calls `resume()` to check for jobs saved during the change. If the probe fails, that customer stays paused while the others continue.

What happens if the application restarts? The database remembers the pause and revision. A route with a changed password waits for approval again because the demo never saves the password. [Try the restart scenario](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/relaydesk/README.md#restart-after-changing-a-password).

This demo replaces credentials for a fixed set of customers. If your service continually adds and removes customers, you'll also need to limit registry size and retire routes that are no longer used.

## Inspect the evidence

Each entry from `/routes` shows one instant in a customer’s route change. A single immutable `RouteStatus` keeps the revision, pause flag and retirement count together. The operator can read it even while an old Mailer is draining.

Find the jobs ending in `_active` and `_during` in A’s records. The scenario starts a password change while the first reply is waiting for permission to upload. That reply finishes under the old revision. The second arrives during the pause and gets its Message-ID under the new revision. Both should have exactly one copy on A’s relay.

Look for `refusedRecipientBlockedActivation`. The scenario prints the operator’s summary for A.

```text code-small code-compact
SMTP login succeeded.
Recipient #1: ACCEPTED 250
Recipient #2: PERMANENTLY_REJECTED 550 5.7.1
Reset: 250
Route paused.
```

*A accepted the new login and the buyer. It refused the warehouse.*

In [Sam’s helper](/assets/journal/articles/relaydesk/examples/RelayDeskMailExamples.java), `requireApprovedPreview` checks the return address and both mailboxes locally. Then `requireApprovedSample` checks the addresses the relay actually saw. The demo prints the authenticated operator’s summary without the addresses. The final `250` confirms the reset. The relay’s upload count stays unchanged.

The scenario then tries a bad password. A stays paused while B’s job reaches `SUBMITTED`. A resumes after the replacement credentials pass the check.

```json
{
  "independentTenantProgress": true,
  "waitingReplyStayedInDatabase": true,
  "oldRouteRetired": true,
  "inFlightReplyDrained": true,
  "refusedRecipientBlockedActivation": true,
  "failedReplacementPausedOnlyItsTenant": true,
  "partialAndUnknownHeld": true
}
```

- **Isolation.** Each customer can send while the other is stalled. Cross-customer access to jobs and reports is rejected. The scenario also checks duplicate input.
- **Submission evidence.** Partial or uncertain SMTP outcomes stay on hold. If saving a result fails, check what the relay accepted before deciding to resend. Final delivery depends on later feedback.

## Source and cleanup

[Download the examples](/assets/guides/integration-patterns/strategic-patterns.zip). The [source README](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns/relaydesk) lists the endpoints and explains how customer access is checked. The [workbench notes](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns) cover resource requirements, container images, licensing and what has been tested.

```text code-small
docker compose -f tools/integration-patterns/relaydesk/compose.yaml down --volumes --remove-orphans
```

Omit `--volumes` to retain this project's development data. Never use a global Docker prune.
