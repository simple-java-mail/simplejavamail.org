---
title: "Set Phasers to Synchronize: Concurrency Lessons from Simple Java Mail"
description: "How Simple Java Mail handles busy queues and shared connections so one send’s cancellation doesn’t get in the way of another."
date: "2026-12-02"
category: "Library design"
mermaid: true
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/set-phasers-to-synchronize
banner-type: info
banner-header: "From the author"
banner-body: |-
  Going through Simple Java Mail’s concurrency code feels a bit like wandering into the Upside Down in Stranger Things. This time I thought I’d show you what I found.
---

The last one out could turn off the lights. That was the idea behind Simple Java Mail’s SOCKS bridge. The hard part was knowing whether the last send really was the last one.

![A retro-futurist space officer fires a beam that brings floating clocks into sync.](/assets/journal/articles/set-phasers-to-synchronize/set-phasers-to-synchronize.jpg)

*Set phasers to ~~stun~~ synchronize!*

We got a pretty thorough drilling in concurrency in my computer science class. You know, semaphores, latches, barriers, that sort of thing. Later, writing enterprise Java with servlets, Spring and JPA, I could see bits of the machinery through the cracks in the floorboards. Every so often there was a lever I could reach. An `@Async` here, a `ThreadLocal` there.

I was used to working onstage, but building Simple Java Mail sometimes meant going down to see who was running the machinery. Somehow, when a job interviewer asked me whether I’d done any concurrent programming, my own SOCKS bridge slipped my mind. I’d put a `Phaser` in the thing to keep track of which sends were still using it. Turns out maintaining a mail library gives you plenty of practice.

## Let's see how Eva and Max share a Mailer

Imagine Eva in sales emailing a quote to a customer. At the next desk, Max sends an order confirmation. The application uses one Mailer for both.

## Can Eva turn off the SOCKS bridge?

