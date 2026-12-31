# Email workload field-guide examples

These are the Java snippets from [When One Email Becomes a Million](https://www.simplejavamail.org/email-workload-field-guide.html).

The examples target the current development API. Use `org.simplejavamail:simple-java-mail`; connection pooling also requires the optional `org.simplejavamail:batch-module` with the matching version. The source can be compiled on Java 11 or newer with those dependencies. It has no `main` method and sends no mail unless you call its sending methods.

`smtpBuilder` parameters are `MailerRegularBuilder` instances obtained from a `SimpleJavaMail` factory and already configured for an authorized SMTP endpoint, credentials and transport strategy. Builder settings are applied before constructing a reusable Mailer. Customer cluster keys come from your application configuration; use distinct keys for unrelated customers and reuse a key only for approved, equivalent relays.

Start with `invoiceDispatcher`. Let `claimInvoice` return the invoice together with a fresh claim token. Both a listener and a scheduled runner can use the same dispatcher because a reservation also implements `AdmissionGrant`.

```java
var dispatch = FieldGuideExamples.invoiceDispatcher(
    outbox::claimInvoice, mail.integration().preparer(billing::sign),
    (job, send) -> pendingWrites.track(billing.track(job, send)),
    outbox::holdForReview);

var invoices = FieldGuideExamples.registerInvoicesPaused(mailer, dispatch);
final AutoCloseable arrivals;
try {
    arrivals = outbox.onInvoiceArrived(invoices::wakeUp);
} catch (RuntimeException setupFailure) {
    invoices.close();
    throw setupFailure;
}
invoices.resume();
```

Configure a finite queue on the built-in executor first. Register one callback for each workload. Calling `resume()` starts the first check, including any jobs saved during setup. The Mailer provides a place before the dispatcher claims and signs an invoice. When the dispatcher returns `CONTINUE`, the Mailer can offer the next free place. This works even with [one worker and zero waiting places](https://www.simplejavamail.org/sending-and-execution.html#section-inline-completion).

Here the outbox returns a subscription. Unsubscribe with `arrivals.close()` before calling `invoices.closeAsync()`. Once that future completes, the listener has returned all unused grants and its last handler has exited. Retire the other listeners before closing a shared Mailer, then finish the result writes before closing storage. See [listener shutdown](https://www.simplejavamail.org/sending-and-execution.html#section-retiring-a-listener).

If you prefer to wait for an SMTP pool to have room before signing, use [`onAdmissionGrantedWhenPoolHasRoom`](https://www.simplejavamail.org/sending-and-execution.html#section-pool-grant) with the same handler. [RelayDesk](https://www.simplejavamail.org/patterns/relaydesk.html#follow-one-job) uses this approach for support replies.

If a scheduler already tells you when to run, call `FieldGuideExamples.runScheduledTurn(mailer, dispatch)` on each turn instead of installing the listener. It checks the pool and reserves one place before calling `claimInvoice`.

Both entry points give `track` the original claim and a [`MailSubmission`](https://www.simplejavamail.org/analyzing-send-results.html#section-async-results). The [outcome recipe](https://www.simplejavamail.org/integration-toolbox.html#section-track-claim) records any failure and the available SMTP facts against that token. Your application’s `pendingWrites` keeps each write future until it finishes. Signing failures go to `holdForReview`. If a write fails, reconcile that claim before trying another send.

The application constructs each `Email` and supplies an `Iterable<Email>` for a batch. The iterable may load messages lazily. A batch stops at its first failure; a completion observer and your job store must preserve attempted-message results if you need restartable progress.

`failoverMailer` borrows an independently configured alternative. The application closes both Mailers after their work has drained. Failover handles eligible connection failures only; it does not spill saturated pools or replay a message after provider invocation. The selected Mailer owns ordinary templates and SMTP settings, while the initiating Mailer owns the operation and observer. Mandatory message locks accumulate along the route.

`recipientsSafeToRetry` selects candidates; it neither submits nor schedules retries. An empty list can mean accepted mail, permanent rejection or insufficient/ambiguous evidence. Persist and inspect the full receipt before deciding what to do. The application rebuilds any retry envelope without confirmed recipients and chooses timing and attempt limits.

`verifyReplacement` takes the replacement Mailer and an approved sample Email. Set the approved return address with `withBounceTo(...)` and list each approved mailbox in delivery order, including any required copies. The helper checks the delivery preview before login and the actual addresses after the relay replies. Keep the approved settings stable throughout. If either check fails, the helper throws and your application should keep the route paused. Follow a successful check with a controlled test message to exercise content policy and delivery.

`preparedBytes` prepares the complete encoded message offline. It throws `EmailTooBigException` if the message exceeds the Mailer's configured maximum. `advertisesSmtpUtf8` preserves the distinction between unknown capabilities and an inspected set without SMTPUTF8.

`allowPartialReply` copies a composed email and enables sending to accepted recipients for that workflow. A partial submission still reports a failed operation with recipient facts. Do not use copying to preserve an exact-EML submission; that has a separate byte-preserving path. `observedMailer` demonstrates a timing-only observer: combine it with existing result/archive handling rather than replacing that handling. The supplied `recordTimings` consumer should be lightweight, or use the observer's executor support for blocking storage.

`stopAndAwaitDispatch` is an application callback that stops new job handoffs and waits for existing handoffs to finish. Invoke `stopSending` from the shutdown coordinator, not from a send callback. The application owns `observationWorkers` and must account separately for any other executors or downstream acknowledgements. The callback timeout does not bound the preceding Mailer close.

The field guide's rates, deadlines and volumes are hypothetical design inputs, not performance measurements or provider defaults. These methods do not provide durable storage, tenant authorization, distributed quotas, priority scheduling or final-delivery guarantees. For assembled application examples, see the [case studies](https://www.simplejavamail.org/case-studies.html).

`retryingMailer` configures bounded temporary-refusal retries. The selected Mailer's policy owns attempt count and timing; the caller owns replay/waiting resource bounds. It keeps one logical result and unchanged content, does not replay partial/uncertain acceptance, and does not replace durable application jobs. Ordinary async waits release execution/connection resources; batches and callbacks retain their shared connection.

`processPartnerDocument` checks the exact received attachment occurrence before invoking the application's processing callback. Supply `ApprovedSigners` from explicitly approved partner signing certificates, or full fingerprints of actual OpenPGP signing keys. Receive keys enable processing; they do not establish approval. The method requires one verified full signature from an approved key and established decryption of that selected content. The application owns document selection, process/hold persistence and the security of retained plaintext/originals. A check neither reads input nor adds Email Problems; an unsuccessful decision leaves its payload unread by this method. The required protection is separate from SMTP submission or final delivery.

For later reuse, a child's retained original excludes its parent's encryption envelope. If parent encryption opened that original file, forwarding it still needs outgoing protection or explicit conversion permission. A child body can be encrypted while its headers remain clear; the original-forward carrier uses neutral metadata for known confidential input without altering the original getter's metadata or bytes.
