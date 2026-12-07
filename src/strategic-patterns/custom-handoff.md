---
title: "Prepare with SJM, hand off anywhere"
description: "Keep SJM's composition, validation and protection while delivering prepared mail to HTTPS or a broker instead of SMTP."
stack: "CustomMailer · HTTPS · RabbitMQ variation · S/MIME"
demoSlug: "custom-handoff"
tacticalScenarios:
  - title: "A partner update must stay confidential"
    url: "/email-workload-field-guide.html#a-partner-update-must-stay-confidential"
patternOrder: 9
permalink: "/patterns/custom-handoff.html"
mermaid: true
---

## Start here

Download and extract the [complete Simple Java Mail sources](https://github.com/bbottema/simple-java-mail/archive/refs/heads/codex/10.0.0.zip), or use your existing [matching source checkout](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0). Open a terminal in the directory containing `pom.xml` and `tools/`.

You'll need Docker Engine or Docker Desktop with Linux containers and Compose 2.24.4 or newer. Set aside several GB of disk space and at least 4 GB of Docker memory, with more room for brokers and workflow engines. Docker runs the JDK, Maven and the services for each demo. The local examples use synthetic data and run without a real mail account.

Run these commands from that directory:

```text code-small
docker compose -f tools/integration-patterns/custom-handoff/compose.yaml up --build -d --wait
docker compose -f tools/integration-patterns/custom-handoff/compose.yaml run --rm scenario
```

Open [the handoff results](http://localhost:8787/jobs). A successful job is `HANDED_OFF`; a rejected package or lost confirmation is `HELD`. The scenario also verifies/decrypts the stored package inside Docker. No SMTP server runs in this stack.

## Follow one job

Start at [`HandoffApplication.submit`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/custom-handoff/src/main/java/org/simplejavamail/examples/handoff/HandoffApplication.java). Its normal Mailer call reaches `HandoffTransport.sendMessage`, which packages the prepared MIME in [`HandoffPackage`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/custom-handoff/src/main/java/org/simplejavamail/examples/handoff/HandoffPackage.java). Follow it into [`HandoffReceiver`](https://github.com/bbottema/simple-java-mail/blob/codex/10.0.0/tools/integration-patterns/custom-handoff/src/main/java/org/simplejavamail/examples/handoff/HandoffReceiver.java) for verification and storage. Read the HTTPS or RabbitMQ mechanics last; neither changes the role of SJM's preparation.

Compare a successful package with one stored by the receiver whose HTTPS confirmation was lost. The second job stays on hold because the sender can't tell whether it arrived. Even a successful callback reports `UNKNOWN` for SMTP acceptance, since there's no SMTP server in this example. Once you've checked that, try the broker version.

## The problem

You need to prepare a signed or encrypted email, but the receiving system expects an HTTPS request, broker message or file. You'd like to keep SJM's MIME and protection work while changing how the result gets there.

## Non-SMTP handoff

Use the normal Email and Mailer APIs to prepare the message. SJM runs the applicable policy checks, validation, MIME preparation and protection before calling `CustomMailer`. Your callback then packages that prepared message and sends it to the HTTPS gateway.

```mermaid
flowchart LR
    accTitle: Prepared mail handed to a non-SMTP destination
    accDescr: Normal Email and Mailer calls use SJM preparation and protection. CustomMailer delivers MIME and separate envelope metadata to either HTTPS or a broker. The receiving application then processes or stores the package.
    email["Email + Mailer API"] --> prepared["SJM preparation + protection"]
    prepared --> custom["CustomMailer"]
    custom --> gateway["HTTPS gateway"]
    custom --> broker["RabbitMQ variation"]
    gateway --> receiver["Application processing + storage"]
    broker --> receiver
```

The example doesn't start or configure an SMTP server. The receiver can store or process the package without ever sending email, so you need to define what its acceptance means and what happens afterwards.

## Protected packages

Send the prepared MIME bytes alongside the separate envelope data, including hidden recipients. Keep Email, Mailer, configuration and private-key objects out of the package. If you rebuild MIME from parsed fields, you can change the bytes and break the protection you're trying to preserve.

The receiver decrypts the synthetic partner message, verifies its signature and stores an encrypted copy. Its development certificate and archive key let you try those steps locally. You'll need your own way to establish trust and manage keys for real partners.

## Choose the destination

Start with HTTPS. Both versions prepare and protect mail before handing it off. Look for the confirmation from the destination and track later processing separately.

- **HTTPS.** The client verifies the server’s certificate and hostname. A successful response confirms acceptance by the gateway.
- **RabbitMQ.** A broker confirmation records publication of the persistent message. Check the separate consumer for the processing result.
- **Lost confirmation.** Keep the job on hold. Check the receiver’s records and its duplicate-handling rules before retrying a package it may already have stored.

The receipt records `UNKNOWN` for SMTP acceptance. The demo rejects requests for DSNs, onward TLS, or recipient-rejection behavior. If you adapt the callback for another destination, such as storage or SFTP, map each requested feature to behavior that destination supports and reject unsupported requests.

The HTTPS scenario checks protection, hidden-envelope recipients, duplicate input, rejected packages, and a package stored before confirmation was lost.

```json code-small
{"pattern":"custom-handoff","mode":"https","smtpServer":false,"preparedProtectionVerified":true,"duplicateSuppressed":true,"smtpAcceptance":"UNKNOWN"}
```

<details class="doc-disclosure">
<summary>Try the RabbitMQ version</summary>

Stop the HTTPS stack first. Then use both Compose files to start RabbitMQ and run the scenario. Check the broker confirmation and the consumer’s result separately.

```text code-small
docker compose -f tools/integration-patterns/custom-handoff/compose.yaml down --volumes --remove-orphans
docker compose -f tools/integration-patterns/custom-handoff/compose.yaml -f tools/integration-patterns/custom-handoff/rabbitmq.yaml up --build -d --wait
docker compose -f tools/integration-patterns/custom-handoff/compose.yaml -f tools/integration-patterns/custom-handoff/rabbitmq.yaml run --rm scenario
```

</details>

## Source and cleanup

[Download the examples](/assets/guides/integration-patterns/strategic-patterns.zip). The [source README](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns/custom-handoff) describes the gateway contract; the [workbench notes](https://github.com/bbottema/simple-java-mail/tree/codex/10.0.0/tools/integration-patterns) describe resources and verification. You implement the handoff in your application with CustomMailer.

```text
docker compose -f tools/integration-patterns/custom-handoff/compose.yaml down --volumes --remove-orphans
```

This removes the demo's containers and data. Leave out `--volumes` if you'd like to inspect the stored packages later, and avoid pruning other Docker projects.

If you used RabbitMQ, include its file on cleanup:

```text code-small
docker compose -f tools/integration-patterns/custom-handoff/compose.yaml -f tools/integration-patterns/custom-handoff/rabbitmq.yaml down --volumes --remove-orphans
```
