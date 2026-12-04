---
title: "Set Phasers to Synchronize: Concurrency Lessons from Simple Java Mail"
description: "How Simple Java Mail handles busy queues and shared connections so one send’s cancellation doesn’t get in the way of another."
lede: >-
  Eva hits Cancel on a quote with the wrong prices. Max’s order confirmation still needs to go out.
  Follow their sends through Simple Java Mail’s queues, worker threads and shared connections, all the way to shutdown.
  With any luck, we’ll keep our sanity.
date: "2026-12-04"
category: "Library design"
mermaid: true
theme: dark
theme-locked: true
article-style: lovecraftian
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail
banner-type: info
banner-header: "From the author"
banner-body: |-
  I thought I’d finished the article. I’d closed the editor, I think. The last few days have been a blur. I remember looking down. And something… looking back. Where did the sand come from?

  Wait. Why are you here?
---

The last one out could turn off the lights. That was the idea behind Simple Java Mail’s SOCKS bridge. The hard part was knowing whether the last send really was the last one.

![A retro-futurist space officer fires a beam that brings floating clocks into sync.](/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/set-phasers-to-synchronize.jpg)

*Set phasers to ~~stun~~ synchronize!*

We got a pretty thorough drilling in concurrency in my computer science class. You know, semaphores, latches, barriers, that sort of thing. Later, writing enterprise Java with servlets, Spring and JPA, I could see bits of the machinery through the cracks in the floorboards. Every so often there was a lever I could reach. An `@Async` here, a `ThreadLocal` there.

I was used to working onstage, but building Simple Java Mail sometimes meant going down to see who was running the machinery. Somehow, when a job interviewer asked me whether I’d done any concurrent programming, my own SOCKS bridge slipped my mind. I’d put a `Phaser` in the thing to keep track of which sends were still using it. Turns out maintaining a mail library gives you plenty of practice.

## Let's see how Eva and Max share a Mailer

Imagine Eva in sales emailing a quote to a customer. At the next desk, Max sends an order confirmation. The application uses one Mailer for both.

## Can Eva turn off the SOCKS bridge?

<div class="journal-floorboard-trace">

