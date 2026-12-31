---
title: "Case study: Enterprise Email at Polar Meridian Systems"
description: "At fictional manufacturer Polar Meridian Systems, Ravi and Noor build an enterprise application-mail service around Simple Java Mail. They keep login codes ahead of newsletters, protect confidential partner messages, retain exact copies of important correspondence and monitor for trouble before customers notice."
date: "2026-09-10"
category: "System design"
caseStudy:
  company: "Polar Meridian Systems"
  logo: "/assets/journal/company-logos/polar-meridian-systems.png"
  label: "Enterprise integration"
  description: "A global manufacturer already has corporate mail infrastructure. Its application teams need a shared service that keeps login codes ahead of newsletters, protects confidential correspondence and spots trouble before customers notice."
  order: 2
series:
  title: "Case Studies"
  part: 2
  total: 3
mermaid: true
templateEngineOverride: hbs,md
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/polar-meridian
banner-type: note
banner-header: "Case Study"
banner-body: |-
  Welcome to the Case Study series!

  I've spent [years trying to make email easier to work with](/journal/the-simple-in-simple-java-mail.html). This time, I wanted to give Simple Java Mail a proper [enterprise](/journal/so-lets-discuss-simple-java-mail-10.html#from-convenience-library-to-application-mail-framework) workout: what would I build around it if every application team in the company depended on the result? Take what is useful for your own setup, and feel free to disagree with my choices. I had a lot of fun writing this article, which kept running away from me. I hope you have fun reading it, too.
---

<div class="journal-intro">

At Polar Meridian Systems, colleagues are emailing across continents, customers are asking about orders and suppliers are chasing payments. Meanwhile, its applications are sending order confirmations, confidential maintenance updates, login codes and a newsletter that Marketing would very much like to send today. Everyone involved thinks their email is as important as the next.

Well, with roughly **5.2 million email deliveries per working day**, they can't all go first. Leonie is about to log in, and her login code needs to get through without waiting for Marketing's newsletter.

</div>

## Meet the company

<img src="/assets/journal/company-logos/polar-meridian-systems.png" alt="Polar Meridian Systems" class="journal-paragraph-image image-align-left" style="width:200px;" />

Polar Meridian Systems sells and distributes industrial equipment and replacement parts around the world. It runs its own factories and regional distribution centres, with field-service teams that install the equipment and keep it running.

Let's give Polar Meridian 150,000 employees worldwide, with about 100,000 regular users of corporate email. That puts its workforce somewhere between ING's roughly 64,000 employees in 2025 and HCLTech's 223,000 in its 2024–25 annual report. The staff estimate allows roughly forty received emails a day per regular user on average, and much less for infrequent users. Some teams receive far more than others.

Unlike [Staple & Sons](/case-studies/staple-and-sons.html), this company has a messaging-platform team, SREs and security engineers. Email has enough volume and enough competing users to warrant proper orchestration. A mistake in one application should not make several continents wait for password resets.

<div class="journal-diagram-wide polar-meridian-estate-map">

```mermaid
%%{init: { "flowchart": { "padding": 8, "nodeSpacing": 24, "rankSpacing": 26 } } }%%
flowchart TB
    accTitle: Polar Meridian's company-wide mail estate
    accDescr: Polar Meridian has about 5.2 million recipient deliveries per working day. Existing corporate platforms carry around 4.5 million, including 600,000 from staff to external contacts. The regional application-mail service uses Simple Java Mail and corporate SMTP for 700,000, including 150,000 external application notifications and a working-day average of 100,000 campaign deliveries. The smaller figures are included in those two totals, not additional traffic. Across both mail streams, staff inboxes receive about 4.1 million deliveries and shared mailboxes and processing addresses receive 200,000. Both mail streams also reach customers and partners. These are rounded planning estimates, not exact reconciled counts.

    subgraph polar["Company-wide mail estate"]
        direction TB
        subgraph company["Polar Meridian Systems — global industrial manufacturer"]
            direction LR
            regions["Regional subsidiaries<br/>Americas · EMEA · APAC"]
            operations["Factories + service operations<br/>field engineering"]
            corporate["Corporate functions<br/>Finance + Product Marketing"]
        end

        activity["<span class='polar-activity-label'>Company activity<br/>people · processes · systems</span>"]

        everyday["<span class='polar-estate-label'>Everyday company communication<br/>staff correspondence · inbound mail<br/>hosted tools</span>"]
        existing["<span class='polar-estate-label'>Existing corporate mail platforms</span>"]

        apps["<span class='polar-estate-label'>Selected business applications<br/>orders · service<br/>finance · campaigns</span>"]
        integration["<span class='polar-estate-label'>Regional application-mail service<br/>Simple Java Mail via corporate SMTP</span>"]
    end

    mailboxes(("Mailbox ecosystem<br/><span class='mailbox-audience'><span class='mailbox-actor'>👥</span><span>Staff<br/>≈ 4.1m / day</span></span><br/><span class='mailbox-audience'><span class='mailbox-actor'>📥</span><span>Shared / processing<br/>200k / day</span></span><br/><span class='mailbox-audience'><span class='mailbox-actor'>👤</span><span>Customers</span></span><br/><span class='mailbox-audience'><span class='mailbox-actor'>👥</span><span>Partners</span></span>"))

    regions --> activity
    operations --> activity
    corporate --> activity
    activity --> everyday
    activity --> apps
    everyday --> existing
    apps --> integration
    existing -->|"≈ 4.5m total / day<br/>incl. 600k staff-to-external"| mailboxes
    integration -->|"700k total / day<br/>incl. 150k external notices<br/>+ 100k campaign deliveries"| mailboxes

    classDef organisational fill:#ECEFEF,stroke:#9AA3A8,color:#37474F
    classDef component fill:#DCECF6,stroke:#2F6F9F,color:#13212B
    classDef existing fill:#F6F7F3,stroke:#87929A,color:#37474F
    classDef person fill:#FFFFFF,stroke:#5B6872,color:#13212B
    class regions,operations,corporate,activity organisational
    class everyday,existing,apps existing
    class integration component
    class mailboxes person
    linkStyle 3,5,7 stroke:#87929A,stroke-width:1.5px
    linkStyle 4,6,8 stroke:#087E8B,stroke-width:1.75px
```

</div>

Our **Java service handles** 600,000 transactional and operational deliveries, plus the campaign averages: **700,000 per working day**, already included in the company total. Employee correspondence, incoming mail and notifications sent directly by hosted tools stay on their existing systems.

