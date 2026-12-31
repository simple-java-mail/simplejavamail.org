---
title: "So, let's discuss Simple Java Mail 10"
description: "As my spare time got scarcer, I set aside some changes I'd have loved to make to Simple Java Mail. Coding agents gave me room to look further afield for version 10, and the release took me all the way into the mail transport itself, and beyond."
date: "2026-12-06"
category: "Maintainer practice"
mermaid: true
templateEngineOverride: hbs,md
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/so-lets-discuss-simple-java-mail-10
---

[![A maintainer grips luminous controls as giant AI coding hands expand an SJM apparatus into a growing software architecture amid a storm of SMTP envelopes](/assets/journal/articles/so-lets-discuss-simple-java-mail-10/sjm-singularity-10.0.0.jpg "The local singularity")](/assets/journal/articles/so-lets-discuss-simple-java-mail-10/sjm-singularity-10.0.0.jpg)

*The agents keep building, the mail keeps flying, but I'm still holding the reins.*

I'd spent almost twenty years putting structure into SJM. With coding agents, changes I'd have budgeted months for started taking days. Before long, I couldn't hold the whole codebase in my head anymore.

That led to the rather uncomfortable question of whether it was <a href="/journal/is-it-still-my-library-im-not-ready-to-let-go.html">still my library</a>, but I'll leave the identity crisis over there for now.

Given the chance to take SJM further, where did I actually want to go with it?

## A local singularity

I had more spare time for SJM in the [early years](/journal/the-early-days-of-simple-java-mail.html). Over the last six years, as that got scarcer, some changes looked like more work than they were worth. A few I'd have loved to make still looked too daunting to get into.

Once the agents could follow SJM's conventions and read the decisions behind them, I started looking at those ideas again.

What caught me off guard was how often finishing one put two more within reach. I could even try variations and build on what worked. A few rounds of that and my old sense of how much could fit in one release went out the window.

I still read diffs at much the same speed, though. I spent two days reading the first thirty batches of [failover diffs](/smtp-connection-failover.html). I asked for architectural overviews to help me get my bearings and found I needed a while to digest those, too.

## Case in point: The `ConfigLoader` refactor I'd given up on