The two sends could share a little local bridge that forwarded JavaMail’s unauthenticated proxy connections through an authenticated SOCKS proxy. Suppose Eva’s send finishes just as Max’s is about to connect. If his send has already registered, Eva’s worker has to leave the bridge running for him. I covered its origins in [A tale of two proxies](/journal/im-a-hack-the-libraries-behind-simple-java-mail.html#a-tale-of-two-proxies).

New sends could arrive while it was running, so in 2016 I reached for a [`Phaser`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/Phaser.html). With a `Phaser`, sends could register before submission and deregister when they finished. And because it sounded really cool.

<div class="journal-tool-comparison-table">

| Java tool | Add sends while others run | Mark a send done without waiting for the others | Tell when none are left | Cool name? |
|---|---|---|---|---|
| [`CountDownLatch`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/CountDownLatch.html) | Fixed starting count | ✓ | ✓ For that fixed count | not really |
| [`CyclicBarrier`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/CyclicBarrier.html) | Fixed number of parties | Waits at the barrier | Can signal when all parties arrive | pretty cool |
| [`Phaser`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/Phaser.html) · 2016 (4.0.0) | ✓ | ✓ | ✓ | very cool |
| [`AtomicInteger`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html) · 2020 (6.0.0) | ✅ | ✅ | ✅ | somewhat, mostly because I'm a Fallout fan |

</div>

<div class="journal-tool-comparison-lists" data-pagefind-ignore>

**[`CountDownLatch`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/CountDownLatch.html)**

- Add sends while others run? Fixed starting count.
- Mark a send done without waiting for the others? Yes.
- Tell when none are left? Yes, for that fixed count.
- Cool name? Not really.

**[`CyclicBarrier`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/CyclicBarrier.html)**

- Add sends while others run? Fixed number of parties.
- Mark a send done without waiting for the others? Waits at the barrier.
- Tell when none are left? Can signal when all parties arrive.
- Cool name? Pretty cool.

**[`Phaser`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/Phaser.html)** · 2016 (4.0.0)

- Add sends while others run? Yes.
- Mark a send done without waiting for the others? Yes.
- Tell when none are left? Yes.
- Cool name? Very cool.

**[`AtomicInteger`](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html)** · 2020 (6.0.0)

- Add sends while others run? Yes.
- Mark a send done without waiting for the others? Yes.
- Tell when none are left? Yes.
- Cool name? Somewhat, mostly because I’m a Fallout fan.

</div>

I’d been using the `Phaser` to keep count. By May 2019 I’d replaced it with an `AtomicInteger`. I added one before handing a send to the executor and took one off in `finally`. That change shipped in 6.0.0 in January 2020.

<div class="journal-field-pair">
  <aside class="journal-field-margin journal-field-margin--loose" data-eldritch-phase="dream" aria-label="Field notebook">
    <span class="journal-field-ramble">Dreamt I had the night watch on a footbridge over the mudflats. By lamplight I ticked off a name in my book for each pair of boots that reached the far bank. Must stop reading about counters in bed.</span>
  </aside>
  <img src="/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/field-note-moonlit-footbridge.png" width="431" height="186" alt="Pencil sketch of people crossing a footbridge by moonlight" loading="lazy" decoding="async">
</div>

Take the [atomic counter](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/concurrent/atomic/AtomicInteger.html) on its own for a moment. Eva’s worker sees the count drop to zero. Before it calls `stop()`, Max’s send registers and brings the count back up to one. Both updates are correct, yet Eva’s worker is about to shut down the bridge Max needs.

I used the same lock to register a send and to check for zero. Eva’s worker held it until `stop()` returned.

<details class="doc-disclosure">
<summary>See the May 2019 Java implementation <small class="journal-disclosure-note" data-pagefind-ignore>I had to look deeper.</small></summary>

Here’s the relevant code, with the logging left out.

<figure class="journal-field-note journal-field-note--archived">

<div class="journal-field-code">
<div class="journal-field-record">
  <time class="journal-field-stamp" datetime="2019-05">May 2019</time>
</div>

```java code-small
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

<p class="journal-field-observation">The listener was still cleaning up.</p>

</div>
<figcaption class="journal-field-margin">
  <span class="journal-field-ramble">Switched off the bedside lamp and heard one more board creak. The heating pipes run right under my bed.</span>
</figcaption>
</figure>

The bridge’s own [monitor lock](https://docs.oracle.com/javase/specs/jls/se11/html/jls-17.html#jls-17.1) coordinates startup and shutdown. The sends themselves run outside both locks, so they can still overlap.

</details>

But `stop()` could return before the bridge had actually stopped. The old `stop()` closed the listening socket and left the listener thread to clean up and clear the running flag. Max’s send could register in that interval, see the bridge still marked as running, and try to connect. During the 10.0.0 work, I changed `stop()` to wait for the listener to exit with `join()`.

That’s three locks just to switch the lights off. Here’s how they fit together:

<figure class="journal-field-note journal-field-note--lock-sketch">

<div class="journal-field-code">
<div class="journal-field-record">
  <span class="journal-field-stamp">Shutdown sketch</span>
</div>

```java code-small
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

<p class="journal-field-observation">Release the inner lock before <code>join()</code>.</p>

</div>
<figcaption class="journal-field-margin" data-eldritch-phase="intrusion">
  <span class="journal-field-ramble">My front door gave three clicks this morning. I kept my hand on the latch until the boots had gone by. It took a pin to get the salt out of the keyhole.</span>
  <img class="journal-field-specimen journal-field-specimen--glimpse" src="/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/field-note-spawn.webp" width="420" height="280" alt="" loading="lazy" decoding="async">
</figcaption>
</figure>

</div>

I added [a transport socket hook to Angus](https://github.com/eclipse-ee4j/angus-mail/issues/227) so Simple Java Mail 10.0.0 can [open the authenticated SOCKS tunnel itself](/configuration.html#section-proxy-bridge-ports) and let Angus carry on with SMTP. That let me retire the local bridge and its forwarding threads.

#### I can see shadows moving under the floorboards

<aside class="journal-field-margin journal-field-diary" aria-label="Diary entry">
  <p class="journal-diary-date">Thursday, 2.10 a.m.</p>
  <p>I shouldn’t have lifted that floorboard. The tapping had stopped by the time I found the clawhammer. I could’ve gone back to bed, but with the hammer in my hand I found myself kneeling down. Strange, I don't remember grabbing the hammer.</p>
  <p>That was Monday. I used to sleep through the foghorn. Tonight somebody turned a page beneath the floor and I sat straight up in bed. Will the next page turn?</p>
</aside>

<aside class="journal-eldritch-whisper" aria-label="Whisper" data-pagefind-ignore><span data-eldritch-word="1">Hush now.</span></aside>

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

<figure class="journal-eldritch-reaction">
  <a href="/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/Captain%20SJM%E2%80%99s%20Explosive%20Shock%20Gasp.jpg">
    <img src="/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/Captain%20SJM%E2%80%99s%20Explosive%20Shock%20Gasp.jpg" alt="Captain SJM gasps in shock" title="Captain SJM’s reaction">
  </a>
</figure>

## Where does Eva’s quote wait?

Eva and Max still have a Mailer to share. Give it one worker and one spot in the queue, then let Max hit Send first.

<figure class="journal-field-note journal-field-note--queue">

<div class="journal-field-code">
<div class="journal-field-record">
  <span class="journal-field-stamp">One worker · one queue slot</span>
</div>

```java
mailerBuilder
    .withAsyncExecutionConfig(
        AsyncExecutionConfig.builder()
            .withThreadPoolSize(1)
            .withQueueCapacity(1)
            .build());
```

</div>
<figcaption class="journal-field-margin" data-eldritch-phase="fixation">
  <span class="journal-field-ramble">“<span data-eldritch-word="1">Lie</span> down a minute,” I told myself. Six drawings of that gate. One figure crossing, one who won’t stand <span data-eldritch-word="1">still.</span> I’ve worn a hole in the paper trying to fit a third.</span>
</figcaption>
</figure>

Max’s order confirmation is still on the wire when Eva hits Send, so her quote takes the one free spot in the queue. It’ll wait there until the worker is done with Max’s confirmation, but the portal gets its `MailSend` right away:

<figure class="journal-field-note journal-field-note--handle">

<div class="journal-field-code">
<div class="journal-field-record">
  <span class="journal-field-stamp">Handle issued</span>
</div>

```java code-small
MailSend<MailSubmissionReceipt> quoteSend = mailer.async().sendMail(quote);
// getCompletion(): a pending Future
// requestCancellation(): the portal calls this if Eva clicks Cancel.
```

<p class="journal-field-observation">The quote is still waiting. <em class="journal-field-whisper">I'm waiting...</em></p>

</div>
<figcaption class="journal-field-margin" data-eldritch-phase="watched">
  <span class="journal-field-ramble">“<span data-eldritch-word="1">I'll keep your place,</span>” said the keeper. My name was already on the ticket. I put my thumb over it. Across the water a thumb covered the same line in his book.</span>
</figcaption>
</figure>

<details class="doc-disclosure">
<summary>What if the queue fills? <small class="journal-disclosure-note" data-pagefind-ignore>I heard a third set of footsteps.</small></summary>

The [async queue capacity](/sending-and-execution.html#section-async-queue) determines how many jobs can wait and which queue SJM uses.

| Capacity you set | What it means | Queue SJM uses |
|---|---|---|
| `n = -1` (default) | SJM sets no limit on how many tasks can wait. | `LinkedBlockingQueue` |
| `n = 0` | There’s no waiting room. A worker must take the task directly. | `SynchronousQueue` |
| `n > 0` | Up to `n` tasks can wait in addition to the ones already on workers. | `ArrayBlockingQueue` |

Set the capacity to zero while Max still has the worker and there is nowhere for Eva’s quote to wait. Depending on the overflow policy, SJM either rejects her submission or gives the portal a limited time to find a free worker.

| Overflow policy | Builder method on AsyncExecutionConfig.builder() | What happens when there’s no room |
|---|---|---|
| `REJECT` | `.rejectWhenFull()` | The portal gets its `MailSend` back right away. Its completion fails with rejection reason `QUEUE_FULL`. |
| `WAIT_FOR_CAPACITY` | `.waitForCapacity(Duration)` | The call waits up to the configured limit for a free worker at `n = 0` or a queue slot at `n > 0`. If one opens in time, SJM admits the send. If the wait times out, the completion fails with `CAPACITY_WAIT_TIMED_OUT`. |

Suppose a third email arrives in the one-slot setup while Max is sending and Eva is still queued. That third click runs into backpressure.

Give the third send up to 250 ms to get into the queue. If Max finishes 100 ms later and the worker picks up Eva’s quote, the third email takes her slot and the portal gets its `MailSend` back. That’s 100 ms inside `sendMail(...)` just to get the email in line, before the worker even starts sending it.

</details>

<aside class="journal-eldritch-whisper" aria-label="Whisper" data-pagefind-ignore><span data-eldritch-word="2">I'll wear your name</span></aside>

While her quote waits, Eva opens the PDF she just attached. Yesterday’s prices. **She clicks Cancel**.

## Did Cancel catch the quote?

Max is still sending, so Eva might be in time. The portal has kept the `MailSend` handle for her quote. Her Cancel button calls one method on it.

<figure class="journal-field-note journal-field-note--cancel">

<div class="journal-field-code">
<div class="journal-field-record">
  <span class="journal-field-stamp">Requested</span>
</div>

```java
quoteSend.requestCancellation();
```

<p class="journal-field-observation">Outcome pending. <em class="journal-field-whisper">I will make you whole...</em></p>

</div>
<figcaption class="journal-field-margin" data-eldritch-phase="missing-time">
  <span class="journal-field-ramble">I tore the ticket at noon. Woke at dusk to find the halves stitched together <span data-eldritch-word="2">with care.</span> My name was down twice. On the back I’d written “<span data-eldritch-word="3">Your key</span> is safe with me.”</span>
  <img class="journal-field-specimen journal-field-specimen--glimpse" src="/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/field-note-dark-ones.webp" width="400" height="267" alt="" loading="lazy" decoding="async">
</figcaption>
</figure>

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

What if Max finishes just as Eva clicks? The newly free worker tries to claim the quote (`QUEUED` to `RUNNING`) while Eva’s click tries to retire it (`QUEUED` to `FINISHING`). Both go through the same `AtomicReference`, so only one compare-and-set can win. If Eva wins, the wrapper may still get a turn on a caller-owned executor, only to find the quote has already been retired.

<aside class="journal-field-margin journal-field-margin--loose" aria-label="Field notebook">
  <span class="journal-field-ramble">The key <span data-eldritch-word="3">will turn,</span> even with the lock full of wax. “I heard <span data-eldritch-word="3">your left heel scuff</span> the boards,” my sister said. We were both in the kitchen.</span>
</aside>

While the message is on the wire, SJM can ask a supported transport to abort the I/O. If the worker is in an application callback, the send still has to wait for that callback to return.

The portal has a harder call to make if the relay’s final reply never comes back. It can’t tell Eva whether the relay accepted her quote, and sending it again could put two copies in the customer’s mailbox. [Reading the submission evidence](/analyzing-send-results.html#section-control-results)

<aside class="journal-field-margin journal-field-margin--loose" data-eldritch-phase="lucid" aria-label="Field notebook">
  <span class="journal-field-ramble">The stationer peeled two pages apart and showed me the carbon paper. We had a good laugh about my second signature. I walked the extra mile home to avoid the bridge.</span>
</aside>

In the one-worker run, Cancel gets there first. SJM frees Eva’s spot in the queue, and she can replace the PDF.

## Could Eva’s cancellation break Max’s confirmation?

Run it again with two workers and one SMTP connection. Let Eva borrow the connection first. This time Max is the one waiting.

<figure class="journal-field-note journal-field-note--lease">

<div class="journal-field-code">
<div class="journal-field-record">
  <span class="journal-field-stamp">One connection</span>
</div>

```java
mailerBuilder
    .withAsyncExecutionConfig(
        asyncExecutionConfigBuilder
            .withThreadPoolSize(2)
            .build())
    .withConnectionPoolConfig(
        connectionPoolConfigBuilder
            .withCoreSize(0)
            .withMaxSize(1)
            .build());
```

<p class="journal-field-observation">Eva’s cancellation stays with her lease. <em class="journal-field-whisper">So will I…</em></p>

</div>
<figcaption class="journal-field-margin" data-eldritch-phase="fracture">
  <span class="journal-field-ramble">With Eva’s shell to my ear I’m carrying her quote upstairs. <span data-eldritch-word="4">The third step</span> creaks under me. With Max’s, I hear it from the foot <span data-eldritch-word="4">of the stair.</span> <span data-eldritch-word="5">And</span> it’s my shoe making the noise both times.</span>
  <img class="journal-field-specimen" src="/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/field-note-shell-pair.webp" width="448" height="240" alt="" loading="lazy" decoding="async">
  <span class="journal-field-specimen-labels" aria-hidden="true"><span>Eva</span><span>Max</span></span>
</figcaption>
</figure>

The last thing I want is for Max to start writing his confirmation and have Eva’s Cancel click close the socket under him.

SJM registers an abort callback <span data-eldritch-word="5">when</span> Eva’s worker borrows a connection. If Eva clicks Cancel during that lease, the callback can close the socket.

- **Cancel starts the abort first.** Eva’s worker waits for it to finish. The pool discards that connection, and Max waits for a healthy one.
- **Eva’s worker disarms the callback first.** It calls `stopRegistration.close()` before returning a healthy connection to the pool, so Max can borrow it safely.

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

<aside class="journal-eldritch-whisper" aria-label="Whisper" data-pagefind-ignore>Did <span data-eldritch-word="5">you</span> hear that <span data-eldritch-word="5">cry</span>? Did you hear the ruins <span data-eldritch-word="5">beneath the floor</span>?</aside>

<span data-eldritch-word="6">And</span> if Max gets the only connection first? Cancel will <span data-eldritch-word="6">wake</span> Eva’s worker, which is still waiting for a connection. Max keeps sending.

## Who closes the Mailer?

Before Max goes home, he runs a job that emails the day’s dispatch report. The job opens its own Mailer and records the send result in the dispatch log, where the next shift can see whether the relay accepted the report.

<figure class="journal-field-note journal-field-note--dispatch">

<div class="journal-field-code">
<div class="journal-field-record">
  <span class="journal-field-stamp">250 queued</span>
</div>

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

<p class="journal-field-observation">Still waiting for the dispatch log. <em class="journal-field-whisper">Almost, now...</em></p>

</div>
<figcaption class="journal-field-margin" data-eldritch-phase="dispatch">
  <span class="journal-field-ramble">Two knocks, then five, then silence. I heard <span data-eldritch-word="6">them</span> at my desk and felt each knock in my knuckles on the far bank.</span>
  <img class="journal-field-specimen" src="/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/field-note-shell-cross-section.webp" width="400" height="366" alt="" loading="lazy" decoding="async">
</figcaption>
</figure>

The relay says `250 queued`, and SJM cleans up the connection. Without a separate executor for `withResultObserver(...)`, the send thread runs the observer inline. SJM counts the send as active until the observer returns. Sometimes the last bit of a send is writing a line in the dispatch log.

It’s tempting to put `mailer.close()` at the end of that callback. The relay has the report and the log entry is written. What could the Mailer possibly have left to wait for?

<p class="journal-eldritch-impact">The callback we’re still <span data-eldritch-word="6" data-eldritch-tone="red">in</span>, as it happens.</p>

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

The job waits for the send result inside <span data-eldritch-word="6">the</span> `try` block, so the inline observer has already returned by the time the job leaves and closes the Mailer.

SJM throws `IllegalStateException` if the observer calls `close()` itself. Call `closeAsync().get()` there and the observer ends up waiting for its own return.

<aside class="journal-field-margin journal-field-margin--loose" aria-label="Field notebook">
  <span class="journal-field-ramble">Late last <span data-eldritch-word="6">night,</span> someone in my room was practising my voice. “<span data-eldritch-word="7">They'll call your name,</span> darling.” A long pause <span data-eldritch-word="7">and</span> a creak from my chair. “<span data-eldritch-word="7">I shall come</span> straight up.”</span>
</aside>

With a separate executor, SJM waits for the handoff. The log write can finish later. [Mailer lifecycle](/sending-and-execution.html#section-mailer-lifecycle)

<span data-eldritch-word="8">To tell</span> whether the caller is already doing work for this Mailer, SJM tracks the send and its inline observer with a `ThreadLocal`, even on a thread your app owns.

<aside class="journal-eldritch-whisper" aria-label="Whisper" data-pagefind-ignore>Leave <span data-eldritch-word="8">them</span> the light. Let them think <span data-eldritch-word="8" data-eldritch-tone="red">it's all right.</span></aside>

<aside class="journal-field-margin journal-field-margin--loose" data-eldritch-phase="revelation" aria-label="Field notebook">
  <span class="journal-field-ramble">Of course the book wouldn’t shut. I was still standing in my own entry, trying to pull the cover down. Take the lamp when you cross. We can read your name on the water quite well from here.</span>
</aside>

<p class="journal-eldritch-chant">Ph’nglui mglw’nafh Cthulhu R’lyeh wgah’nagl fhtagn!</p>

<hr class="journal-eldritch-clear" data-eldritch-clear>

I started counting sends at the SOCKS bridge so I’d know when to turn off the lights. A decade later, there I was reviewing Codex patches for queues, cancellation, connection pooling and Mailer shutdown, still trying to work out when a send is really finished.

There's still the [deadline](/sending-and-execution.html#section-send-deadlines), a [retry waiting out its backoff](/mail-send-retries.html#section-configure), a [relay to fall back to](/smtp-connection-failover.html#section-policy) and a [sending limit](/sending-and-execution.html#section-sending-limits) to stay within. But that's a story for another time.

Or not. I thought I was writing a concurrency article with a theatre metaphor. A few shell sketches later, I was wondering how much eye contact a Java tutorial should make.

[![RelayDesk’s spiderbot squares off with Cthulhu. Read the RelayDesk case study.](/assets/journal/articles/set-phasers-to-synchronize-concurrency-lessons-from-simple-java-mail/relaydesk-spiderbot-vs-cthulhu.png)](/case-studies/relaydesk.html)

*Looking for another fun article?*
