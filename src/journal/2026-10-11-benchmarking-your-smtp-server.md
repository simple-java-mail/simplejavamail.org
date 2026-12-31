---
title: "Benchmarking Your SMTP Server"
description: "When order confirmations back up, should I tune the Mailer or talk to the SMTP relay operator? I used Simple Java Mail to reproduce both bottlenecks on one Postfix relay. A second relay let me check what happened after acceptance."
date: "2026-12-07"
category: "Engineering practice"
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/benchmarking-your-smtp-server
banner-type: info
banner-header: "From the author"
banner-body: >-
  I wanted to show how SJM 10 can help you analyse an SMTP server's performance.
  Its connection controls let me change how the Mailer opened and reused connections, and its diagnostics showed me where the time went.
  This is the most mechanical entry in the Journal, so I used AI to help shape the analysis.
---

Say the checkout is working and order confirmations are piling up. Giving the Mailer another worker takes a couple of lines of Java. Before I do that, I want to know whether the sends are waiting for a worker or the relay is turning connections away. In the second case, I'd want replies I could take to whoever runs it.

I used Simple Java Mail 10 and two listeners on a Postfix 3.11.8 relay to reproduce those bottlenecks. A second Postfix instance on the same private Docker network received forwarded test messages, so I could see what reached the mailbox after the first relay replied `250`. [Download the runnable lab and captured evidence](/assets/journal/articles/benchmarking-your-smtp-server/smtp-benchmark-lab.zip)

## Probe the relay and rehearse the email

