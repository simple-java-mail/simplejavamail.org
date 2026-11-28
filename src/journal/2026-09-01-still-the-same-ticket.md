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
banner-type: note
banner-header: "AI-Assisted"
banner-body: "This article is from a set of three that emerged from a deep AI-assisted archaeology dig. Due to the long history and sheer number of references unearthed, this article was also streamlined using AI and wouldn't have been possible otherwise."
mermaid: true
---

I had made a reusable mailer that couldn't be reused.

It could leak content from the previous email into the next one, which a user discovered less than two months after I published the library. Whoops!

## It all started with a ticket

Telling the [origin story](/journal/simple-java-mails-origin-story.html) was one thing. There was a ticket, a MIME-shaped problem and eventually a utility class that solved it. The early issue threads tell the next part of the story, when other people started using the code.

I should get one technicality out of the way first: Simple Java Mail has not exactly been public for twenty years. I am counting from that first ticket at the insurance company in 2006, before the code had a name or a repository. _Vesijama_ first appeared on Google Code in 2009 and became Simple Java Mail in 2011. These are the major turns of the early days.

| When | What changed |
| --- | --- |
| 2006 | An email-rendering bug produced the utility class that became the foundation of the library. |
| 26 April 2009 | I made the code public as Vesijama in the [first Google Code commit](https://github.com/bbottema/simple-java-mail/commit/4d5bf205a1a5193d4ea1d655f98e875f0b026e7f). |
| March–August 2011 | Vesijama became Simple Java Mail, gained SSL and TLS support and was prepared for Maven Central. |
| 2015 | The project moved from Google Code to GitHub and received a contributed fluent `EmailBuilder` API. |

*Early development*

That table makes the path look much straighter than it was. There were [quiet years](/journal/the-library-i-keep-coming-back-to.html) and bursts when I put out several releases in a few days. And then there were instances where I went back and cleaned up some API after a user showed me what I'd got wrong.

## Then other people tried to use it

The first two issue reports came within two months after the initial upload. One was a null pointer when no HTML body was supplied. The reporter not only found it, but [returned with the exact patch](/sources/google-code/vesijama/issue-1.html#comment-1) twenty-five minutes later. Basic stuff, stuff you normally catch with JUnit. I had much to learn.

The other was the more serious reusable-mailer bug, for which the report correctly called out the ["severe security and performance implications"](/sources/google-code/vesijama/issue-2.html#comment-0). The fix was to create a fresh MIME wrapper for every email rather than reusing it. This is painful to read back, now, fourteen years later.

It became a familiar pattern: I would implement what looked complete, and actual usage would reveal the missing half. Users corrected the brackets around a [`Content-ID`](/sources/google-code/vesijama/issue-5.html#comment-0), found that JavaMail's default charset could quietly turn text into US-ASCII instead of [UTF-8](/sources/google-code/vesijama/issue-7.html#comment-2), and discovered that a port stopped working when I passed JavaMail an `Integer` while its properties expected a [string](/sources/google-code/vesijama/issue-8.html#comment-0). That last one had even worked in my tests.

Sometimes I misunderstood what people needed. When somebody asked for a reply-to address, I initially thought the sender address already covered it. He explained the perfectly ordinary case of an automated bounce address and a human reply address. Halfway through the discussion I realised that my own Gmail and domain setup worked exactly that way. I wrote back, [“Ahh, I understand now”](/sources/google-code/simple-java-mail/issue-1.html#comment-3). I had much to learn.

The most useful reports were often the ones that made an inconsistency impossible to defend. In 2012 a user pointed out that `Email.getRecipients()` returned a `Recipient` type that was private. I first answered as if `Recipient` were some internal JavaMail detail. It was my own class.

[![Captain confidently points to JavaMail, then clutches his marker with buckled knees after finding Recipient in his own Simple Java Mail code.](/assets/journal/articles/still-the-same-ticket/captain-confidently-wrong.png)](/assets/journal/articles/still-the-same-ticket/captain-confidently-wrong.png)

As he dryly noted, [calling the method would not even compile](/sources/google-code/simple-java-mail/issue-4.html#comment-4). `Recipient` became public in 2.1. I physically cringe, reading this back. I still had so much to learn.

## The first API was the filename

Not all feedback was technical. Vesijama stood for **Ve**ry **Si**mple **Ja**va **Ma**il, which I considered clever right up to the point where other people had to say it out loud.

<div class="journal-issue-quote journal-issue-quote--message">

> Works flawlessly for me; thanks for a very useful library.
>
> […] there is no way I’m installing a file on my client’s computer with a name like “vesijama” :)

[10 August 2010, canistel’s blog comment](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-1305)

</div>

I agreed and In March 2011 I finally [announced the less inventive name](/sources/project-nibble/vesijama-renamed-to-simple-java-mail.html).

## A request I put off for six years

In 2010 somebody asked Vesijama to support proxies and I admitted that I was [intimidated by the added complexity](/sources/google-code/vesijama/issue-3.html#comment-6). I did not have the spare time to figure it out and invited patches. Six years later JavaMail still supported only anonymous SOCKS proxies, so for [issue #38](https://github.com/bbottema/simple-java-mail/issues/38) I reduced `sockslib` to the bare minimum needed to run a small authenticated bridge beside the mailer. What had felt too peripheral in 2010 had become part of making SMTP usable in a real network. Now, ten years later still, it's getting [another overhaul](https://github.com/bbottema/simple-java-mail/issues/922).

## Someone sent me a builder

2015 was a pivotal year: Jared Stewart contributed a [fluent interface for building emails](https://github.com/bbottema/simple-java-mail/pull/12). A builder feels inevitable when looking at the API today, but it changed the library's direction. The original API was mostly a friendlier way to operate JavaMail, but it had become a nightmare to maintain; every new option multiplied the Cartesian product of methods. A builder on the other hand could describe an email in the language of an application, offer only compatible choices and use single-purpose methods without losing flexibility. Once that became the public API, every new capability had to answer two questions: how should a user express this, and how much should Simple Java Mail handle for them? After that, it was [builders all the way down](/email-composition.html#section-builder-api).

I liked getting rid of methods. A couple of years later, I got a little too enthusiastic about it.

### The overloads came back

There have been plenty of times when I mistook a cleaner implementation for a better public API. In 2017 I streamlined the recipient methods and broke backwards compatibility. One patch later I [put the old API back](https://github.com/bbottema/simple-java-mail/issues/101) as deprecated. When I rewrote the release history years later, the most accurate summary I could add was ["sorry for removing it abruptly"](https://github.com/bbottema/simple-java-mail/commit/7fcca4bc473fa02d8a75916ef1f398c5b4cebe81). The larger recipient cleanup eventually had to wait for a major version and a migration guide.

The overloads eventually came back, this time inside the builder. Recipient options kept growing, and each one brought another set of `to()`, `cc()` and `bcc()` convenience methods. Defaults could come from global configuration, a `Mailer`, an `Email` or a builder call. The most recent recipient-level addition was the S/MIME certificate, and by then the overloads had become a Cartesian product of sorts. Version 9 finally removed that method jungle and moved recipient construction into dedicated [`RecipientBuilder` and `RecipientsBuilder` APIs](/migration-notes-9.0.0.html#recipient-builders).

```mermaid
block-beta
    columns 4
    overloads["pre-2015 API<br/>more options, more method combinations"]
    emailBuilder["EmailBuilder<br/>fluent API · 2015<br/>Jared Stewart · PR #12"]
    recipientMatrix["The Cartesian product returned<br/>EmailBuilder.to() · .cc() · .bcc()<br/>× every recipient option<br/>latest: S/MIME certificate"]
    recipientBuilders["RecipientBuilder + RecipientsBuilder<br/>recipient logic split out · 9.0.0"]

    overloads --> emailBuilder
    emailBuilder --> recipientMatrix
    recipientMatrix --> recipientBuilders

    style overloads fill:#FFFFFF,stroke:#5B6872,color:#13212B,stroke-width:2px
    style emailBuilder fill:#E4F2F2,stroke:#087E8B,color:#13212B,stroke-width:2px
    style recipientMatrix fill:#FFF2D8,stroke:#E49A24,color:#13212B,stroke-width:2px
    style recipientBuilders fill:#E4F2F2,stroke:#087E8B,color:#13212B,stroke-width:2px
```

## Some things never change

In 2017, I got a tidier API and some of my users got a broken build. Putting the old methods back fixed the immediate problem. It also made me think about what a good API change looks like to the person doing the upgrade.

In 10.0.0, I'm asking callers to change where they get their builders. The old static calls give way to a `SimpleJavaMail` instance so the builders use the configuration for that application. This time, the [migration notes](/migration-notes-10.0.0.html#builder-entry) show the old calls and what to replace them with. Getting people to the new API is part of making the change.

A lot has changed in twenty years. I still find out where I've got it wrong when somebody tries to do something with the library that I hadn't considered. Sometimes they even turn up with a patch.