In SJM 9.3.10, the two sends could share a little local bridge that forwarded JavaMail’s unauthenticated proxy connections through an authenticated SOCKS proxy. Suppose Eva’s send finishes just as Max’s is about to connect. If his send has already registered, Eva’s worker has to leave the bridge running for him. I covered its origins in [A tale of two proxies](/journal/the-libraries-behind-simple-java-mail.html#a-tale-of-two-proxies).

New sends could arrive while it was running, so in 2016 I reached for a [`Phaser`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/Phaser.html). With a `Phaser`, sends could register before submission and deregister when they finished. And because it sounded really cool.

| Java tool | Add sends while others run | Mark a send done without waiting for the others | Tell when none are left | sounds very cool? |
|---|---|---|---|---|
| [`CountDownLatch`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/CountDownLatch.html) | Fixed starting count | ✓ | ✓ For that fixed count | not really |
| [`CyclicBarrier`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/CyclicBarrier.html) | Fixed number of parties | Waits at the barrier | Can signal when all parties arrive | pretty cool |
| [`Phaser`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/Phaser.html) · used in 2016 | ✓ | ✓ | ✓ | very cool |
| [`AtomicInteger`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html) · chosen for 6.0.0 | ✅ | ✅ | ✅ | somewhat, mostly because I'm a Fallout fan |

By Simple Java Mail 6.0.0, I had replaced it with an `AtomicInteger`. I wasn't asking sends to wait for each other or advance through phases. I was counting them: one more send, one less send. Registration happened before executor submission, and the send closure decremented the counter in `finally`.

Take the [atomic counter](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html) on its own for a moment. Eva’s worker sees the count drop to zero. Before it calls `stop()`, Max’s send registers and brings the count back up to one. Both updates are correct, yet Eva’s worker is about to shut down the bridge Max needs.

The May 2019 version used the same lock for registration and the zero check, holding it until `stop()` returned.

<details class="doc-disclosure">
<summary>See the May 2019 Java implementation</summary>

Here’s the relevant code, with the logging left out.

```java
private void increaseSmtpConnectionCounter() {
    synchronized (smtpConnectionCounter) {
        smtpConnectionCounter.incrementAndGet();
    }
}

private void shutDownProxyServerIfRunningAndCurrentBatchCompleted() {
    synchronized (smtpConnectionCounter) {
        if (smtpConnectionCounter.decrementAndGet() == 0) {
            if (proxyServer != null) {
                synchronized (proxyServer) {
                    if (proxyServer.isRunning() && !proxyServer.isStopping()) {
                        proxyServer.stop();
                    }
                }
            }
        }
    }
}
```

The bridge’s own [monitor lock](https://docs.oracle.com/javase/specs/jls/se11/html/jls-17.html#jls-17.1) coordinates startup and shutdown. The sends themselves run outside both locks, so they can still overlap.

</details>

But `stop()` could return before the bridge had actually stopped. The old `stop()` closed the listening socket and left the listener thread to clean up and clear the running flag. Max’s send could register in that interval, see the bridge still marked as running, and try to connect. During the 10.0.0 work, I changed `stop()` to wait for the listener to exit with `join()`.

That’s three locks just to switch the lights off. Here’s how they fit together:

```
lock send counter {   // New sends take this lock to register.
    decrement send count
    if other sends remain: return

    lock bridge {     // Starting the bridge takes this lock too.
        if not running or already stopping: return

        lock lifecycleMonitor {
            mark bridge as stopping
            capture listening socket and listener thread
        }             // The listener needs this lock to clear its state.

        close listening socket
        wait for listener to exit
    }
}                     // New sends can register again.
```

#### Is that... Cthulhu under the floorboard?

That was just the bridge. Here’s what else can go on under those floorboards, depending on what you switch on.

<div class="journal-eldritch-frame">
<div>

##### Cthulhu’s Will

1. Thou shalt run synchronous sends and probes on the caller’s thread.
2. Thou shalt [dispatch async work](/sending-and-execution.html#section-async-queue) on an executor. The app can supply one for the Mailer or [batch work](/smtp-connection-pooling.html#option-batch-facade).
3. Thou shalt watch deadlines by timer and [dispatch parked retries](/sending-and-execution.html#section-mail-send-retries) when they wake.
4. Thou shalt let Angus [share a write-timeout scheduler](/configuration.html#socket-timeouts), including one the app supplies.
5. Thou shalt [tend the pool](/smtp-connection-pooling.html#option-mailer). Open connections in the background where the route allows and retire stale ones.
6. Thou shalt [use Angus’s transport hook](https://github.com/eclipse-ee4j/angus-mail/pull/228) for direct authenticated SOCKS in 10.0.0. Lay the bridge’s threads to rest.
7. Thou shalt [dispatch progress separately](/analyzing-send-results.html#section-live-progress). The app can supply executors for progress and results.
8. Thou shalt use another worker to retire queued sends after cancellation or timeout.
9. Thou shalt [drain accepted work](/sending-and-execution.html#section-mailer-lifecycle) before the cleanup thread closes the Mailer’s resources.
10. Thou shalt [staff the optional CLI daemon](/cli.html#section-daemon) to accept connections, run commands, return replies and retire idle Mailers.

</div>
</div>

<p class="journal-eldritch-reaction"><img src="/assets/journal/articles/set-phasers-to-synchronize/Captain%20SJM%E2%80%99s%20Explosive%20Shock%20Gasp.jpg" alt="" style="width: 50%;"></p>

## Where does Eva’s quote wait?

In Simple Java Mail 10.0.0, Angus can handle [authenticated SOCKS directly](/configuration.html#section-proxy-bridge-ports). Eva and Max still have a Mailer to share. This time give it one worker and one spot in the queue, then let Max hit Send first.

```java
mailerBuilder
    .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
        .withThreadPoolSize(1)
        .withQueueCapacity(1)
        .build());
```

Max’s order confirmation is still on the wire when Eva hits Send, so her quote takes the one free spot in the queue. It’ll wait there until the worker is done with Max’s confirmation, but the portal gets its `MailSend` right away:

```java
MailSend<MailSubmissionReceipt> quoteSend = mailer.async().sendMail(quote);
// getCompletion(): a pending Future
// requestCancellation(): the portal calls this if Eva clicks Cancel.
```

<details class="doc-disclosure">
<summary>What if the queue fills?</summary>

The [async queue capacity](/sending-and-execution.html#section-async-queue) determines how many jobs can wait and which queue SJM uses.

| Capacity you set | What it means | Queue SJM uses |
|---|---|---|
| `n = -1` (default) | SJM sets no limit on how many tasks can wait. | `LinkedBlockingQueue` |
| `n = 0` | There’s no waiting room. A worker must take the task directly. | `SynchronousQueue` |
| `n > 0` | Up to `n` tasks can wait in addition to the ones already on workers. | `ArrayBlockingQueue` |

Set the capacity to zero while Max still has the worker and there’s nowhere for Eva’s quote to wait. Depending on the overflow policy, SJM either rejects her submission or gives the portal a limited time to find a free worker.

| Overflow policy | Builder method on AsyncExecutionConfig.builder() | What happens when there’s no room |
|---|---|---|
| `REJECT` | `.rejectWhenFull()` | The portal gets its `MailSend` back right away. Its completion fails with rejection reason `QUEUE_FULL`. |
| `WAIT_FOR_CAPACITY` | `.waitForCapacity(Duration)` | The call waits up to the configured limit for a free worker at `n = 0` or a queue slot at `n > 0`. If one opens in time, SJM admits the send. If the wait times out, the completion fails with `CAPACITY_WAIT_TIMED_OUT`. |

Suppose a third email arrives in the one-slot setup while Max is sending and Eva is still queued. That third click runs into backpressure.

Give the third send up to 250 ms to get into the queue. If Max finishes 100 ms later and the worker picks up Eva’s quote, the third email takes her slot and the portal gets its `MailSend` back. That’s 100 ms inside `sendMail(...)` just to get the email in line, before the worker even starts sending it.

</details>

While her quote waits, Eva opens the PDF she just attached. Yesterday’s prices. **She clicks Cancel**.

## Did Cancel catch the quote?

Max is still sending, so Eva might be in time. The portal has kept the `MailSend` handle for her quote. Her Cancel button calls one method on it.

```java
quoteSend.requestCancellation();
```

“Cancellation requested” is something the portal can show Eva straight away. It can update that message when `quoteSend.getCompletion()` finishes. Each call to `getCompletion()` returns a detached `CompletableFuture`, so calling `cancel()` on that future would only cancel the portal’s view. [Send cancellation and deadlines](/sending-and-execution.html#section-send-deadlines)

<div class="journal-diagram-single-lane" style="max-width: 31rem;">

```mermaid
%% journal: compact
%%{init: {"flowchart": {"nodeSpacing": 16, "rankSpacing": 28, "padding": 8}}}%%
flowchart LR
    accTitle: When Eva clicks Cancel
    accDescr: The same click can retire the quote before SMTP, request an abort while submission is under way, or arrive after the relay has already accepted the quote.
    C["Eva clicks<br/>Cancel"] -->|Queued| Q["Retire quote"]
    C -->|Sending| S["Request abort"]
    C -->|Accepted| A["Too late to<br/>stop"]
```

*Move Eva’s click a few milliseconds and the customer may already be owed a correction.*

</div>

What if Max finishes just as Eva clicks? The newly free worker tries to claim the quote (`QUEUED` to `RUNNING`) while Eva’s click tries to retire it (`QUEUED` to `FINISHING`). Both go through the same `AtomicReference`, so only one compare-and-set can win. If Eva wins, SJM frees her place in its queue and she can replace the PDF. On a caller-owned executor a wrapper may still run later, but it finds the quote already retired.

While the message is on the wire, SJM can ask a supported transport to abort the I/O. If the worker is in an application callback, the send still has to wait for that callback to return.

The portal has a harder call to make if the relay’s final reply never comes back. It can’t tell Eva whether the relay accepted her quote, and sending it again could put two copies in the customer’s mailbox. [Reading the submission evidence](/analyzing-send-results.html#section-control-results)

## Could Eva’s cancellation break Max’s confirmation?

Last time, Eva was waiting for a worker. Give both sends a worker this time and let Eva borrow the pool’s only SMTP connection first. Now Max is the one waiting.

```java
mailerBuilder
    .withAsyncExecutionConfig(asyncExecutionConfigBuilder
        .withThreadPoolSize(2)
        .build())
    .withConnectionPoolConfig(connectionPoolConfigBuilder
        .withCoreSize(0)
        .withMaxSize(1)
        .build());
```

The last thing I want is for Max to start writing his confirmation and have Eva’s Cancel click close the socket under him.

The portal’s Cancel button calls `quoteSend.requestCancellation()`. All the portal needs to know is which send belongs to Eva. When the thread sending her quote borrows a connection, SJM registers a callback that can close that socket if she cancels during the loan (her *lease*). Before returning a healthy connection to the pool, the thread calls `stopRegistration.close()`. That keeps Eva’s callback from starting after Max borrows the connection.

If the abort has already started, Eva’s worker waits for it to finish. SJM discards that connection so Max can borrow a healthy one.

<div class="journal-diagram-single-lane" style="max-width: 30rem;">

```mermaid
%% journal: compact
%%{init: {"sequence": {"mirrorActors": false, "actorMargin": 12, "width": 90, "height": 34, "diagramMarginX": 8, "messageMargin": 24, "noteMargin": 6}}}%%
sequenceDiagram
    accTitle: Eva cancels while Max is waiting for a connection
    accDescr: Max asks for the pool's one connection. Eva's worker waits for her running abort action and for disposal of her connection. Max borrows a healthy connection.
    participant E as Eva's quote
    participant P as SMTP pool
    participant M as Max's send
    M->>P: Ask to borrow
    Note over E: Abort in progress
    E->>E: Wait for abort
    E->>P: Await disposal
    P-->>M: Healthy connection
```

*The pool discards the connection that Eva’s cancellation touched.*

</div>

We call this registration fencing. `MailSendControl` runs the stop action outside the registration’s lock, so it can finish while Eva’s worker waits.

Swap the order again and Max already has the connection when Eva clicks Cancel. This time her stop action wakes the worker waiting for *her claim*. Max keeps his socket and carries on sending.

## Who closes the Mailer?

Before Max goes home, he runs a job that emails the day’s dispatch report. The job opens its own Mailer and records the send result in the dispatch log, where the next shift can see whether the relay accepted the report.

```java
try (Mailer mailer = mailerBuilder
        .withSendHandlers(MailSendHandlers.builder()
            .withResultObserver(dispatchLog::record)
            .build())
        .buildMailer()) {
    mailer.async().sendMail(dispatchReport)
        .getCompletion().get();
}
```

The relay says `250 queued`, and SJM cleans up the connection. With no separate executor for `withResultObserver(...)`, the send thread writes the dispatch log inline. SJM counts the send as active until that call returns.

It’s tempting to put `mailer.close()` at the end of that callback. The relay has the report and the log entry is written. What could the Mailer possibly have left to wait for?

The callback we’re still in, as it happens.

<div class="journal-diagram-single-lane" style="max-width: 18rem;">

```mermaid
%% journal: compact
%%{init: {"flowchart": {"nodeSpacing": 20, "rankSpacing": 30, "padding": 8}}}%%
flowchart TD
    accTitle: The final observer would wait for itself
    accDescr: If the inline result observer could wait inside Mailer.close, shutdown would wait for the same observer to return. The Mailer detects the cycle before starting shutdown.
    O["Final result observer"] -->|Waits in close| S["Mailer shutdown"]
    S -->|Waits for observer| O
```

*`close()` catches this circular wait before shutdown begins.*

</div>

SJM throws `IllegalStateException` before shutdown starts. In the example above, the job’s own thread waits for the send to finish and then closes the Mailer when it leaves the `try` block.

With a separate executor, SJM waits for the handoff. The log write can finish later. [Mailer lifecycle](/sending-and-execution.html#section-mailer-lifecycle)

SJM knows which Mailer the thread is working inside because it sets a `ThreadLocal` during the send and its inline observer, even on a thread your application owns. A nested call restores the previous value in `finally`, and `close()` also checks the Mailer’s own workers. If you wait on `closeAsync().get()` inside that observer, you’re back in the circular wait above.

Sometimes the last bit of a send is writing a line in the dispatch log.

---

I started out counting sends in various ways so I’d know when to turn off the lights, and I’ve spent a surprising amount of time since then working out (reviewing Codex patches) when a send is really finished in Simple Java Mail 10.0.0. And then there's still the [deadline](/sending-and-execution.html#section-send-deadlines), a [retry waiting out its backoff](/mail-send-retries.html#section-configure), a [relay to fall back to](/smtp-connection-failover.html#section-policy) and a [sending limit](/sending-and-execution.html#section-sending-limits) to stay within. But that's a story for another time. Or not.

[![RelayDesk’s spiderbot squares off with Cthulhu. Read the RelayDesk case study.](/assets/journal/articles/set-phasers-to-synchronize/relaydesk-spiderbot-vs-cthulhu.png)](/case-studies/relaydesk.html)