A builder that needed an SMTP host could just ask `ConfigLoader`. Seemed handy enough [when I added it in 2016](https://github.com/bbottema/simple-java-mail/commit/e9985f6abed193210faf4b3508e818dca87c5fe2).

It got awkward when two parts of the same application needed different defaults. My JUnit tests hit the same problem whenever they needed different settings. By then I'd spent enough time with enterprise Java and Spring that keeping configuration in a static class was starting to bother me.

<div class="journal-diagram-single-lane" style="max-width: 24rem;">

```mermaid
%% journal: compact
%%{init: {"flowchart": {"nodeSpacing": 14, "rankSpacing": 32, "padding": 6, "diagramPadding": 4}}}%%
flowchart LR
    accTitle: Both builders read the same defaults
    accDescr: The company and partner builders both read the static ConfigLoader. Loading settings for either one could change the defaults for both.
    company["Company<br/>builder"] --> shared["Static<br/>ConfigLoader"]
    partner["Partner<br/>builder"] --> shared
```

*Load one customer's settings and a builder for another could pick up the wrong relay.*

</div>

I'd looked into passing configuration to the builders instead. Once I followed those calls down into the library, I could see how many other classes would have to change just to get a setting from the right instance. To my shame, I backed out, and the old loader kept bothering me for many years.

### A factory for each set of defaults

Ten years after I added it, I finally had coding agents to help with all that rewiring. Out went the damned global. Those `SimpleJavaMail` calls you see in the examples today came from [giving each factory its own immutable settings](/configuration.html#section-config-properties).

```java code-compact
SimpleJavaMail companyMail = SimpleJavaMail.fromDefaults();
SimpleJavaMail partnerMail = SimpleJavaMail.withConfig(partnerConfig);
```

- **Independent defaults in one JVM.** The partner's builders can use their own relay without touching the company's defaults.
- **Faster JUnit runs.** I used to start a fresh JVM for every test class in the main module. Once tests could keep their settings to themselves, I could [reuse JVMs for most of those classes](https://github.com/bbottema/simple-java-mail/commit/206bb2f040cc217b3d14cb5c614281438d6d8459).

## Old debts settled, I went looking for growth

For the rest of the roadmap, I looked in four places.

<ol class="journal-numbered-cards" role="list">
<li>
<strong class="journal-numbered-card-title"><span class="journal-numbered-card-number" aria-hidden="true"></span>Start with SJM's existing API</strong>

A factory could now tell me which SMTP host it had loaded. If that turned out to be the wrong host, my next question would be where it got the value. That led to [configuration diagnostics](/debugging.html#section-config-diagnostics).

</li>
<li>
<strong class="journal-numbered-card-title"><span class="journal-numbered-card-number" aria-hidden="true"></span>Look at Angus</strong>

[Angus supplies the SMTP transport](https://eclipse-ee4j.github.io/angus-mail/docs/api/org.eclipse.angus.mail/org/eclipse/angus/mail/smtp/package-summary.html), and it has controls and protocol behavior that SJM hasn't always made easy to reach. Which could I make available through the API people already use, and where could I improve the transport itself?

</li>
<li>
<strong class="journal-numbered-card-title"><span class="journal-numbered-card-number" aria-hidden="true"></span>Look outside Java</strong>

I'd usually compared SJM with other Java wrappers and thought it was already a good choice for company-wide mail. My [cross-language SMTP research](https://github.com/bbottema/simple-java-mail/blob/4409b6d80ac64946870818cdd64d83ebe441a26d/docs/research/simple-java-mail-world-class-smtp-research.pdf) put MailKit's protocol coverage, Nodemailer's pooling and Symfony Mailer's failover on the same page.

**I hadn't realised how far SJM still had to go to stand beside those libraries.**

</li>
<li>
<strong class="journal-numbered-card-title"><span class="journal-numbered-card-number" aria-hidden="true"></span>Ask what the case-study developers still need</strong>

Writing the [case studies](/case-studies.html) made me ask what I'd need SJM to tell me when a send took too long or a customer's email failed. The companies are fictional, but the difficulties their developers encounter are quite recognizable.

</li>
</ol>

## What actually exploded

| The application needs to know | What the 10.0.0 work brings together |
| --- | --- |
| Which settings will this send use? | [Configuration snapshots and provenance](/debugging.html#section-config-diagnostics), with [locked requirements](/configuration.html#section-locked-configuration) where customization must preserve a rule. |
| What am I about to submit? | I can [preview the delivery addresses](/debugging.html#section-preview-envelope) without reading attachments. A [full rehearsal](/debugging.html#section-choose-diagnostic) also shows the prepared message and encoded size. If another system already finalized the email, I can [submit the exact EML](/email-conversion.html#section-exact-eml). |
| How can I protect the message itself? | Version 10 adds [OpenPGP/MIME signing and encryption](/security.html#section-sending-openpgp) alongside the existing S/MIME and DKIM options. |
| How much work can I give the Mailer? | [Async queue limits](/sending-and-execution.html#section-async-queue), [sending limits](/sending-and-execution.html#section-sending-limits) and [deadlines](/sending-and-execution.html#section-send-deadlines), alongside the existing connection pools. |
| Can this server handle the message? | [Connection probes](/debugging.html#section-smtp-capabilities) and submission checks for requirements such as internationalized addresses, message size and [onward TLS](/security.html#section-requiretls). |
| Will this relay let me copy the warehouse? | A [recipient probe](/debugging.html#section-probe-recipients) shows how the relay answers for each address before I upload the message. It can still refuse the message later. |
| Can I cut the SMTP round trips? | [Envelope PIPELINING](#the-pipelining-saga) groups `MAIL FROM` and `RCPT TO` commands before waiting for their replies. It works on compatible connections when enabled and advertised by the relay. |
| Can another relay take over if the primary is down? | [Connection failover](/smtp-connection-failover.html) can select an approved backup before submission starts. Later sends can return to the primary when it recovers. |
| What is this send doing right now? | [Live progress](/analyzing-send-results.html#section-live-progress) can show a wait for a connection, the current SMTP stage, bytes uploaded when available, or a pause before a retry. |
| What happened to each recipient? | A [submission receipt](/analyzing-send-results.html#section-get-receipt) distinguishes acceptance, partial acceptance, rejection and uncertainty, with [per-recipient replies](/analyzing-send-results.html#section-recipient-details) when available. |
| Is it safe to send the same message again? | [Bounded retries](/mail-send-retries.html) can repeat a submission on the selected relay after a definite temporary refusal of the whole message. [Partial or uncertain acceptance](/analyzing-send-results.html#section-retry-decisions) leaves the decision with the caller. |
| Can I investigate the send later? | One observation ID ties progress to the [final result](/analyzing-send-results.html#section-observer-results). Its diagnostics can show [where the time went](/analyzing-send-results.html#section-send-timings), the [connection route](/smtp-connection-failover.html#section-observation) and the [submission attempts and retry waits](/analyzing-send-results.html#section-retry-history). |
| What can I use from received mail? | [Readable content and retained originals](/email-conversion.html#section-source-inspection), with [protection facts for the content the application uses](/security.html#section-inspecting-received-protection). |
| What did a later delivery report say? | [Parsed notifications](/delivery-reports.html), with recipient results and identifiers for matching the report to a send. |
| Can my scripts reuse connections between sends? | The [optional CLI daemon](/cli.html#section-daemon) lets `sjm` sends with matching settings reuse Mailers and SMTP connections. It comes in the [standalone ZIP and tar archives](https://github.com/bbottema/simple-java-mail/releases). I also prepared [Homebrew and Chocolatey packaging](https://github.com/bbottema/simple-java-mail/issues/708) for publication after the library release. |

*By 13 November 2026 the version 10 release history [referenced **153 distinct issues**](https://github.com/bbottema/simple-java-mail/blob/218f2f78669f934f45852d342ff66d31af8e84d2/RELEASE_HISTORY.md), including fixes. The project had [**42 architecture decision records**](https://github.com/bbottema/simple-java-mail/tree/218f2f78669f934f45852d342ff66d31af8e84d2/docs/adr). I started the [Engineering Journal](/engineering-journal.html) in that same burst of work, with room for the stories behind decisions like these.*

<!-- Source snapshot: 2026-11-13, SJM commit 218f2f78669f934f45852d342ff66d31af8e84d2. Count distinct bbottema/simple-java-mail issues/<number> references in the v10.0.0 section of RELEASE_HISTORY.md and numbered docs/adr/*.md files. These are issue references and project-wide decision records, not counts of released features. -->

## From convenience library to application-mail framework

I used to be able to explain SJM by showing someone how to build an email and call `sendMail`. Looking at what had made it into 10, I realised how much of it I'd built for the person who has to keep the mail running.

*Enterprise-grade application-mail framework* is quite a mouthful for something called Simple Java Mail, but I think version 10 earns it. I wrote about why the name still fits in [The Simple in Simple Java Mail](/journal/the-simple-in-simple-java-mail.html).

### How far should SJM go?

Writing the case studies helped me work out where I wanted the library's job to end.

- At **[Polar Meridian Systems](/case-studies/polar-meridian.html)**, Ravi's Dispatcher puts login codes ahead of the newsletter queue. SJM can limit work on the relay and show Noor where a slow send spent its time.
- At **[Staple & Sons](/case-studies/staple-and-sons.html)**, the developers check the saved result before deciding whether to resend an invoice whose final SMTP reply went missing.
- At **[RelayDesk](/case-studies/relaydesk.html)**, Sam pauses Kestrel's European route while its credentials are replaced. Other customers keep sending through their own routes.

I had to draw that line for bounces, too. If the application wanted to flag an address for review, should SJM let it register a handler for each delivery status?

Talking it through with Codex on **16 October**, I realised that email was just another way a message could reach a workflow in something like Camunda or Spring Integration. The application would still decide what to do with it. A **_Mail Adapter_ could connect SJM** to the pipeline. For that particular job, I had SJM provide [structured delivery report](/delivery-reports.html#read-a-notification) it could match to a saved job.

When I looked at how Spring Mail, Symfony Mailer and Rails Action Mailer worked with queues, I realised there was a middle ground I’d missed. I brought it up with Codex on **9 December** and started thinking about what a mail adapter could make easier. An invoice archive might want the attached PDF for indexing and the original signed email to keep on file. SJM could already give the archive both. What I’d left to each developer was the wiring, and queued sending gave me a place to start. That’s where the [SJM Integration Toolbox](/integration-toolbox.html) came from.

To complete the picture, I wanted to show how all the pieces fit together, how SJM integrates in realistic applications and process orchestrations using common solutions. That's how the [Strategic Patterns](/strategic-patterns.html) were born.

## Why I changed my mind about send recovery

In 2022 a user asked whether SJM could [switch to a backup relay when the primary failed](https://github.com/bbottema/simple-java-mail/issues/382). After a dropped connection, I couldn't always tell whether the primary had already accepted the email, so trying the backup could give somebody two copies.

<div class="journal-issue-quote journal-issue-quote--message journal-issue-quote--reply journal-issue-quote--date-gutter">

<figure>

<div class="journal-issue-quote-date"><a href="https://github.com/bbottema/simple-java-mail/issues/382#issuecomment-1439668869" aria-label="22 Feb 2023 on GitHub" title="Closing the failover request on GitHub"><time datetime="2023-02-22">22 Feb <span>2023 <span aria-hidden="true">↗</span></span></time></a></div>

> I'm going to go ahead and close this feature request until I'm convinced otherwise.

<figcaption>- Benny Bottema</figcaption>

</figure>

</div>

When I [went back to the thread for 10.0.0](https://github.com/bbottema/simple-java-mail/issues/382#issuecomment-6043254815), I could finally say which failures I was comfortable letting SJM handle.

- **[Connection failover](/smtp-connection-failover.html#section-policy) came first.** I could let SJM try an approved backup for certain connection failures, before it submitted the email.
- **[Bounded retries](/mail-send-retries.html#section-safety) came next.** If the receipt showed a confirmed temporary refusal of the whole message, SJM could try again on the same relay.

A caller could now turn on both policies, ask SJM to send one email and get one result explaining how it went. I was willing to take that on once I could also promise to stop when acceptance was uncertain.

## The growth reaches upstream

To apply the caller's failover policy, SJM had to tell connection failures apart. I went upstream to Angus, the SMTP transport SJM uses, and changed it to report one of those failures with a [distinct exception type](https://github.com/eclipse-ee4j/angus-mail/pull/236).

### The PIPELINING saga

Back in 2021, someone using SJM was [considering another mail client](https://github.com/bbottema/simple-java-mail/issues/308) because so much of their send time went into talking to the SMTP server. Say Eva emails Sam and copies Noor. Before the message even starts uploading, the client gives the relay one address, waits for a reply, gives it the next address, and waits again.

<div class="journal-diagram-single-lane journal-smtp-round-trips" role="group" aria-label="SMTP addressing with and without PIPELINING" aria-description="Eva sends one email to Sam and Noor. Sending the three address commands one at a time takes three round trips. With PIPELINING the client sends all three together and checks three replies in one round trip.">

```mermaid
%% journal: compact
%%{init: {"block": {"padding": 1}}}%%
block-beta
    columns 14
    sequential["One at a time<br/>3 round trips"]:4 sender["→ From Eva<br/>← reply"]:4 sam["→ To Sam<br/>← reply"]:3 noor["→ To Noor<br/>← reply"]:3
    pipelined["PIPELINING<br/>1 round trip"]:4 addresses["→ From Eva · To Sam · To Noor<br/>← three replies"]:10
    classDef mode fill:transparent,stroke:transparent,font-weight:600
    classDef single fill:transparent,stroke-opacity:0.45
    class sequential,pipelined mode
    class sender,sam,noor single
```

</div>

With [PIPELINING](https://www.rfc-editor.org/rfc/rfc2920.html#section-3.1), Angus can send those addresses in a group and still check every reply. I tested it with a hundred recipients and a simulated delay in the relay's replies. The address exchange went from [**101 waits to four**](https://github.com/bbottema/simple-java-mail/blob/7e2bef655b5199ff6be0c4c4cbb871e5f58d56ff/docs/research/699-angus-pipelining-prototype-results.md#earlier-optional-latency-comparison-2026-10-14), and the median send time dropped from **about 1.6 seconds to 62 milliseconds**.

I could see why they wanted it. SJM handed that whole conversation to the mail transport, though. When I closed the request, I [expected to wait for support](https://github.com/bbottema/simple-java-mail/issues/308#issuecomment-805247897).

Five years later, with the power of AI in my hand, I [revisited it for 10.0.0](https://github.com/bbottema/simple-java-mail/issues/699). To change it this time, I'd have to go into Angus myself. Would they accept such a large patch from an outsider?

I got a chance to test the waters. While locally testing Angus's CHUNKING support, I found a bug in the way it sent lines beginning with a dot. I sent in a [small BDAT fix](https://github.com/eclipse-ee4j/angus-mail/pull/210).

Two quiet months later I [asked about the review](https://github.com/eclipse-ee4j/angus-mail/pull/210#issuecomment-6074912949). The fix went in that morning. While I still had their attention, I thought I'd ask about one more little thing. [SMTP PIPELINING](https://github.com/eclipse-ee4j/angus-mail/issues/213).

When my next patch went through in under two days, I felt ready to open the [larger pull request](https://github.com/eclipse-ee4j/angus-mail/pull/220). Angus merged it, and I'm proud to say envelope PIPELINING is available in Simple Java Mail 10.

### What landed in Angus

- **Envelope PIPELINING.** The big one. Angus checks the replies to each group of envelope commands before uploading the message, with sequential sending as the fallback.
- **CHUNKING.** Angus preserves leading dots in message lines sent with BDAT. With PIPELINING and CHUNKING available, it can also send the next few chunks while the replies are coming back. It checks them all before sending the last chunk. [#210](https://github.com/eclipse-ee4j/angus-mail/pull/210) and [#266](https://github.com/eclipse-ee4j/angus-mail/pull/266)
- **SMTP capabilities.** I stopped Angus from carrying capabilities over from an earlier conversation. [#218](https://github.com/eclipse-ee4j/angus-mail/pull/218)
- **Proxies and TLS.** Separate socket factories let me combine a custom connection with custom TLS settings. [#228](https://github.com/eclipse-ee4j/angus-mail/pull/228)
- **Failover.** A rejection from a custom hostname check has a distinct exception type, so SJM can apply the caller's failover policy. [#236](https://github.com/eclipse-ee4j/angus-mail/pull/236)
- **Hostname verification.** Angus uses the hostname check Conscrypt supports. Its own verifier now normalises DNS names and checks IP addresses in certificates. [#242](https://github.com/eclipse-ee4j/angus-mail/pull/242)

_Anyone_ using that version of Angus gets the same improvements.

### Following a TLS check into Google Conscrypt

While testing PIPELINING, I found that Conscrypt silently skipped the hostname check Angus had asked it to perform. I changed how Angus asks for that check and [reported the behaviour to Conscrypt](https://github.com/google/conscrypt/issues/1567). That's a fair way from where I used to draw the line around a release of my mail library.

<div class="journal-diagram-single-lane" style="max-width: 23rem;" role="group" aria-label="Where the work on version 10 led" aria-description="SJM 10 uses the PIPELINING implementation and fixes I contributed to Angus. Tracing a TLS hostname check led further upstream to a bug report in Conscrypt, Google's TLS provider for Java.">

```mermaid
%% journal: compact
%%{init: {"block": {"padding": 8}}}%%
block-beta
    columns 3
    sjm["SJM 10"] space angus["Angus"]
    space:3
    space:2 conscrypt["Google<br/>Conscrypt<br/>TLS library"]
    sjm -- "PIPELINING" --> angus
    angus -- "TLS bug report" --> conscrypt
```

*I sent [the Angus TLS fix](https://github.com/eclipse-ee4j/angus-mail/pull/242) as its own pull request so it could be reviewed separately from PIPELINING.*

</div>

## After the explosion

I went back over the comparison and came away thinking version 10 could stand alongside the libraries that raised my expectations.

I’d started out wondering how to tell an application it could fetch another invoice. That question ended up getting a whole spoke of its own, *Dispatch*. And after all that work on authenticated SOCKS, I scored exactly the same on *Network*. I could already get through the proxy in version 9. Simple Java Mail just had to start a little proxy server of its own to do it.

{{> components/journal-capability-growth smtpComparison.growth}}

Reading my old reply about PIPELINING feels a little strange now. I expected somebody working on the mail transport to make that change one day. It still takes me a moment to get used to the fact that somebody turned out to be me.

I still talk to people about what they're running into and make the call on what belongs in SJM. With agents to help me dig into a problem, I can take on work I'd once have set aside.

I started with a library for somebody who needed to send an email. I still want to make that first email easy. With version 10, I finally have the library I'd want to hand that same person when the whole company is counting on them to keep the mail moving.