There are real examples of this kind of application-mail setup. Retarus describes [BSH bringing about a dozen cloud applications onto one mail platform](https://www.retarus.com/cases/customer-stories/bsh/) and [Solvay sending about 350,000 emails a month from SAP](https://www.retarus.com/cases/customer-stories/solvay/).

<figure class="journal-persona-block journal-persona-intro journal-persona-intro--corporate">
<figcaption class="journal-persona-header">

**Ravi** · Platform team

</figcaption>
<a class="journal-persona-portrait" href="/assets/journal/articles/polar-meridian/personas/polar-meridian-ravi.jpg"><img class="journal-persona-image" src="/assets/journal/articles/polar-meridian/personas/polar-meridian-ravi.jpg" alt="Ravi at his desk, with Java code and a mail-dispatch dashboard on his monitors." title="Ravi builds the mail service the application teams will share." width="878" height="878" loading="lazy" decoding="async"></a>

<div class="journal-persona-copy">

Ravi is the Java developer building this shared service with Simple Java Mail. He wants application teams to hand over notification requests without each team having to manage SMTP credentials, certificates and send tracking. His workers will construct and send the emails. Let's follow him through the integration, with an order confirmation, a maintenance update and Marketing's newsletter competing for attention.

</div>
</figure>

## The setup

Ravi's Java code runs in the regional dispatch workers, using Simple Java Mail to send through the corporate SMTP service. The messaging-platform team operates the relays:

```mermaid
%% journal: compact
%%{init: { "flowchart": { "padding": 8 } } }%%
flowchart TB
    accTitle: Polar Meridian enterprise mail topology
    accDescr: Business applications submit durable notification requests to a regional integration service. Its Java dispatch workers use Simple Java Mail to submit through the approved corporate SMTP service, operated by the messaging team. Protected storage holds pending requests and archived sends. The completion observer records outcomes and feeds SRE monitoring; monitoring also reads the backlog.

    apps["Business applications"]

    subgraph integration["Regional mail integration"]
        direction TB
        database[("Protected storage<br/>requests + send archive")]
        workers["Dispatch workers<br/>Simple Java Mail"]
        monitoring["SRE monitoring<br/>metrics + alerts"]

        database <-->|requests + records| workers
        workers -.->|observer| monitoring
        database -.->|backlog age| monitoring
    end

    subgraph messaging["Corporate messaging team"]
        smtp["Approved<br/>SMTP service"]
    end

    apps --->|durable requests| integration
    integration -->|SMTP + required TLS| messaging
    messaging -->|onward SMTP| recipients["Recipient mail servers"]
```

The SMTP service is deliberately one box. That might not look like a lot, but our 700,000 daily deliveries *average* only about eight per second. A newsletter queued for 300,000 people at once is another matter of course.

Ravi’s platform team relies on the corporate messaging team for relay redundancy, onward delivery and DKIM signing. Simple Java Mail belongs in the dispatch workers: composing messages, applying the selected protection, reusing connections and reporting what happened during submission.

The work we're designing sits before and around those SMTP connections. Which application gets the next worker? Who may read the maintenance update? How does the person on call find a delayed order confirmation after a worker restarts? **An existing mail server doesn't answer those application questions.**

## Everyone’s email is urgent, but Leonie just wants to log in

<figure class="journal-persona-block journal-persona-intro journal-persona-intro--corporate">
<figcaption class="journal-persona-header">

**Leonie** · Customer ordering parts for her company

</figcaption>
<a class="journal-persona-portrait" href="/assets/journal/articles/polar-meridian/personas/polar-meridian-leonie.jpg"><img class="journal-persona-image" src="/assets/journal/articles/polar-meridian/personas/polar-meridian-leonie.jpg" alt="Leonie at a distributor's desk, checking her inbox while Polar Meridian's ordering portal waits for a verification code." title="Leonie has an order ready. First, she needs that login code." width="949" height="811" loading="lazy" decoding="async"></a>

<div class="journal-persona-copy">

Leonie buys replacement parts for one of Polar Meridian's distributors. She's picked out what she needs, but before she can place the order the ordering portal asks for a code from an email. You know the routine: check the inbox, refresh, check the spam folder. Her order is ready; she's waiting on six digits.

</div>
</figure>

The login code may expire within minutes. Once her order is recorded, its confirmation has more time. Ravi uses that distinction when sorting workloads with the application teams: password resets need prompt attention too, Finance has a statement window, and Marketing can pause its newsletter under pressure. Equipment safety systems do not depend on email arriving before something dangerous happens.

Ravi and the application teams agree on a few traffic classes:

| Workload | What the application needs | What the platform reserves |
| --- | --- | --- |
| 2FA confirmation emails, password resets and time-sensitive service notices | Prompt submission and early warning when it slows | A dedicated Dispatcher poll and sending capacity protected from bulk traffic |
| Orders, invoices and statements | Durable work, traceable outcomes and a completion window | A steady allocation with paced catch-up |
| Product announcements and digests | Send to current subscribers within a flexible delivery window | A capped allocation that can pause |

For urgent mail, they set a service-level objective (SLO): **99.9% submitted within thirty seconds**, measured over a rolling thirty-day window.

- **Start the clock** when an authorized, immediately due request reaches durable storage.
- **Stop it** at confirmed SMTP acceptance, not delivery to a mailbox.
- **Count the misses**, including requests still waiting or without confirmed acceptance at the deadline.

The Dispatcher polls each class separately, and the bulk Mailer runs Marketing's jobs on its own workers. The platform assigns the class from application and template rules, so the newsletter stays in the bulk queue even if Marketing moves the release date.

## Leonie places her order and Ravi gets to work

Leonie gets her login code and places the order. The ordering portal's backend saves her order and adds a confirmation request to its outbox in the same transaction. Ravi's dispatcher service receives the business-event ID, template, permitted recipients and region, then chooses the approved sender address and SMTP server. SMTP credentials and signing keys stay with the platform.

The mail service's dispatcher polls for due email jobs:

```mermaid
%%{init: { "flowchart": { "padding": 8, "nodeSpacing": 28, "rankSpacing": 36 } } }%%
flowchart TB
    accTitle: The portal, Dispatcher and Simple Java Mail working together
    accDescr: The ordering portal queues a confirmation in protected storage. Ravi's Dispatcher polls for due jobs and saves the sending attempts and their results. Simple Java Mail runs inside the mail service: it prepares and submits the message through the corporate SMTP service and reports completion to the Dispatcher.

    portal["Ordering portal<br/>backend"]
    storage[("Protected storage<br/>email jobs + attempt records")]
    subgraph service["Ravi's mail service"]
        dispatcher["Dispatcher<br/>polls for due jobs"]
        sjm["Simple Java Mail<br/>Java library"]
        dispatcher -->|prepare + send| sjm
        sjm -.->|completion result| dispatcher
    end
    smtp["Corporate SMTP service"]

    portal -->|queue confirmation| storage
    dispatcher <-->|claim jobs / save records| storage
    sjm -->|SMTP + required TLS| smtp

    classDef application fill:#DCECF6,stroke:#2F6F9F,color:#13212B
    classDef database fill:#E6E8EA,stroke:#757D84,color:#37474F
    classDef library fill:#E2F2F2,stroke:#087E8B,color:#13212B
    classDef infrastructure fill:#F6F7F3,stroke:#87929A,color:#37474F
    class portal,dispatcher application
    class storage database
    class sjm library
    class smtp infrastructure
    style service fill:#F6F7F3,stroke:#9AA3A8,color:#37474F
```

*The Dispatcher manages the job and its records; Simple Java Mail handles message preparation and SMTP submission.*

And in more detail:

```mermaid
%%{init: { "sequence": { "mirrorActors": false, "actorMargin": 24, "width": 120, "height": 40, "messageMargin": 24, "diagramMarginX": 8, "diagramMarginY": 8 }, "themeCSS": "rect.actor[name=store] { fill: var(--strong-surface, #E6E8EA); stroke: var(--steel, #757D84); } .actor-line[name=store] { stroke: var(--steel, #757D84); }" } }%%
sequenceDiagram
    accTitle: An order confirmation and its attempt record
    accDescr: The ordering portal's backend queues an order-confirmation email job from its outbox. The dispatcher claims a due job, checks permissions and prepares its final message. It retains the exact EML and envelope with a new attempt Message-ID before submitting those bytes to SMTP, then records the result.
    participant app as Portal backend
    participant store as Protected storage ⛁
    participant worker as Dispatcher
    participant smtp as SMTP service

    app->>store: Queue confirmation<br/>email job
    worker->>worker: Wake for next job
    worker->>store: Claim next due email job
    store-->>worker: Job + business-event ID
    Note over worker: Check permissions<br/>prepare final message
    worker->>store: Attempt + EML + envelope
    worker->>smtp: Submit the retained EML
    smtp-->>worker: Submission result
    worker->>store: Attempt result
```

*Order-confirmation batch job: claim and send a mail job, and store the result of the attempt.*

The examples combine two kinds of configuration:

- **Ravi's Dispatcher** applies the application's sending permissions, traffic classes, shared sending limits and archive-retention rules.
- **Simple Java Mail** applies the message and Mailer settings supplied through its builders: sender and recipients, signing and encryption, SMTP credentials, TLS, connection pools and local send workers.

Ravi starts with `dispatchPending()`, polled independently for each traffic class. We'll fill in this outline as we go; the early excerpts aren't ready for deployment:

```java
Optional<Job> next = outbox.claimNextDue(workload, clock.instant());
if (next.isEmpty()) {
    return;
}
Job job = next.get();
preparation.checkPermissions(job);
ComposedMail composed = preparation.compose(job);
PreparedMail prepared = prepare(job, composed);
MailSubmission send = sendArchived(prepared, job.requestId, composed.mailer.async()::sendMail);
```

*Leonie's confirmation becomes one claimed job, then one sending attempt.*

The application's `outbox` claims a database row atomically, preventing two instances from taking the same job. `prepare()` and `sendArchived()` are Ravi's helpers. First, what is the portal's backend allowed to send, to whom, and with what protection?

## Onboarding starts with security

Before connecting the portal's backend to the shared mail service, its developers go through an onboarding process with Ravi's platform team. Together, they agree on an identity and a short list of sending permissions:

- Allowed sender addresses and domains, plus any recipient restrictions.
- Any required message signing and encryption, including the approved partner identities.
- Whether to retain the message content or only its attempt metadata.
- A traffic class, conservative sending limits and a support contact.

Ravi's application adapter, `MessagePreparation`, rechecks the portal's current sending permissions in `checkPermissions(job)`, before `compose(job)` builds its Email. For Leonie's confirmation, it loads an `OrderConfirmation` from the stored request. `mail` is the configured SJM `SimpleJavaMail` factory, and `mailer` is the SJM Mailer selected for this request.

`sendingQuotaGroup` belongs to the Dispatcher: a name such as `"eu-application-mail"` identifies its [shared database sending limits](#getting-mail-jobs-to-share-not-compete). All Dispatcher instances using that group consult the same counters for each traffic class; the value is never passed to SJM. `Retention.EXACT_EML` is an application setting too, telling Ravi's archive to retain the message content:

```java
// SimpleJavaMail mail = ...

ComposedMail composeOrderConfirmation(
        OrderConfirmation confirmation, Mailer mailer, String sendingQuotaGroup) {

    Email email = mail.emailBuilder().startingBlank()
        .from("Polar Meridian Orders", "orders@polarmeridian.com")
        .withBounceTo("bounces@polarmeridian.com")
        .withRecipients(mail.recipientBuilder().to(
            confirmation.getCustomerName(), confirmation.getCustomerEmail()))
        .withSubject("Confirmation for order " + confirmation.getOrderNumber())
        .withPlainText(
            "We've received your replacement-parts order "
            + confirmation.getOrderNumber()
            + ". You can view its details in the ordering portal.")
        .buildEmail();

    return new ComposedMail(mailer, sendingQuotaGroup, email, Retention.EXACT_EML);
}
```

*Turn Leonie's stored order request into a confirmation, with its Mailer and content-retention choice.*

`MessagePreparation.compose(job)` loads Leonie's saved order and passes it to the composer. In Europe, `orderConfirmationMailer` is the urgent Mailer, so her confirmation uses the same workers and relays as her login code. The Dispatcher charges the confirmation to `ROUTINE` and the login code to `URGENT` within the `"eu-application-mail"` quota group.

```java
@Override
public ComposedMail compose(Job job) {
    OrderConfirmation confirmation = orderConfirmations.loadByRequestId(job.requestId);
    return orderConfirmationComposer.composeOrderConfirmation(
        confirmation, orderConfirmationMailer, "eu-application-mail");
}
```

*Look up the claimed confirmation request and pass its data to the composer.*

The application selects a composer for each kind of notification. Once the draft [fits the shared sending allowance](#getting-mail-jobs-to-share-not-compete), Ravi gives it a fresh attempt Message-ID in `prepare(job, composed)` and rehearses the send without contacting SMTP.

```java
Mailer mailer = composed.mailer;

EmailPopulatingBuilder attempt = mail.emailBuilder()
    .copying(composed.email)
    .fixingMessageId("<" + randomUUID() + "@mail.polarmeridian.com>");
Email email = attempt.buildEmail();

MailRehearsal rehearsal = mailer.rehearse(email);
preparation.checkFinalMessage(job, mailer, rehearsal);
List<Recipient> recipients = rehearsal.getDeliveryEnvelope().getRecipients();
long encodedBytes = rehearsal.getEncodedSize();
```

*Check the prepared message, including configured recipients and protection, before it can leave.*

The [rehearsal](/debugging.html#section-email-validation) applies the Mailer's defaults, overrides and any configured signing or encryption. Ravi checks who would receive the finished message and how large it is after encoding. If it fails the checks, the Dispatcher holds the job.

Here’s how Ravi’s application might summarize Leonie’s confirmation for the operator. The size is illustrative.

```text code-small code-compact
Order confirmation PM-1041
  Envelope recipients   1
  Encoded size          48,216 bytes
  Return address        Configured
  Preparation           Passed
  Next step             Archive and submit
```

*The confirmation is ready to archive. The Dispatcher hasn’t contacted a relay yet.*

### The connection and the sending identity

The platform and messaging teams agree on three things before connecting the mail service to an SMTP server:

- **TLS:** require encryption, validate the certificate chain and server name, and install private issuing authorities in the worker's trust store. Test [certificate validation](https://www.rfc-editor.org/rfc/rfc8314.html#section-5.3) when adding a server or changing its connection settings.
- **Credentials:** keep them in deployment secrets and rehearse rotation. These servers use STARTTLS/password; OAuth2 authentication would use `SMTP_OAUTH2` and a thread-safe token provider via `withOAuth2AccessTokenProvider(...)`.
- **Sending domains:** the domain team manages SPF and DMARC; corporate relays add DKIM after their final message changes. Check the resulting signatures and alignment.

[Staple & Sons](/case-studies/staple-and-sons.html#spf-dkim-and-dmarc) had to learn those lessons during an incident, but Polar Meridian gets to make them onboarding requirements.

### One protected message, several partners

The maintenance update goes to Leonie's employer and an approved service partner, with revised servicing instructions for the equipment they sell or maintain. Both need the whole message, but their mail providers should not be able to read its body. Ravi uses [S/MIME](/security.html#section-sending-smime) to let each partner decrypt it and verify Polar Meridian's signature, while TLS still protects the connection to the relay.

The application's `partnerDirectory` verifies each partner's address and uses the company's PKI service to check [certificate trust, permitted key use and revocation](https://www.rfc-editor.org/rfc/rfc8550.html#section-4). The helper below then takes the certificate from the returned `PartnerIdentity`, rejects it if missing and checks its validity dates:

```java
Recipient protectedRecipient(String partnerId) throws CertificateException {
    PartnerIdentity partner = partnerDirectory.requireApprovedIdentity(partnerId);
    X509Certificate certificate = partner.getEncryptionCertificate();
    if (certificate == null) {
        throw new IllegalStateException("No encryption certificate for " + partnerId);
    }
    certificate.checkValidity();

    return mail.recipientBuilder()
        .withAddress(partner.getEmailAddress())
        .withType(Message.RecipientType.TO)
        .withSmimeCertificate(certificate)
        .build();
}
```

*Before the maintenance update can leave, resolve each approved partner and their encryption certificate.*

For maintenance updates, `preparation.compose(job)` uses the same `mail` factory with `smime-module` installed. `partnerSigningConfig` supplies its signing credentials; `partnerEncryptionConfig` selects the algorithms agreed and tested with the partners:

```java
Email maintenanceUpdate(SmimeSigningConfig partnerSigningConfig,
        SmimeEncryptionConfig partnerEncryptionConfig,
        String approvedMaintenanceUpdateText) throws CertificateException {
    return mail.emailBuilder().startingBlank()
        .from("Polar Meridian Service", "service@polarmeridian.com")
        .withBounceTo("bounces@polarmeridian.com")
        .withRecipients(
            protectedRecipient("distributor"),
            protectedRecipient("service-partner"))
        .withSubject("Confidential maintenance update")
        .withPlainText(approvedMaintenanceUpdateText)
        .signWithSmime(partnerSigningConfig)
        .encryptWithSmime(partnerEncryptionConfig)
        .withSmtpDeliveryOptions(SmtpDeliveryOptions.builder()
            .withTlsRequiredForOnwardDelivery() // reject relays that cannot honor onward TLS
            .build())
        .buildEmail();
}
```

*Sign once, then let each approved partner decrypt the maintenance update with their own private key.*

Ravi also requires [onward TLS](/security.html#section-requiretls): S/MIME protects the content, while REQUIRETLS tells cooperating relays not to continue over an unencrypted connection. SJM rejects submission if its server cannot support that requirement; it cannot prove every later server complied.

At the receiving application, a readable document still needs its own acceptance decision. The [partner-document recipe](/email-workload-field-guide.html#check-a-partner-document-before-processing-it) checks the exact attachment's full signature coverage, explicitly approved signing key and decryption evidence before processing it. A protected body or independent attached message cannot approve another document by implication. The [runnable partner example](/patterns/protected-partners.html) keeps that decision separate from SMTP submission and retains the actual original input.

### Keeping the certificates up to date

The partners' encryption certificates and Polar Meridian's signing certificate will need replacing while the service is running:

- **At onboarding**, send a test maintenance update using the service's SMTP configuration and verify decryption and signature checking in each partner's receiving software.
- **Before expiry**, alert the partner integration team and test the newly approved certificates. Include the platform's signing certificate in this process.
- **At each attempt**, resolve current approved certificates for every recipient, including any added by templates or Mailer configuration, since a waiting request may outlive a certificate's approval.

If a check fails, the application holds the maintenance update and records why; encryption stays required. Its retained copy is encrypted separately in the archive. We'll [test that hold with an expired certificate](#a-certificate-expires-instead).

## Getting mail jobs to share, not compete

Ravi has the sending permissions and security requirements sorted out for the order confirmation and maintenance update. But Marketing also has a newsletter for 300,000 people in Europe. For this exercise, the messaging team caps bulk mail at eighty recipient submissions per second. Even at that rate, it takes just over an hour to submit the newsletter. Login codes need to get through while that batch is still running, so Ravi's Dispatcher enforces a separate allocation for each traffic class, agreed with the messaging team.

Some providers also impose a daily ceiling, such as [Amazon SES's rolling twenty-four-hour limit](https://docs.aws.amazon.com/ses/latest/dg/manage-sending-quotas.html). A statement addressed to one customer can cost two places if Finance gets a copy. Suppose only one place remains. Why sign and encrypt a statement that has to go back in the queue?

Ravi [previews the delivery addresses](/debugging.html#section-preview-envelope) first. He expects the routes for this job to agree, including any archive copies. If one adds a recipient, he wants to investigate that difference before spending any allowance.

```java
var routes = composed.mailer.previewDeliveryRoutes(composed.email);
var envelope = routes.getCommonDeliveryEnvelope().orElseThrow(() ->
    new IllegalStateException("Check the delivery settings of every route before dispatching this job."));
if (limits.deferIfInsufficient(job, composed.sendingQuotaGroup, envelope.getRecipients().size())) {
    return;
}
```

*With only one place left, the statement waits without reading the attachment or using the signing key.*

When `deferIfInsufficient` returns `true`, the Dispatcher stops here. When it returns `false`, Ravi can prepare the message. He hasn't reserved any of the shared allowance, so the other dispatcher might use the remaining places in the meantime. Ravi checks again and charges the allowance in one transaction, using the envelope from the full rehearsal.

```java
PreparedMail prepared = prepare(job, composed);
int recipients = prepared.evidence.envelope.getRecipients().size();
if (!limits.tryAcquireOrDefer(prepared.email.getId(), job, prepared.sendingQuotaGroup, recipients)) {
    return;
}
```

*Only a successful second check lets the Dispatcher archive and submit the statement.*

Here’s how Ravi’s application could summarize two turns for the same statement. The first leaves a record in the outbox. Only the second adds a charge to the ledger.

```text code-small code-compact
Statement PM-1042 · first turn
  Envelope preview    2 recipients (customer and Finance)
  Places available    1
  Full rehearsal      skipped
  Outbox              deferred, waiting_recipients=2
  Places charged      0

Statement PM-1042 · later turn
  Envelope preview    2 recipients
  Places available    2
  Full rehearsal      passed, 2 recipients
  Places charged      2
  Next step           archive and submit
```

Both dispatchers use the same [application-side limiter](/assets/journal/articles/polar-meridian/examples/JdbcDispatchLimits.java). At each check it locks the row for the quota group and traffic class with [`SELECT ... FOR UPDATE`](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS) and verifies that the dispatcher still owns the job. The locks are released before Ravi starts preparing the message or contacting a relay.

### How long can a statement wait?

Noor tries a deliberately small limit of two recipients per second. An invoice has just used one place. The statement needs both, so Ravi puts it back for a second. When he picks it up again, the other dispatcher has already sent another invoice. Keep the invoices coming and that statement could sit there all morning.

Ravi gives the older statement first turn as soon as it fits the remaining daily allowance. That can mean leaving one place unused until the statement can take both. Both dispatchers can see the statement’s turn while it waits and for up to thirty seconds while a worker prepares it again. If that worker disappears, other invoices can then pass. The statement stays claimed until the team can establish what happened.

Waiting for a place to come back in the rolling 24-hour window could take hours. If only one place remains in the rolling day, Ravi lets an invoice use it. If two places never become available together, the statement can still expire. That’s a reason for Noor to look at the allocation Finance agreed with the messaging team.

[Run the two dispatchers together](/patterns/polar-meridian.html#shared-sending-limits) and look for `"routineRecipientCharges": [1, 1, 2, 1]`. The first email left one place for the invoice. When two places came back, the statement went ahead of the next invoice.

The shares must fit the service's agreed allocation, accounting for other senders too. Async queues can still bunch up SMTP attempts, so relays enforce their own limits. The [accounting notes](/assets/journal/articles/polar-meridian/examples/README.md) cover unfinished attempts, rolling windows and database costs.

### Size workers for the busy periods

<figure class="journal-persona-block journal-persona-intro journal-persona-intro--corporate">
<figcaption class="journal-persona-header">

**Noor** · Site reliability engineer

</figcaption>
<a class="journal-persona-portrait" href="/assets/journal/articles/polar-meridian/personas/polar-meridian-noor.jpg"><img class="journal-persona-image" src="/assets/journal/articles/polar-meridian/personas/polar-meridian-noor.jpg" alt="Noor discussing relay capacity and connection counts with a colleague." title="Noor checks whether the relays can handle another replica." width="878" height="878" loading="lazy" decoding="async"></a>

<div class="journal-persona-copy">

Noor, one of the regional Site Reliability Engineers, reviews the worker and pool limits with Ravi: how many more SMTP connections could another instance of the dispatcher service open, and can the relays handle them? Connection-pool limits apply per instance, so Noor needs to add them up and check whether the existing relays can handle that many connections.

</div>
</figure>

Their load tests include the small order confirmation and the larger, signed and encrypted maintenance update. For an urgent peak in this region, suppose they need 100 submissions per second and a connection is occupied for an average of 0.2 seconds per message:

```text
100 submissions/second × 0.2 seconds = 20 busy connections on average

4 replicas × 10 connections per relay = a ceiling of 40 per relay
8 replicas × 10 connections per relay = a ceiling of 80 per relay
```

*Another replica multiplies the connection allowance, even when its configuration stays the same.*

Twenty busy connections is their estimate of demand. Forty and eighty are ceilings for one relay, including any connections sitting idle. Noor checks with the messaging team that either European relay could carry the urgent peak on its own. Ravi budgets the region's shared allowance in the [Dispatcher's database](#getting-mail-jobs-to-share-not-compete) and can [pace an individual Mailer](/sending-and-execution.html#section-sending-limits) if it also needs a local limit.

### Leave most of the queue in the database

Noor counts the sending workers once per European replica. The urgent Mailer's workers normally connect to the primary relay, EU-A, and can use the backup, EU-B, during an outage. Marketing has its own bulk Mailer.

```text
Per European replica:
  urgent Mailer:  10 workers + 20 waiting slots
  EU-B backup:    supplies connections to those workers
  bulk Mailer:     2 workers + 20 waiting slots

Four replicas:
  urgent:   40 workers + 80 waiting slots in total
  bulk:      8 workers + 80 waiting slots in total
```

*Even a full newsletter queue leaves the portal's waiting slots available for its own jobs.*

The worker and queue limits need load testing. A [bounded async queue](/sending-and-execution.html#section-async-queue) counts waiting tasks, so the platform also limits request size and concurrent preparation to control memory use.

[Staple & Sons](/case-studies/staple-and-sons.html#leave-the-23rd-job-in-the-database) can reserve a place before preparing the next invoice. [Sam at RelayDesk](/case-studies/relaydesk.html#when-a-customer-s-pool-has-room) can even wait for a particular customer’s pool to have room. Both know which Mailer they'll use before they claim a job.

Ravi learns which Mailer to use during composition. By then he’s claimed the job, but he hasn’t given it a Message-ID, signed it, charged the shared quota or written an archive entry. That makes this a good moment to [reserve a place](/sending-and-execution.html#section-capacity) for a bulk email.

```java
var available = composed.mailer.async().sendReservation().reserveIfAvailable();
if (available.isEmpty()) {
    outbox.defer(job, clock.instant().plusSeconds(1));
    return;
}
try (var place = available.get()) {
    prepareAndSend(job, composed, place::sendMail);
}
```

*When the bulk Mailer is full, Marketing can try again without having spent time signing the message.*

The reservation occupies one local sending place during rehearsal and storage. SMTP connections stay available. If the shared quota check fails, leaving the block returns the place. Urgent and routine jobs use the ordinary `composed.mailer.async()::sendMail` path. That leaves every place available during preparation, with a chance of rejection afterward. We'll [see how Ravi handles a full queue](#noor-takes-a-relay-offline-does-urgent-mail-keep-moving).

An application that already schedules and claims order jobs can give its [Integration Toolbox worker](/integration-toolbox.html#section-send-claimed-job) an order number and revision and have its own composer build the confirmation at send time. Ravi's dispatcher also decides which traffic can use each regional Mailer and how much work to admit.

## Ravi puts the onboarding agreements into code

The portal can ask Ravi to send an order confirmation without ever seeing the password for EU-A. His regional workers supply each Mailer with the host and credentials approved for its sending identity. Ravi keeps those values out of the shared defaults because the default [connection conflict policy](/understanding-configuration.html#connection-conflicts) rejects a Mailer if its builder and the loaded configuration explicitly disagree about a connection setting.

Ravi gives the European Mailers the same [locked TLS settings](/configuration.html#section-locked-configuration).

```properties
simplejavamail.locked.transportstrategy=SMTP_TLS
simplejavamail.locked.defaults.trustallhosts=false
simplejavamail.locked.defaults.verifyserveridentity=true
```

*Both the EU-A and EU-B Mailers must use STARTTLS.*

Ravi's [configuration helper](/assets/journal/articles/polar-meridian/examples/PolarMeridianMailers.java) adds those three properties to `deploymentSources`, the application's `ConfigLoader` for shared defaults, regional settings and secrets. They show up as `platform policy` in the startup log.

```java code-compact
SimpleJavaMail mail = PolarMeridianMailers.productionFactory(deploymentSources);
```

Every Mailer Ravi builds from this factory has to verify the relay's certificate and hostname. The Dispatcher still decides who may send the message.

Ravi gives each send fifteen seconds, including up to two seconds to claim a connection. By the time the Dispatcher calls the urgent Mailer, the wait in the application queue has already used up part of the thirty-second target for Leonie's login code.

```java
MailerRegularBuilder<?> configuredMailerBuilder(String host, String username, String password) {
    return mail.mailerBuilder()
        .withSMTPServer(host, 587, username, password)
        .withTransportStrategy(TransportStrategy.SMTP_TLS)
        .withTlsConfig(TlsConfig.builder()
            .trustingAllHosts(false)
            .trustingSSLHosts()
            .verifyingServerIdentity(true)
            .build())
        // keep protocol transcripts and log-only message dumps out of production
        .withDebugConfig(SessionDebugConfig.builder().withEnabled(false).build())
        .withTransportModeLoggingOnly(false)
        // reject messages above ten MiB after MIME encoding
        .withValidationConfig(ValidationConfig.builder()
            .withMaximumEmailSize(10 * 1024 * 1024)
            .build())
        // don't occupy a worker indefinitely while waiting for a connection
        .withConnectionPoolConfig(ConnectionPoolConfig.builder()
            .withClaimTimeout(Duration.ofSeconds(2))
            .build())
        // includes preparation and the local queue, not the application's queue
        .withMailSendTimeout(Duration.ofSeconds(15));
}
```

*Every Mailer starts with the same transport checks and finite send budget.*

Ravi installs the issuing CA in the worker's trust store and removes obsolete trust exceptions from the deployment settings. Managed Angus aborts stuck socket I/O when the [send budget expires](/sending-and-execution.html#section-send-deadlines). A timeout during submission can still leave acceptance uncertain.

At startup, Ravi logs [which settings the factory loaded and where they came from](/configuration.html#section-config-snapshot). SJM redacts the secrets.

```java code-compact
log.info("Mail configuration: {}", mail.getConfig().getDiagnostics());
```

The European worker's log shows settings from all four sources.

```text code-small code-compact
09:41:06.218 INFO  Mail configuration: SMTP connection:
	  simplejavamail.locked.transportstrategy = SMTP_TLS (source: platform policy)
	  simplejavamail.smtp.password = <redacted> (source: secret store)
	  simplejavamail.smtp.port = 587 (source: platform defaults)
	  simplejavamail.smtp.username = mail-service-eu (source: regional deployment)
	Transport security:
	  simplejavamail.locked.defaults.trustallhosts = false (source: platform policy)
	  simplejavamail.locked.defaults.verifyserveridentity = true (source: platform policy)
	Execution and pooling:
	  simplejavamail.defaults.connectionpool.claimtimeout.millis = 2000 (source: platform defaults)
	  simplejavamail.defaults.mailsend.timeout = PT15S (source: regional deployment)
```

*Check which configuration reached the deployment without printing its passwords.*

That log shows Ravi what the factory started with. He checks the built Mailers for later builder choices and the Dispatcher for quota and retention rules. If the deployment settings change, he builds replacement Mailers and drains the old ones.

Before using these Mailers with real messages, Ravi also checks the logging configuration. Leonie's login code and the contents of a maintenance update don't belong in a general log search. He adds these entries inside the service's existing `logback.xml` configuration:

```xml
<logger name="org.simplejavamail" level="INFO" />
<logger name="org.simplejavamail.javamail.debug" level="OFF" />
```

*Leonie's login code belongs in her email, not in Noor's log search.*

The Logback settings suppress SJM's TRACE-level message dumps, while the builder keeps [Jakarta Mail debugging](/debugging.html#section-debug-logging) and log-only transport off. Angus's separate JUL protocol tracing stays disabled too. These aren't redaction rules: Ravi's application logs selected IDs, timings and results rather than whole `Email` or `MimeMessage` objects.

Before Ravi builds the Mailers, he sets [the European worker and pool limits](#two-european-relays-one-urgent-queue) and gives the [completion observer its own workers](#when-the-archive-is-slower-than-smtp).

<span id="pools-that-are-allowed-to-share-work" aria-hidden="true"></span>

## Two European relays, one urgent queue

In Europe, Leonie's login code normally goes through EU-A. The messaging team has approved EU-B to carry the same mail, so if EU-A is offline, Ravi's urgent Mailer can try the backup. Marketing's newsletter goes through a separate bulk Mailer and relay.

```mermaid
%%{init: { "flowchart": { "padding": 8 } } }%%
flowchart TB
    accTitle: Two European relays, one urgent queue
    accDescr: In each European replica the urgent Mailer has ten workers and twenty waiting slots. It normally connects through EU-A's pool. During a connection failure the same worker can use EU-B's pool. The bulk Mailer has two workers, twenty waiting slots and its own relay pool.
    urgent["European urgent Mailer<br/>10 workers · 20 waiting"] --> primary["EU-A<br/>Primary pool"]
    urgent -.->|connection failover| backup["EU-B<br/>Backup pool"]
    bulk["European bulk Mailer<br/>2 workers · 20 waiting"] --> bulkPool["Bulk relay pool"]
```

*An urgent job keeps its worker when EU-B supplies the connection.*

Ravi checks that EU-B can carry the saved confirmation with the same envelope sender, recipients and message protection as EU-A. He gives the two pools distinct [cluster keys](/sending-and-execution.html#section-clustering). If they shared a key, the load balancer could choose EU-B while EU-A was healthy. Ravi wants EU-B on standby.

With `batch-module` installed, Ravi sets the pool and worker sizes on the three builders he got from `configuredMailerBuilder()`.

```java
for (MailerRegularBuilder<?> builder : List.of(urgentABuilder, urgentBBuilder)) {
    builder
        .withConnectionPoolConfig(builder.getConnectionPoolConfig().toBuilder()
            .resetClusterKey() // give this European relay a cluster of its own
            .withCoreSize(1) // keep one connection ready per relay pool
            .withMaxSize(10) // per relay pool, in this process
            .build());
}

urgentABuilder
    .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
        .withThreadPoolSize(10)
        .withQueueCapacity(20)
        .rejectWhenFull()
        .build());

// EU-B's own worker is for direct async calls. Failover uses the urgent Mailer's worker.
urgentBBuilder
    .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
        .withThreadPoolSize(1)
        .withQueueCapacity(0)
        .rejectWhenFull()
        .build());

bulkBuilder
    .withConnectionPoolConfig(bulkBuilder.getConnectionPoolConfig().toBuilder()
        .resetClusterKey()
        .withCoreSize(0) // no connection needs to remain open between bulk runs
        .withMaxSize(2)
        .build())
    .withAsyncExecutionConfig(AsyncExecutionConfig.builder()
        .withThreadPoolSize(2)
        .withQueueCapacity(20)
        .rejectWhenFull()
        .build());
```

*Each European replica can open up to ten pooled connections to each urgent relay and two to the bulk relay.*

Before Ravi builds the Mailers, he needs a way for Support to look up the send that belongs to Leonie's order.

## What happened to Leonie’s confirmation? Tracing the evidence.

Leonie has an order number; Support should be able to use it to find her confirmation. Six months later, a distributor might also ask which maintenance instructions it was sent. Regenerating an email with today's template won't answer that question.

Ravi retains finalized EML for order confirmations and maintenance updates, with the envelope and business-event ID. Login codes, newsletters and other streams get attempt metadata only. The approved message rules select retention, independently of urgency.

Ravi has already checked the full rehearsal. Rebuilding the confirmation later could give him a different signature or Message-ID. He asks the [Integration Toolbox](/integration-toolbox.html#section-finalize-for-queue) to keep that version together with its delivery instructions. Polar Meridian also insists on a fixed bounce address for retained mail, whichever relay accepts it.

```java
boolean retainContent = composed.retention == Retention.EXACT_EML;
if (retainContent && rehearsal.getDeliveryEnvelope().getSender() == null) {
    throw new IllegalArgumentException("Retained mail needs an explicit envelope sender (withBounceTo)");
}
Email submission = retainContent ? mail.integration().finalizeForQueue(rehearsal) : email;
byte[] archiveCopy = retainContent ? mail.converter().fromEmail(submission).toEmlBytes() : null;
AttemptEvidence evidence = new AttemptEvidence(rehearsal, archiveCopy);
return new PreparedMail(composed.sendingQuotaGroup, submission, evidence);
```

*Keep Leonie's confirmation for later reference. Retain only attempt metadata for her login code.*

Ravi takes the archive copy from the finished Email because SMTP can require one last line break. The [exact Email](/email-conversion.html#section-exact-eml) keeps the signature. Alongside the bytes he saves `rehearsal.getDeliveryEnvelope()`. This one object keeps the sender, every recipient in order, even a repeated mailbox with different notification preferences, and the decision about continuing after a rejection. It also tells him whether the relay must support delivery notifications.

If Support needs to inspect a retained confirmation later, Ravi can put the two pieces back together without signing it again or sending it.

```java
Email restored = mail.emailBuilder().startingFromExactEml(archivedBytes)
    .withDeliveryEnvelope(savedEnvelope)
    .buildEmail();
```

Ravi passes the chosen send method to `sendArchived` as `submit`. The archive encrypts and commits the attempt before the Dispatcher hands the prepared email to SJM. Both approved relays can submit these bytes without applying another template or signing them again.

```java
MailSubmission sendArchived(PreparedMail prepared, String requestId, Function<Email, MailSubmission> submit) {
    archive.insertAttempt(prepared.email.getId(), requestId, prepared.evidence);
    return submit.apply(prepared.email);
}
```

*Retain Leonie's confirmation before submitting those same bytes.*

A failed insert stops the send. These records complement corporate journaling: they preserve what the application submitted, not proof of receipt or legal compliance. Support gets scoped content access; Noor works with timings. Retention, auditing and continued access to decryption keys matter if the protected update must remain readable years later.

### Record the send result

Ravi attaches a [completion observer](/sending-and-execution.html#section-mail-send-observer) to record how each attempt ended, including failures. He keeps the calls to the application's `stageLog` and `monitoring` adapters separate, so an archive failure still allows telemetry:

```java
MailSendResultObserver observationSink = outcome -> {
    String attemptMessageId = outcome.getInitialMessageId();

    try {
        archive.recordOutcome(attemptMessageId, outcome);
    } catch (RuntimeException failure) {
        archiveWriteFailures.incrementAndGet();
        log.error("Could not archive outcome for {}", attemptMessageId, failure);
    }

    try {
        stageLog.record(attemptMessageId, "REQUESTED", outcome.getRequestedAt());
        if (outcome.getReadyAt() != null) {
            stageLog.record(attemptMessageId, "READY", outcome.getReadyAt());
        }
        if (outcome.getStartedAt() != null) {
            stageLog.record(attemptMessageId, "STARTED", outcome.getStartedAt());
        }
        stageLog.record(attemptMessageId, "COMPLETED", outcome.getCompletedAt());
        monitoring.recordAttempt(outcome);
    } catch (RuntimeException failure) {
        telemetryWriteFailures.incrementAndGet();
        log.error("Could not record timeline for {}", attemptMessageId, failure);
    }
};
```

*Record how the attempt ended, even when it never reached an SMTP server.*

The failure counters are application `AtomicLong`s exported to monitoring. Callbacks can run concurrently, so the adapters are thread-safe and archive writes are idempotent by Message-ID.

Ravi writes the stage labels at completion and leaves out any stage the send never reached. If the Mailer turned the job away because its queue was full, there’s no `STARTED` time. If the worker started and the selected Mailer’s validation failed, there is.

Support can now find the attempts for Leonie's order and check what happened at the relay. The archive keeps `isSuccessful()`, `isLoggingOnly()` and the optional [submission receipt](/analyzing-send-results.html#section-observer-results) separately. The receipt distinguishes accepted, partially accepted, rejected and unknown submissions; an early failure may have none. It still doesn't prove that the email reached Leonie's inbox.

## When the archive is slower than SMTP

Noor wants to know whether a slow archive write could hold up a login code. With an inline completion observer, it could. Ravi gives observations two workers and a bounded queue, with an application `AtomicLong` counting rejected handoffs:

```java
ThreadPoolExecutor observationWorkers = new ThreadPoolExecutor(
    2, 2, 0L, TimeUnit.MILLISECONDS,
    new ArrayBlockingQueue<>(1000),
    Executors.defaultThreadFactory(),
    (task, executor) -> {
        rejectedObservations.incrementAndGet();
        throw new RejectedExecutionException("Mail observation queue is full or stopped");
    });
```

*Archive updates and job results share these workers and their bounded queue.*

Ravi passes the same executor to the dispatcher as `completionWorkers`. A send can now need two places in the queue, one for its archive update and timings, another to settle the job. A burst of slow archive updates can delay a job result or fill the last waiting place. Ravi counts rejected tasks and watches for outstanding claims. If the two workloads need independent capacity, he can give job results their own bounded workers, as [RelayDesk does](/case-studies/relaydesk.html#tie-every-result-to-its-sending-attempt).

Ravi already has the `MailSubmission` returned by `sendArchived`. He uses its `getOutcome()` to update the original job on those workers. That gives him the receipt and any failure together, even if the archive observer couldn’t run.

```java
var recorded = send.getOutcome().<Void>handleAsync((outcome, startFailure) -> {
    if (startFailure != null) {
        holdUnresolvedClaim(job, attemptId, null, startFailure);
    } else {
        recordResult(job, attemptId, outcome);
    }
    return null;
}, completionWorkers);
recorded.exceptionally(failure -> {
    // The executor can reject this task on a sending thread. Even reportFailure can write to SQL.
    System.getLogger(PolarMeridianDispatcher.class.getName()).log(System.Logger.Level.ERROR,
            "Could not store the result for attempt " + attemptId + ". Reconcile the claim before sending again.");
    return null;
});
```

*Sending can finish while its archive and request-result writes wait for a worker.*

Ravi can record a rejection or an acceptance followed by a cleanup failure from the same outcome. Even if SJM couldn’t collect the timings, the receipt still tells him what the relay accepted. If the ID generator fails before an attempt starts, he holds the claim without a receipt. He keeps the future for the write in `recorded` before attaching the warning.

If a database write fails, the storage worker tries to hold the claim. The update checks the owner, claim token and `CLAIMED` state, so even a lost commit acknowledgement can’t turn a completed job into a second send.

What if both workers are busy and their queue is full? The `exceptionally` handler can run on a sending thread. Even Ravi’s usual incident recorder writes to the database, so here he logs just the attempt ID and a request to investigate. The job stays claimed and its charge stands. Noor checks the archive and relay logs before deciding what to do next.

Now Ravi can put EU-B on standby. Inside his [configuration helper](/assets/journal/articles/polar-meridian/examples/PolarMeridianMailers.java), he builds EU-B's Mailer first, then gives the EU-A builder that backup and the same observer.

```java code-compact
urgentA = urgentABuilder
    .withFailoverMailer(urgentB, policy)
    .withSendHandlers(MailSendHandlers.builder()
        .withResultObserver(observationSink, observationWorkers).build())
    .buildMailer();
```

The Dispatcher calls the helper once at startup. Leonie's order confirmation and her login code both go through `configured.urgent`. Ravi keeps all three Mailers so he can close them when the Dispatcher stops.

```java
PolarMeridianMailers.Mailers configured = PolarMeridianMailers.build(
    urgentABuilder, urgentBBuilder, bulkBuilder,
    FailoverPolicy.builder().build(), observationSink, observationWorkers);
Mailer orderConfirmationMailer = configured.urgent;
List<Mailer> mailers = configured.all();
```

Even when a send tries both relays, SJM hands one outcome to the observation executor before completing the send. If the executor turns the callback away, SJM logs the rejection. If the callback itself fails, the original send result still stands.

```mermaid
%%{init: { "flowchart": { "padding": 8 } } }%%
flowchart TB
    accTitle: SMTP sending and archive work have separate capacity
    accDescr: An attempt record exists before submission. Send workers submit to SMTP and hand terminal outcomes to a bounded observation executor. Observation workers write the outcome to the archive and the timeline to monitoring. Send completion does not wait for those writes.
    send["Mailer workers"] --> smtp["Corporate SMTP"]
    send -.->|terminal outcome| observations["Observation queue<br/>2 workers · 1000 waiting"]
    observations --> archive[("Archive outcomes")]
    observations --> metrics["Timelines + metrics"]
```

*SMTP can finish before the archive has recorded the result.*

If SMTP accepts Leonie's confirmation just before the process dies or the observation queue fills, its archive record may still lack a result. Another send could give her a second confirmation. If the outcome survived, recovery can repeat the archive write; otherwise Noor checks the request and relay logs. If acceptance remains uncertain, the request stays held for review. Monitoring watches for these missing results.

## Noor monitors for performance degradation

When Leonie's login code takes too long, Noor wants to know where it waited. Did it sit in the urgent Mailer's queue, or did its worker spend the time getting a connection to EU-A? The [send timings](/analyzing-send-results.html#section-send-timings) give her both figures.

```java
outcome.getDiagnostics().ifPresent(report ->
    log.debug("scheduling={} connection={}",
        report.getScheduling().getElapsed(),
        report.getConnectionAcquisition().getElapsed()));
```

Noor's dashboard shows all seven stages. Ravi records them from `monitoring.recordAttempt(outcome)` with his [`recordTimings` helper](/assets/journal/articles/polar-meridian/examples/PolarMeridianMailers.java).

| Measurement | What Noor can investigate |
| --- | --- |
| Preparation and MIME preparation | Message checks, conversion, signing and encryption |
| Scheduling | Waiting for local admission or a worker |
| Sending-limit wait | Local pacing if Ravi has set a sending limit on this Mailer |
| Connection acquisition | Pool waiting, connection setup and failover |
| Submission and cleanup | The provider call and releasing its resources |

Suppose both figures look fine and the code still took too long. Noor's thirty-second clock started when the portal saved the request. The Dispatcher may already have spent time waiting for shared quota, rehearsing the message or writing its first archive record before the Mailer saw it.

### The sends that have not finished yet

A login code stuck in the queue has no completion to plot. To see those sends too, Noor's dashboard reads the database queue, including maintenance updates held for certificate problems, and polls the Mailers' [queue snapshots](/debugging.html#section-async-queue). This diagnostic sample uses an application-supplied `workload` label:

```java
mailer.getAsyncQueueSnapshot().ifPresent(queue ->
    log.info("workload={} active={}/{} queued={} observerQueued={} observerRejected={}",
        workload, queue.getActiveCount(), queue.getWorkerLimit(),
        queue.getQueuedCount(), observationWorkers.getQueue().size(),
        rejectedObservations.get()));
```

*Look at unfinished work as well as the attempts that managed to complete.*

Snapshots are estimates, unsuitable for deciding whether a send will be admitted. When exporting metrics, count the shared observation queue once per process.

A switch to EU-B or a later retry uses the same clock. If the relay hasn't confirmed acceptance by the deadline, Noor counts a miss even if the request is still in the queue. Here's what she might see on one European replica.

```text
WARN MailServicePressure region=EU replica=eu-worker-2 workload=urgent
    oldest_due_request=24s       submission_target=30s
    active_sends=10              worker_limit=10
    queued_sends=20              queue_capacity=20
    completed_attempts_last_30s=0
    action=check_dispatch_and_approved_relays
```

*Noor sees the login queue ageing even though no attempts have finished.*

### A page should come with something to do

Ravi has the application's monitoring adapters emit selected timings, results and queue measurements as structured JSON, using [Elastic's Logback encoder](https://www.elastic.co/docs/reference/ecs/logging/java/setup). Their log collector ships these records to Elasticsearch. In Kibana, Noor can put execution-time percentiles next to SMTP submission results and add a [threshold rule](https://www.elastic.co/docs/solutions/observability/incident-management/create-custom-threshold-rule) for the age of the oldest urgent request.

The dashboard groups charts by region, workload and application, while recipient addresses, request IDs and detailed exceptions stay in restricted investigation records, out of metric labels.

[![Noor's Kibana dashboard showing the newsletter backlog draining while urgent-mail latency stays low, alongside a separate Asia-Pacific relay slowdown.](</assets/journal/articles/polar-meridian/Polar Meridian - Noor%27s Kibana Dashboard.png> "Noor's Kibana dashboard")](</assets/journal/articles/polar-meridian/Polar Meridian - Noor%27s Kibana Dashboard.png>)

*Marketing fills the bulk queue, but Leonie's login code doesn't have to wait behind it. An illustrative Kibana dashboard with synthetic data; click to enlarge.*

When Noor gets paged, she wants a reason to interrupt what she's doing and a useful place to start. She follows [Google's SRE distinction between symptoms and causes](https://sre.google/sre-book/monitoring-distributed-systems/#symptoms-versus-causes-g0sEi4) by treating a full pool as a clue to the delay, and urgent requests running out of time as a reason to act:

| What the operator sees | First response |
| --- | --- |
| Urgent requests approaching the deadline | Check admission, worker saturation and approved relay health |
| Rising observation queue or missing archive outcomes | Check persistence, reduce bulk admission and investigate rejected handoffs |
| SMTP certificate or authentication failures | Pause sends through the affected Mailers and inspect their credentials or trust configuration |
| A partner certificate nearing expiry, or a maintenance update held by its certificate checks | Contact the partner integration team; renew and test the affected certificate |
| A slow newsletter within its agreed window | Keep watching; no urgent page just because it is slower |

The SREs test alert thresholds under load and run synthetic checks during quiet periods. They receive pages through an independent incident channel. The [timing logs that helped Staple & Sons investigate](/case-studies/staple-and-sons.html#where-the-time-goes) now contribute to alerts with request ages, queue pressure and a first response already agreed.

## Noor takes a relay offline. Does urgent mail keep moving?

Noor takes EU-A offline. Ravi places a test order like Leonie's, using the messaging team's email address. Noor looks up its confirmation in the connection log. Here's what she can see for a single Dispatcher attempt.

```text code-small code-compact
09:42:02.148 INFO SMTP host=smtp-eu-a.polarmeridian.com attempted=true acquired=false elapsed=PT0.04S
09:42:02.169 INFO SMTP host=smtp-eu-b.polarmeridian.com attempted=true acquired=true elapsed=PT0.02S
```

*The Mailer couldn't connect to EU-A. It got a connection from EU-B.*

Ravi gets both lines from the send outcome's connection history.

```java
outcome.getDiagnostics().ifPresent(report ->
    report.getConnectionHistory().forEach(step ->
        log.info("SMTP host={} attempted={} acquired={} elapsed={}",
            Objects.toString(step.getSmtpHost(), "unknown"),
            step.isConnectionAttempted(), step.isConnectionAcquired(),
            Objects.toString(step.getElapsed(), "unmeasured"))));
```

Did EU-B actually accept the confirmation? Noor checks the [submission receipt](/analyzing-send-results.html#section-get-receipt). Ravi compares the EML and envelope captured at EU-B with the copy in the archive. The bytes match, the envelope sender and recipients are the same, and the Dispatcher has charged the order just once.

The [default failover policy](/smtp-connection-failover.html#section-policy) let this send try EU-B as soon as its first connection to EU-A failed. A busy pool or a local sending limit would have kept it waiting on EU-A. Rejected credentials or a failed certificate check would have stopped the send.

If EU-B takes the message and its reply gets lost, Leonie could already have a confirmation on the way. SJM won't send a second copy through another relay. Ravi holds that order for review. His `recordResult()` only puts it back for another try when the Mailer rejected it because its queue was full.

```java
Throwable failure = outcome.getFailure().orElse(null);
MailSubmissionReceipt receipt = outcome.getSubmissionReceipt().orElse(null);
if (outcome.getAdmissionRejectionReason() == QUEUE_FULL) {
    limits.releaseUnsent(attemptId);
    outbox.defer(job, clock.instant().plusSeconds(5));
} else if (outcome.isSuccessfulAndFullyAccepted()) {
    limits.complete(attemptId);
    outbox.markSubmitted(job, receipt);
} else {
    outbox.holdForReview(job, attemptId, receipt, failure != null ? failure :
        new IllegalStateException("Submission needs review: " +
            (receipt == null ? "no receipt" : receipt.getStatus())));
}
```

*Only a queue rejection automatically returns the attempted job for another send.*

Ravi checks whether the Mailer turned away **this send** at admission. A callback could also have tried to submit another email and run into a full queue. The exception alone would tell him too little to risk sending Leonie another copy.

When admission fails with `QUEUE_FULL`, Ravi refunds the unused quota. An accepted send counts for twenty-four hours after completion. For partial or [unknown acceptance](/analyzing-send-results.html#section-unknown-acceptance), the charge stays in place while Noor investigates.

Suppose the relay accepted Leonie’s confirmation but closing the connection failed. Ravi holds the request and saves its attempt ID and the receipt alongside the failure. Even if the archive observer missed that result, Noor can see `HELD` and `ACCEPTED` together. She can investigate the connection without sending Leonie another confirmation.

That leaves Noor with two archive entries if a deferred job succeeds the next time. Which one should she compare with the relay’s copy? When Ravi marks the job submitted, he saves the receipt’s Message-ID with it. He set that ID when he archived the attempt. Now he can find the exact copy even if the timing observer is still waiting for a worker.

Noor brings EU-A back. Once the thirty-second recheck interval has passed, Ravi places a second test order. This time EU-A accepts the confirmation. The first order still has one attempt ID, one terminal outcome and exactly one copy at EU-B.

### A certificate expires instead

When Ravi supplies an expired partner encryption certificate for a test maintenance update, the partner directory blocks the send before an attempt is created, while order confirmations continue. Noor sees the hold reason in the application's request monitor:

```text
WARN ProtectedMailHeld region=EU application=service-platform
    reason=recipient_certificate_expired
    held_requests=1              oldest_held_request=3m
    smtp_attempt_started=false
    action=renew_partner_certificate_and_repeat_decryption_test
```

*The maintenance update waits for a usable certificate; unrelated mail keeps moving.*

After approving and testing a replacement certificate, the partner integration team releases the request. The rehearsal checks that no SMTP call occurred while it was held, and that the released maintenance update arrives signed and encrypted.

### Stop the sends before stopping their observers

In the last rehearsal, Ravi stops the dispatcher with a maintenance update's result still waiting to be archived. Its `stopAndAwait()` stops the polling tasks and waits until none can make another send call. He then closes the Mailers before draining the workers that persist observations and update requests:

```java
dispatcher.stopAndAwait();

for (Mailer mailer : mailers) {
    mailer.close();
}

observationWorkers.shutdown();
if (!observationWorkers.awaitTermination(30, TimeUnit.SECONDS)) {
    throw new IllegalStateException("Mail observations are still draining");
}
```

*Finish admitted sends before draining the callbacks that record their outcomes.*

Because [closing a Mailer](/sending-and-execution.html#section-mailer-lifecycle) leaves the supplied observation executor open, Ravi waits for that executor to let queued callbacks finish. If a drain times out or is interrupted, Ravi stops the shutdown sequence. A poller may still need a Mailer, and a result worker may still be writing to the database. He checks the unfinished work before trying to close those resources again. If persistence is delegated to another service, its acknowledgement and shutdown belong in this process too.

## Bringing it all together

Here's the Dispatcher we've assembled along the way, with the application code in blue and Simple Java Mail in teal:

<div class="journal-diagram-wide">

```mermaid
%%{init: { "flowchart": { "padding": 8, "nodeSpacing": 20, "rankSpacing": 32, "wrappingWidth": 180 } } }%%
flowchart TB
    accTitle: The completed Polar Meridian mail service
    accDescr: Onboarded applications queue requests in protected storage. Ravi's Dispatcher polls separately for urgent, routine and bulk jobs. After checking permissions and composing a draft, it previews recipients to defer jobs that cannot fit. It checks the shared quota again using the full rehearsal before charging, archiving and submitting. Simple Java Mail sends through bounded workers and relay pools. A separate bounded executor handles completion observations and request results, updating storage and feeding Noor's monitoring alongside queue measurements.

    apps["Onboarded applications<br/>portal · service · marketing"]
    storage[("Protected storage<br/>due jobs · shared quota ledger<br/>attempts + selected EML")]
    dispatcher["Ravi's Dispatcher<br/>urgent · routine · bulk polls<br/>archive before submission"]
    preparation["MessagePreparation<br/>permissions · composition<br/>certificates · final checks"]
    limits["SendLimits<br/>sendingQuotaGroup<br/>+ traffic class"]
    sjm["Simple Java Mail<br/>Regional Mailers<br/>preview · rehearse · send<br/>bounded queues + failover"]
    results["Completion workers<br/>observer + result handlers<br/>2 workers · 1000 slots"]
    smtp["Corporate SMTP service<br/>approved urgent + bulk relays"]
    monitoring["Noor's monitoring<br/>queue age · send timings<br/>failures + alerts"]

    apps -->|1. queue requests| storage
    storage <-->|2. jobs / 7. archive| dispatcher
    dispatcher <-->|3. check + compose| preparation
    preparation ~~~ limits
    dispatcher -->|"4b. check quota<br/>6. recheck + charge"| limits
    dispatcher -->|"4a. reserve for bulk + preview<br/>5. rehearse / 8. submit"| sjm
    sjm -.->|10. completion callbacks| results
    limits <-->|4b + 6. shared counters| storage
    results -->|11. results + quota updates| storage
    results -.->|12a. timings + results| monitoring
    storage -.->|12b. backlog age| monitoring
    sjm -.->|12c. queue snapshots| monitoring
    sjm -->|9. SMTP + required TLS| smtp

    classDef application fill:#DCECF6,stroke:#2F6F9F,color:#13212B
    classDef database fill:#E6E8EA,stroke:#757D84,color:#37474F
    classDef library fill:#E2F2F2,stroke:#087E8B,color:#13212B
    classDef infrastructure fill:#F6F7F3,stroke:#87929A,color:#37474F
    class apps,dispatcher,preparation,limits,results application
    class storage database
    class sjm library
    class smtp,monitoring infrastructure
```

*Prepare, preserve, submit, investigate: keep the same retained message through an approved relay switch, and give Noor its result, timings and connection history.*

</div>

Expand the complete Dispatcher below, or [download the Java file](/assets/journal/articles/polar-meridian/examples/PolarMeridianDispatcher.java). The [Mailer configuration helper](/assets/journal/articles/polar-meridian/examples/PolarMeridianMailers.java) supplies the locked factory, backup wiring and timing export; the [adapter contracts and database code](/assets/journal/articles/polar-meridian/examples/README.md) explain how to connect them to your application.

{{> components/journal-code-disclosure (journalCodeExample "polar-meridian/examples/PolarMeridianDispatcher.java") title="Dispatcher"}}

## Bringing the applications along

So, let's review. With Simple Java Mail providing the [sending](/sending-and-execution.html#section-send-execution), [connection failover](/smtp-connection-failover.html), [signing](/security.html#section-sending-smime), [encryption](/security.html#section-sending-smime) and [send-result APIs](/analyzing-send-results.html#section-get-receipt), Ravi has built a shared mail service that keeps urgent messages moving, protects confidential content and gives Noor [queue diagnostics](/debugging.html#section-async-queue) and [send timings](/sending-and-execution.html#section-mail-send-observer) to spot delays and investigate failed sends. To connect another application, its developers go through onboarding with Ravi's team, agreeing on sending permissions, capacity and support contacts before [testing the integration in staging](/debugging.html#section-override-receivers).

On her next visit, Leonie gets her login code and order confirmation while Marketing's newsletter is still running.

With a flexible setup built to grow and a structured onboarding process, Ravi and Noor are ready for the next mail-sending challenge. They won't let another Leonie stare at an empty inbox again.

<img src="/assets/journal/articles/polar-meridian/personas/polar-meridian-finale.jpg" alt="Ravi, Leonie and Noor posing beside a giant SJM logo outside Polar Meridian Systems." width="1014" height="760" loading="lazy" decoding="async">

*The mail is flowing. The branding department got a little carried away.*

To explore a small executable slice, try the [Polar Meridian strategic pattern](/patterns/polar-meridian.html). Its Docker stack supplies concrete adapters around the existing Dispatcher helpers, with two instances, shared sending allowance, protected archives and approved relay failover.

*Next is RelayDesk, where the customers bring their own mail services and there is no single messaging team to agree all this with.*
