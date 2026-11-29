---
title: "The Early Days of Simple Java Mail"
description: "How Vesijama became Simple Java Mail, through embarrassing bugs, questions and patches its first users brought with them."
date: "2026-09-01"
category: "Project history"
series:
  title: "Twenty Years of Simple Java Mail"
  part: 1
  total: 3
draft: true
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/still-the-same-ticket
banner-type: info
banner-header: "From the author"
banner-body: "I used AI to help me find the original bug reports and commits and put this draft together. It was good to have the actual conversations in front of me again, even when I was the one getting things wrong."
mermaid: true
---

I had made a reusable mailer that couldn't be reused.

It could leak content from the previous email into the next one, which a user discovered less than two months after I published the library. Whoops!

## It all started with a ticket

The [origin story](/journal/simple-java-mails-origin-story.html) starts with a ticket at the insurance company, a MIME-shaped problem and eventually a utility class that solved it. That’s where I start counting the twenty years. Once I put the code online, other people started finding the problems I’d missed.

| When | What changed |
| --- | --- |
| 2006 | An email-rendering bug produced the utility class that became the foundation of the library. |
| 26 April 2009 | I made the code public as Vesijama in the [first Google Code commit](https://github.com/bbottema/simple-java-mail/commit/4d5bf205a1a5193d4ea1d655f98e875f0b026e7f). |
| March–August 2011 | Vesijama became Simple Java Mail, gained SSL and TLS support and was prepared for Maven Central. |
| 2015 | The project moved from Google Code to GitHub and received a contributed fluent `EmailBuilder` API. |

*Early development*

That table makes the path look much straighter than it was. There were [quiet years](/journal/the-library-i-keep-coming-back-to.html) as well as bursts when I put out several releases in a few days. And then there were instances where I went back and cleaned up some API after a user showed me what I'd got wrong.

## Then other people tried to use it

The first two issue reports came within two months after the initial upload. One was a null pointer when no HTML body was supplied. The reporter not only found it, but [returned with the exact patch](/sources/google-code/vesijama/issue-1.html#comment-1) twenty-five minutes later. Basic stuff, stuff you normally catch with JUnit.

The other was the more serious reusable-mailer bug.

<div class="journal-issue-quote journal-issue-quote--message">

<figure>

> […] *all* email messages contain the same body content -- the body content of the first email message sent […]

<figcaption>- Google Code commenter</figcaption>

</figure>

[10 June 2009 · Google Code](/sources/google-code/vesijama/issue-2.html#comment-0)

</div>

The report correctly called out the "severe security and performance implications". The fix was to create a fresh MIME wrapper for every email rather than reusing it. This is painful to read back, now, seventeen years later.

It became a familiar pattern: I would implement what looked complete, and actual usage would reveal the missing half.

- **`Content-ID`.** Users [corrected the brackets around the ID](/sources/google-code/vesijama/issue-5.html#comment-0).
- **UTF-8.** JavaMail's default charset could quietly turn text into US-ASCII instead of [UTF-8](/sources/google-code/vesijama/issue-7.html#comment-2).
- **The SMTP port.** The port stopped working when I passed JavaMail an `Integer` while its properties expected a [string](/sources/google-code/vesijama/issue-8.html#comment-0). That one had even worked in my tests.

### My answers needed work too

Sometimes I misunderstood what people needed. When somebody asked for a reply-to address, I initially thought the sender address already covered it. His application sent notifications from an unmonitored address, and he wanted to set a different `Reply-To`.

<div class="journal-issue-quote journal-issue-quote--message journal-issue-quote--reply">

<figure>

> Ahh, I understand now.

<figcaption>- Benny Bottema</figcaption>

</figure>

[29 July 2011 · Google Code](/sources/google-code/simple-java-mail/issue-1.html#comment-3)

</div>

Halfway through the discussion I realised that my own Gmail and domain setup worked exactly that way.

In 2012 a user pointed out that `Email.getRecipients()` returned a `Recipient` type that was private. I first answered as if `Recipient` were some internal JavaMail detail. It was my own class.

[![Captain confidently points to JavaMail, then clutches his marker with buckled knees after finding Recipient in his own Simple Java Mail code.](/assets/journal/articles/still-the-same-ticket/captain-confidently-wrong.jpg)](/assets/journal/articles/still-the-same-ticket/captain-confidently-wrong.jpg)

I had to admit that [calling the method would not even compile](/sources/google-code/simple-java-mail/issue-4.html#comment-4). `Recipient` became public in 2.1. I physically cringe, reading this back. I still had so much to learn.

## The first API was the filename

Not all feedback was technical. Vesijama stood for **Ve**ry **Si**mple **Ja**va **Ma**il, which I considered clever right up to the point where other people had to say it out loud.

<div class="journal-issue-quote journal-issue-quote--message">

<figure>

> Works flawlessly for me; thanks for a very useful library.
>
> […] there is no way I’m installing a file on my client’s computer with a name like “vesijama” :)

<figcaption>- canistel</figcaption>

</figure>

[10 August 2010 · Project Nibble](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-1305)

</div>

I agreed. In March 2011 I finally [announced the less inventive name](/sources/project-nibble/vesijama-renamed-to-simple-java-mail.html).

## A request I put off for six years

In 2010 somebody asked Vesijama to support proxies. I did not have the spare time to figure it out and invited patches.

<div class="journal-issue-quote journal-issue-quote--message journal-issue-quote--reply">

<figure>

> I skimmed through the documentation and was rather intimidated by the added complexity. […] I've decided not to support it.

<figcaption>- Benny Bottema</figcaption>

</figure>

[20 May 2010 · Google Code](/sources/google-code/vesijama/issue-3.html#comment-6)

</div>

Six years later JavaMail still supported only anonymous SOCKS proxies, so for [issue #38](https://github.com/bbottema/simple-java-mail/issues/38) I reduced `sockslib` to the bare minimum needed to run a small authenticated bridge beside the mailer. What had felt too peripheral in 2010 had become part of making SMTP usable in a real network.

Now, ten years later still, it's getting [another overhaul](https://github.com/bbottema/simple-java-mail/issues/922).

## Someone sent me a builder

While I was putting off proxies, Jared Stewart sent me [a different way to build an email](https://github.com/bbottema/simple-java-mail/pull/12).

<div class="journal-commit">

<time datetime="2015-04-28">28 April 2015</time> · [`3290baac7`](https://github.com/bbottema/simple-java-mail/commit/3290baac7dd11622ea5b224e9778e826c918104f) · Jared Stewart

**Added fluent interface for building Emails.**

</div>

A builder feels inevitable when looking at the API today, but it changed the library's direction. Before, every new option meant another version of the same method.

With the builder, I could give the option a method of its own. After that, it was [builders all the way down](/email-composition.html#section-builder-api).

I liked getting rid of methods. A couple of years later, I got a little too enthusiastic about it.

### The overloads came back

In 2017 I tidied up the recipient methods. A user pointed out that I'd removed an `addRecipient(...)` call they were using without deprecating it first. One patch later I [put the old API back](https://github.com/bbottema/simple-java-mail/issues/101) as deprecated. I'd been too thorough. In clearing away the combinations, I should have kept the handful of shortcuts people reached for most. The apology survived when I moved the release history out of the README years later.

<div class="journal-commit">

<time datetime="2026-07-03">3 July 2026</time> · [`7fcca4bc4`](https://github.com/bbottema/simple-java-mail/commit/7fcca4bc473fa02d8a75916ef1f398c5b4cebe81) · Benny Bottema

**docs: update unreleased notes and split release history**

[Release history for v4.4.5 (2 September 2017)](https://github.com/bbottema/simple-java-mail/blob/7fcca4bc473fa02d8a75916ef1f398c5b4cebe81/RELEASE_HISTORY.md?plain=1#L523) · “… reinstate old `addRecipient` API as deprecated (sorry for removing it abruptly)”

</div>

The overloads eventually came back, this time inside the builder. Take S/MIME. Adding a recipient certificate meant new versions of `to()`, `cc()` and `bcc()` that could take it.

The larger recipient cleanup eventually had to wait for a major version and a migration guide. Version 9 finally removed that method jungle and moved recipient construction into dedicated [`RecipientBuilder` and `RecipientsBuilder` APIs](/migration-notes-9.0.0.html#recipient-builders). The everyday `to(...)`, `cc(...)`, and `bcc(...)` shortcuts went away with the overloads.

<div class="journal-diagram-single-lane" style="max-width: 490px">

```mermaid
%%{init: {"block": {"padding": 8}, "fontSize": 18, "themeVariables": {"fontSize": "18px"}}}%%
block-beta
    columns 5
    overloads["Method overloads<br/>Before 2015"]:2 space
    emailBuilder["Fluent EmailBuilder<br/>2015 · Jared Stewart"]:2
    space:5
    recipientBuilders["Recipient builders<br/>9.0.0"]:2 space
    recipientMatrix["Recipient overloads<br/>to() · cc() · bcc()"]:2

    overloads --> emailBuilder
    emailBuilder --> recipientMatrix
    recipientMatrix --> recipientBuilders

    style overloads fill:#FFFFFF,stroke:#5B6872,color:#13212B,stroke-width:2px
    style emailBuilder fill:#E4F2F2,stroke:#087E8B,color:#13212B,stroke-width:2px
    style recipientMatrix fill:#FFF2D8,stroke:#E49A24,color:#13212B,stroke-width:2px
    style recipientBuilders fill:#E4F2F2,stroke:#087E8B,color:#13212B,stroke-width:2px
```

*As recipient options grew, so did the list of ways to add a recipient. Version 9 gave that work its own builders.*

</div>

## Some things never change

In 10.0.0, you [get your email builder from a `SimpleJavaMail` instance](/migration-notes-10.0.0.html#builder-entry). Once you have it, adding Alice can be as simple as `.to("Alice", "alice@example.com")` again. If Alice needs a certificate, there’s a recipient builder for that.

I can work through a bug report a lot faster now with AI. I still start with what the person was trying to do, and I still have to decide what the library should do about it. Sometimes I [say no](https://github.com/bbottema/simple-java-mail/issues/191#issuecomment-460758992), like when somebody wanted SJM to copy their sent mail into an IMAP folder. Twenty years in, I’m glad people take the time to tell me where they got stuck. Sometimes they even turn up with a patch.