Before I tried to make the queue grow, I checked what the relay offered and what the Mailer would hand it. On a fresh connection, the [probe](/debugging.html#section-smtp-capabilities) showed that `AUTH` and `REQUIRETLS` appeared after STARTTLS, and the relay advertised a `SIZE` of 2,097,152 bytes. I rehearsed the text message and a copy with a 192 KiB attachment to get the encoded sizes and check that both went to the same envelope recipient.

```text code-small code-compact
SMTP connection probe: SUCCESS
Endpoint: relay.bench.test:2525 (smtp)
Before TLS: {8BITMIME=[], CHUNKING=[], DSN=[], ENHANCEDSTATUSCODES=[], ETRN=[], PIPELINING=[], SIZE=[2097152], SMTPUTF8=[], STARTTLS=[], VRFY=[]}
STARTTLS: completed
After TLS: {8BITMIME=[], AUTH=[PLAIN LOGIN], CHUNKING=[], DSN=[], ENHANCEDSTATUSCODES=[], ETRN=[], PIPELINING=[], REQUIRETLS=[], SIZE=[2097152], SMTPUTF8=[], VRFY=[]}
Authentication: succeeded (LOGIN)

small workload
envelopeRecipients=[bench@sink.bench.test]
encodedBytes=2384

large workload
envelopeRecipients=[bench@sink.bench.test]
encodedBytes=271870
```

*Selected lines from the captured probe and rehearsal output.*

I kept each workload fixed and gave every send a distinct, same-length Message-ID so I could match the receipt to the logs and mailbox. On every accepted submission, the receipt's reported size matched the corresponding offline rehearsal. [Rehearsal and its output](/debugging.html#section-rehearse-message)

The example reads `small.eml` and `large.eml` from the lab's output directory.

```java code-expandable
var mail = SimpleJavaMail.withConfig(ConfigLoader.builder().load());
var relay = mail.mailerBuilder()
        .withSMTPServer("relay.bench.test", 2525, "bench", "fixture-only")
        .withTransportStrategy(TransportStrategy.SMTP_TLS)
        .withTlsConfig(TlsConfig.builder().verifyingServerIdentity(true).build())
        .withConnectionConfig(ConnectionConfig.builder().withSessionTimeout(Duration.ofSeconds(8)).build());

try (var mailer = relay.buildMailer()) {
    System.out.println(mailer.sync().probe().withAuthentication().connection());

    for (String file : List.of("small.eml", "large.eml")) {
        var email = mail.emailBuilder().startingFromExactEml(Path.of("/out", file))
                .withEnvelopeSender("bench@relay.bench.test")
                .withEnvelopeRecipients("bench@sink.bench.test")
                .buildEmail();
        var preview = mailer.rehearse(email);
        System.out.println(file);
        System.out.println("envelopeRecipients=" + preview.getEnvelopeRecipients());
        System.out.println("encodedBytes=" + preview.getEncodedSize());
    }
}
```

## See what the connection costs

Before touching the worker count, I wanted to see how much time I was spending getting a connection. I sent the small message in three timed batches of twenty, one message at a time. I tried a fresh authenticated connection for each send, [one connection held open for the batch](/sending-and-execution.html#section-open-connection), and a warm [connection pool](/smtp-connection-pooling.html) with room for one connection. The relay logs showed how many sessions carried the sixty measured messages in each run.

| Connection setup | Sessions used | Accepted per second | p95 for accepted sends |
| --- | ---: | ---: | ---: |
| Fresh connection for each email | 60 | 11.75 | 110.0 ms |
| Open connection per batch | 3 | 49.77 | 21.8 ms |
| Warm pool, maximum one | 1 | 60.35 | 21.2 ms |

All three runs accepted 60 out of 60. For the open batch, I included opening and closing the session in the overall rate and timed each individual send once the connection was open. The pool reused its warmed session across all three batches.

```java code-compact
mailer.withOpenConnection(sender -> {
    for (Email email : batch) {
        sender.sendMail(email);
    }
});
```

With two warm pooled connections on the same listener, the small message reached 116 accepted sends per second. The larger one reached 78.8, or 20.4 MiB/s of accepted encoded content. I'd seen how much the rate could change with the message alone, so I kept the small message fixed when I compared worker and relay limits.

I'd reuse connections for the order worker. For the comparison I wanted to see what Postfix did when several sends tried to connect at once, so I left the optional `batch-module` out of both runs. That gave each send a fresh connection and kept pool waiting out of the timings.

## Two runs levelled off at the same rate

I delayed the end-of-DATA reply by a second on both listeners. At eight sends per wave, both runs reached about **1.85 accepted sends per second**. With two workers, later sends waited in SJM and every send was accepted. In the other run, Postfix refused most connection attempts as soon as they arrived.

### Configure the two runs

I used two workers on port `2528` and eight on `2529`, where Postfix limited each client IP to two simultaneous connections. These are the settings captured from `postconf -P`.

```text code-compact
2528/inet/smtpd_end_of_data_restrictions = sleep 1
2529/inet/smtpd_client_connection_count_limit = 2
2529/inet/smtpd_end_of_data_restrictions = sleep 1
```

I prepare the emails in `wave` before I start the timer. The result observer collects the outcomes, and I wait for every send to finish, including the ones Postfix refuses.

```java code-expandable
int port = 2529;  // 2528 for the two-worker run
int workers = 8;  // 2 for the two-worker run
var outcomes = Collections.synchronizedList(new ArrayList<MailSendOutcome>());
var handlers = MailSendHandlers.builder().withResultObserver(outcomes::add).build();

try (var mailer = mail.mailerBuilder()
        .withSMTPServer("relay.bench.test", port, "bench", "fixture-only")
        .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
                .withThreadPoolSize(workers).build())
        .withTransportStrategy(TransportStrategy.SMTP_TLS)
        .withTlsConfig(TlsConfig.builder().verifyingServerIdentity(true).build())
        .withConnectionConfig(ConnectionConfig.builder().withSessionTimeout(Duration.ofSeconds(8)).build())
        .withSendHandlers(handlers)
        .buildMailer()) {
    long started = System.nanoTime();
    var pending = wave.stream()
            .map(email -> mailer.async().sendMail(email).getCompletion()
                    .handle((receipt, failure) -> null))
            .toArray(CompletableFuture<?>[]::new);
    CompletableFuture.allOf(pending).get(30, TimeUnit.SECONDS);
    double seconds = (System.nanoTime() - started) / 1e9;
    long accepted = outcomes.stream()
            .filter(outcome -> outcome.isSuccessful() && outcome.getSubmissionReceipt()
                    .map(MailSubmissionReceipt::isFullyAcceptedForSubmission).orElse(false))
            .count();
    System.out.printf("%d/%d accepted in %.3f seconds%n", accepted, wave.size(), seconds);
}
```

### Measure the waves

I queued 1, 2, 4 or 8 sends at once. At each wave size I ran one warm-up and timed five more.

```java code-compact
int pacePerSecond = 0;
boolean useOneOpenConnection = false;
boolean sendAsync = true;
for (int width : List.of(1, 2, 4, 8)) {
    for (int repeat = 0; repeat <= 5; repeat++) {
        run.block(mailer, "small", width, repeat, width,
                pacePerSecond, useOneOpenConnection, sendAsync);
    }
}
```

For each point on the chart, I divided the total accepted sends by the combined time of the measured waves.

[![Both runs plateau near 1.85 accepted sends per second. At eight sends per wave, the worker-limited run accepts all forty in 21.717 seconds. The relay-limited run accepts ten and refuses thirty in 5.417 seconds.](/assets/journal/articles/benchmarking-your-smtp-server/plateaus.png "Accepted sends per second and what happened to the forty attempts")](/assets/journal/articles/benchmarking-your-smtp-server/plateaus.png)

*Each rate combines five measured waves. The bars show the outcomes and elapsed times at eight sends per wave.*

To see how the two runs ended up at the same rate, I opened the individual timings from the eight-send waves.

### When the sends waited for a worker

With two workers, the p95 among accepted sends was **4.34 seconds**. The send at that percentile spent **3.28 seconds** waiting for a worker and about a second in submission.

After the wave finished, I printed the timings and any receipt for each send. [Result observer](/analyzing-send-results.html#section-send-timings)

```java code-expandable code-compact
Function<Duration, String> milliseconds = duration -> duration == null
        ? "" : String.format(Locale.ROOT, "%.3f", duration.toNanos() / 1e6);

for (var outcome : outcomes) {
    var messageId = outcome.getEffectiveMessageId() != null
            ? outcome.getEffectiveMessageId() : outcome.getInitialMessageId();
    System.out.println("message_id=" + messageId);
    outcome.getDiagnostics().ifPresent(timing -> {
        System.out.printf("elapsed_ms=%s%nscheduling_ms=%s%n",
                milliseconds.apply(timing.getElapsed()),
                milliseconds.apply(timing.getScheduling().getElapsed()));
        System.out.printf("acquisition_ms=%s%nsubmission_ms=%s%n",
                milliseconds.apply(timing.getConnectionAcquisition().getElapsed()),
                milliseconds.apply(timing.getSubmission().getElapsed()));
    });
    outcome.getSubmissionReceipt().ifPresent(receipt -> {
        System.out.println("receipt=" + receipt.getStatus());
        receipt.getSmtpResponse().map(SmtpServerResponse::getResponse).map(String::strip)
                .ifPresent(reply -> System.out.println("smtp_reply=" + reply));
    });
    outcome.getFailure().ifPresent(failure -> System.out.println("failure=" + failure.getMessage()));
}
```

Here's the send at p95.

```text code-compact
message_id=<m0508000090@bench.test>
elapsed_ms=4343.433
scheduling_ms=3284.117
acquisition_ms=47.686
submission_ms=1008.976
receipt=ACCEPTED
smtp_reply=250 2.0.0 Ok: queued as 7B7F9FD86
```

### When Postfix turned connections away

The 1.11-second p95 covered the ten accepted sends. The refusals showed up as `421` replies when SJM opened a connection, and the Postfix log identified the cap.

```text code-small code-compact
elapsed_ms=2.653
scheduling_ms=0.103
acquisition_ms=2.252
submission_ms=
failure=... SmtpServiceUnavailableException:
  The SMTP server returned 421 while opening the connection;
  its service is temporarily unavailable.

warning: Connection concurrency limit exceeded: 3 from unknown[172.19.0.2] for service 2529
```

*The SJM timings and an excerpt from its failure message, followed by Postfix's warning for the same wave. The connection failed before submission, so `submission_ms` is blank.*

That gave me two different next steps for the same queue. With seconds spent in scheduling, I'd try another worker if the relay had room for it. With `421` at connection opening, I'd take the reply and the relay's concurrency warning to the relay operator.

## Pick the Mailer settings

I tested how many sessions the relay would let me keep open and how fast I could open new ones, with a separate listener for each limit. Both limits produced `421`, so I used the Postfix warning to tell them apart.

- **How many can I keep open?** The control held four authenticated sessions open. On the capped listener, the third and fourth opens failed. Closing one of the two live sessions made room for a new one.
- **How fast can I open them?** On a separate listener I opened and closed one session at a time. Postfix allowed six new connections per IP in 60 seconds, then refused the next two. The next probe authenticated 65 seconds after the last refusal.

I wanted to see what I'd gain by giving the order worker both slots. I ran it with one worker and one pooled connection to leave a slot free for another sender, then tried two of each. Both runs used the same listener with both caps and the one-second reply delay. [Connection pooling](/smtp-connection-pooling.html)

Here `wave` contains one prepared `Email` per worker, each with a distinct Message-ID. The complete runner keeps at most that many sends in flight through each six-message block.

```java code-compact
int sessions = 1;
try (var mailer = mail.mailerBuilder()
        .withSMTPServer("relay.bench.test", 2531, "bench", "fixture-only")
        .withTransportStrategy(TransportStrategy.SMTP_TLS)
        .withTlsConfig(TlsConfig.builder().verifyingServerIdentity(true).build())
        .withConnectionConfig(ConnectionConfig.builder().withSessionTimeout(Duration.ofSeconds(8)).build())
        .withSendHandlers(handlers)
        .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
                .withThreadPoolSize(sessions).build())
        .withConnectionPoolConfig(ConnectionPoolConfig.builder()
                .withCoreSize(0).withMaxSize(sessions)
                .withClaimTimeout(Duration.ofSeconds(8)).build())
        .buildMailer()) {
    var pending = wave.stream()
            .map(email -> mailer.async().sendMail(email).getCompletion())
            .toArray(CompletableFuture<?>[]::new);
    CompletableFuture.allOf(pending).join();
}
```

| Pool maximum and worker count | Accepted | Accepted per second | p95 for accepted sends |
| --- | ---: | ---: | ---: |
| One | 18/18 | 0.985 | 1.017 s |
| Two | 18/18 | 1.966 | 1.023 s |

Giving the order worker both slots nearly doubled the rate. The p95 for accepted sends stayed at about a second.

If another sender shares the IP, I'd start with one worker and one pooled connection. If the order worker gets both slots, I'd try two of each and measure again under normal traffic.

## Follow the TLS requirement past the first relay

All those rates count the first relay's final `250`. When I required verified TLS on the next hop, both test sends got that reply and only one reached the receiving mailbox.

I set [REQUIRETLS](/security.html#section-requiretls) on the same small EML and sent it through the ordinary listener. Postfix had a configured next hop, a trusted lab CA, hostname verification, and `smtp_requiretls_policy=enforce`. I ran the workload twice with distinct Message-IDs, first with the receiving relay advertising `REQUIRETLS` and then with it switched off. [Postfix REQUIRETLS behavior](https://www.postfix.org/REQUIRETLS_README.html) · [RFC 8689](https://datatracker.ietf.org/doc/html/rfc8689#section-4.2.1)

```java code-compact
var protectedEmail = mail.emailBuilder().startingFromExactEml(Path.of("/out/small.eml"))
        .withEnvelopeSender("bench@relay.bench.test")
        .withEnvelopeRecipients("bench@sink.bench.test")
        .withSmtpDeliveryOptions(SmtpDeliveryOptions.builder()
                .withTlsRequiredForOnwardDelivery().build())
        .buildEmail();

try (var mailer = relay.buildMailer()) {
    var receipt = mailer.sync().sendMail(protectedEmail);
    System.out.println(receipt.getStatus());
    System.out.println("requiretls_issued=" + receipt.isRequireTlsUsed());
}
```

| What the receiving relay advertised | What SJM recorded at submission | What I observed downstream |
| --- | --- | --- |
| `REQUIRETLS` over TLS | `250`, `ACCEPTED`, `requiretls_issued=true` | The sink saw `MAIL FROM ... REQUIRETLS` and stored the message. |
| TLS with `REQUIRETLS` disabled | `250`, `ACCEPTED`, `requiretls_issued=true` | TLS still verified. The submission relay returned a delivery report with status `5.7.30`. |

I followed the second message by the queue ID in the `250`. The first line is from SJM’s receipt. The second comes from the same relay when it tried to forward the message.

```text code-compact
250 2.0.0 Ok: queued as 601A2E286
601A2E286: ... tls=secure/!requiretls:none, dsn=5.7.30, status=bounced ...
```

The report in the return mailbox contained the original Message-ID, so I could tie it back to the accepted submission.

An ordinary message reached the mailbox on that same route over verified TLS, so the bounce came down to the missing `REQUIRETLS` capability. When I tried the protected message on a first-hop listener that omitted `REQUIRETLS`, SJM reported `REJECTED` before submission.

## Keep the snapshot with the settings

I'd keep the probe, rehearsed sizes, per-send timings, and relay logs alongside the Mailer settings. If the order queue starts growing, I can check the scheduling time and the relay replies against that snapshot. For a refused connection, I'd bring the relay operator the timestamp and the `421` reply. For a confirmation Postfix accepted but the customer still hasn't seen, I'd bring the queue ID.
