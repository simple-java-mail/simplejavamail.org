---
title: "The Early Days of Simple Java Mail"
description: "Vesijama’s first users sent a patch, renamed the JAR, gave it its fluent builder philosophy roots and waited thirteen months for a Maven release I’d said would take a couple of days. They shaped the early library almost as much as I did."
date: "2026-09-01"
category: "Project history"
series:
  title: "Twenty Years of Simple Java Mail"
  part: 1
  total: 3
typora-root-url: ..
typora-copy-images-to: ../assets/journal/articles/the-early-days-of-simple-java-mail
mermaid: true
---

**`2009.04.27`**

*“Vesijama [went up on Google Code](https://github.com/bbottema/simple-java-mail/commit/4d5bf205a1a5193d4ea1d655f98e875f0b026e7f) yesterday, Ant build and all. Today I posted an example with HTML, an embedded image and an attachment called `dresscode`.”*

<div class="journal-issue-quote journal-issue-quote--message journal-issue-quote--reply">

<figure>


> Anyway, the library suited me and now it’s yours too. Enjoy.

<figcaption>- Benny Bottema</figcaption>

</figure>

[27 April 2009 · Project Nibble](/sources/project-nibble/vesijama-very-simple-java-mail.html)

</div>

Three years earlier, it was a utility class I’d written to get [an insurance company’s email](/journal/simple-java-mails-origin-story.html) to render properly.

## I thought Google Code would email me

My first bug report came in on 3 June 2009. All the user wanted to send was plain text, and my `Mailer` threw a null pointer exception when they left out the HTML. Twenty-five minutes later they [posted the code change that fixed it](/sources/google-code/vesijama/issue-1.html#comment-1). Basic stuff, stuff you normally catch with JUnit.

A week later the same person was back. This time they'd used their patched copy to send several messages through the same mailer.

<div class="journal-issue-quote journal-issue-quote--message">

<figure>

> […] *all* email messages contain the same body content -- the body content of the first email message sent […]

<figcaption>- jim.newsham</figcaption>

</figure>

[10 June 2009 · Google Code](/sources/google-code/vesijama/issue-2.html#comment-0)

</div>

I had made a reusable mailer that couldn't be reused. It needed a fresh MIME wrapper for every email. I finally [thanked jim.newsham for both reports](/sources/google-code/vesijama/issue-2.html#comment-1) on 23 June. I’d been expecting an email from Google Code that never came.

Other people found me through my blog. Rich wanted help with an embedded image and asked where the mailing list or support forum was. I [gave him my email address and asked him to send me a sample](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-764). Judging by the next few years of comments, my blog turned out to double as an issue tracker just fine.

## It’ll take a couple of days

<div class="journal-issue-quote journal-issue-quote--message">

<figure>

<div class="journal-thread-badge">Maven?</div>

> Ever thought about posting your excellent library to a maven repository? Thanks for it!

<figcaption>- Davin</figcaption>

</figure>

[14 July 2010, 06:24 · Project Nibble](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-1221)

</div>

<div class="journal-issue-quote journal-issue-quote--message journal-issue-quote--reply">

<figure>

> It’ll take a couple of days to get it done.

<figcaption>- Benny Bottema</figcaption>

</figure>

[14 July 2010, 11:28 · Project Nibble](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-1222)

</div>

Yeah right.

By [14:53 that afternoon](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-1223) it was clear to me I was in over my head. I knew my way around Maven, even though I still built Vesijama with Ant. What I hadn’t figured out was how to get a release through OSS Sonatype. Those few days lasted long enough for the project to change its name.

Yeah, _Vesijama_ wasn't going to stick.

### The first API was the filename

Vesijama stood for **Ve**ry **Si**mple **Ja**va **Ma**il, which I considered clever right up to the point where other people had to say it out loud. In August, a reader told me he'd already renamed the JAR.

<div class="journal-issue-quote journal-issue-quote--message">

<figure>

> Works flawlessly for me; thanks for a very useful library.
>
> […] there is no way I’m installing a file on my client’s computer with a name like “vesijama” :)

<figcaption>- canistel</figcaption>

</figure>

[10 August 2010 · Project Nibble](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-1305)

</div>

Five months later, the Maven question was back on the initial Vesijama launch post.

<div class="journal-issue-quote journal-issue-quote--message">

<figure>

<div class="journal-thread-badge">Maven??</div>

> Is this available on Maven?

<figcaption>- Vick</figcaption>

</figure>

[14 January 2011 · Project Nibble](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-1614)

</div>

When I [announced the less inventive name](/sources/project-nibble/vesijama-renamed-to-simple-java-mail.html) of _Simple Java Mail_ in March 2011, the first comment was about Maven Central.

<div class="journal-issue-quote journal-issue-quote--message">

<figure>

<div class="journal-thread-badge">Maven?!</div>

> Hey, do you think you’ll be pushing this to the central Maven repo?

<figcaption>- Dave</figcaption>

</figure>

[21 March 2011 · Project Nibble](/sources/project-nibble/vesijama-renamed-to-simple-java-mail.html#comment-1673)

</div>

<div class="journal-issue-quote journal-issue-quote--message journal-issue-quote--reply">

<figure>

> If you tell me how, I will. That Nexus Sonatype drives me crazy (but I admit that was some time ago).

<figcaption>- Benny Bottema</figcaption>

</figure>

[21 March 2011 · Project Nibble](/sources/project-nibble/vesijama-renamed-to-simple-java-mail.html#comment-1674)

</div>

While I was still figuring out Sonatype, people already had plans for the library that went well beyond my early blog example.

- **Lucas McCallister** wanted to try the library in *Vidarr*, his Max 5 project. If it worked, could he [bundle it with Vidarr](/sources/project-nibble/vesijama-renamed-to-simple-java-mail.html#comment-2221)? I told him to go ahead and include a link.
- **Tom Vicker** worked on software that went out to more than 200 clients. Could a customer [use TLS if their SMTP server didn’t require a password](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-3067)? I explored what happens when each customer has their own SMTP setup in [Everybody Brought Their Own Mail Server](/case-studies/relaydesk.html#centralized-support-decentralized-mail-servers).

### What it took to publish a 20 KB JAR

My release machine was my laptop. To publish one JAR, I had to [set up Maven to sign four files with GPG](https://github.com/bbottema/simple-java-mail/blob/c9af3aa03a5df3b75de8a8d4c9f38b3d606301ef/pom.xml#L67): the JAR itself, the sources, the Javadoc and the POM. I put my public key on [a keyserver](https://www.sonatype.com/blog/2010/01/how-to-generate-pgp-signatures-with-maven) so Sonatype could check the signatures. All this for a JAR that still weighs in at [19,945 bytes](https://repo.maven.apache.org/maven2/org/codemonkey/simplejavamail/simple-java-mail/1.9.1/).

<div class="journal-diagram-single-lane" style="max-width: 370px" role="group" aria-label="Publishing Simple Java Mail in 2011" aria-description="I registered my public key with a keyserver once. Maven on my laptop sent signed artifacts to Sonatype staging. The keyserver supplied the key for checking the signatures before the release synced to Maven Central.">

```mermaid
%%{init: {"block": {"padding": 7}, "fontSize": 16, "themeVariables": {"fontSize": "16px"}}}%%
block-beta
    columns 3
    laptop["My laptop<br/>Signed files"] space keys["Keyserver<br/>Public key"]
    space:3
    staging["Sonatype<br/>staging"] space central["Maven<br/>Central"]
    laptop -- "one-time<br/> registration" --> keys
    laptop --> staging
    keys -.-> staging
    staging --> central
```

*In 2011 I finally worked out integration with Maven Central*

</div>

I’d published 1.9 incorrectly, so the version that went into people’s POMs was 1.9.1. It had the same mail code as 1.9, including the `Reply-To` support a user had [explained to me on Google Code](/sources/google-code/simple-java-mail/issue-1.html#comment-3).

<div class="journal-commit">

<time datetime="2011-08-08">8 August 2011</time> · [`c9af3aa03`](https://github.com/bbottema/simple-java-mail/commit/c9af3aa03a5df3b75de8a8d4c9f38b3d606301ef) · Benny Bottema

**Updated Simple Java Mail v1.9 with Maven support (library hasn't changed), from trunk rev. 142**

[1.9.1 release notes](https://github.com/bbottema/simple-java-mail/blob/c9af3aa03a5df3b75de8a8d4c9f38b3d606301ef/RELEASE.txt)

</div>

On 13 August 2011 I [posted the release announcement](/sources/project-nibble/simple-java-mail-1-9-is-now-available-in-maven-central.html), then went back through the comments with an answer for [Davin](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-3141), [Vick](/sources/project-nibble/vesijama-very-simple-java-mail.html#comment-3142) and Dave. It had taken thirteen months.

<div class="journal-issue-quote journal-issue-quote--message journal-issue-quote--reply">

<figure>

<div class="journal-thread-badge journal-thread-badge--resolved">Maven! 👍</div>

> Yes, it’s in there now!

<figcaption>- Benny Bottema</figcaption>

</figure>

[13 August 2011 · Reply to Dave on Project Nibble](https://web.archive.org/web/20131008183753/http://blog.projectnibble.org/2011/03/18/vesijama-renamed-to-simple-java-mail/#comment-3140)

</div>

And there it was, all five lines of it:

```xml code-compact
<dependency>
    <groupId>org.codemonkey.simplejavamail</groupId>
    <artifactId>simple-java-mail</artifactId>
    <version>1.9.1</version>
</dependency>
```

*The first of [many releases](https://github.com/bbottema/simple-java-mail/blob/master/RELEASE_HISTORY.md) on Maven Central.*

## My answers needed work too

In 2012 a user wanted to [log each recipient's name and address](/sources/google-code/simple-java-mail/issue-4.html#comment-3) before sending an email. There was a public `Email.getRecipients()` method, but the `Recipient` type it returned wasn't public. I first answered as if `Recipient` were some internal JavaMail detail. It was my own class.

[![Captain confidently points to JavaMail, then clutches his marker with buckled knees after finding Recipient in his own Simple Java Mail code.](/assets/journal/articles/the-early-days-of-simple-java-mail/captain-confidently-wrong.jpg)](/assets/journal/articles/the-early-days-of-simple-java-mail/captain-confidently-wrong.jpg)

I had to admit that [calling the method would not even compile](/sources/google-code/simple-java-mail/issue-4.html#comment-4). `Recipient` became public in 2.1.

## Someone sent me a builder

After a few [quiet years](/journal/the-library-i-keep-coming-back-to.html), Jared Stewart sent me [a different way to build an email](https://github.com/bbottema/simple-java-mail/pull/12).

<div class="journal-commit">

<time datetime="2015-04-28">28 April 2015</time> · [`3290baac7`](https://github.com/bbottema/simple-java-mail/commit/3290baac7dd11622ea5b224e9778e826c918104f) · Jared Stewart

**Added fluent interface for building Emails.**

</div>

The builder gave each new option a method of its own instead of another overload. I liked getting rid of methods so much that two years later I went a little too far.

In 2017 I removed an `addRecipient(...)` call without deprecating it first. A user [asked for time to migrate](https://github.com/bbottema/simple-java-mail/issues/101), and one patch later I [put it back](https://github.com/bbottema/simple-java-mail/commit/6285abee5f5d7b825feea25afbeca9d43104aebf). I’d been too thorough. The less common combinations could go through a builder without making everyone else take the long way just to add Alice.

## Getting releases off my laptop

By 2019 I was still releasing from my laptop, but now I had several modules to build and sign every time. I’d used Jenkins and Bamboo at work for years, so for my own open-source project I wanted to try something different: [CircleCI](https://github.com/bbottema/simple-java-mail/commit/4351b0409760c98e3edc9061a906554d57eb2962).

I wanted to keep one decision for myself. Once the tests passed, I’d choose **patch**, **minor** or **major**. CircleCI could take it from there.

[![Original CircleCI release workflow: the successful build branches into major, minor, and patch approvals, with the patch release approved and deployed.](/assets/journal/articles/the-early-days-of-simple-java-mail/release-workflow.png)](/assets/journal/articles/the-early-days-of-simple-java-mail/release-workflow.png)

*A patch release approved in the original CircleCI workflow.*

1. Set the version and build the JARs.
2. Sign the files, upload them to Sonatype and release the staging repository.
3. Commit the updated POM and push the commit and tag back to GitHub.

I made a [small project people could try](https://github.com/bbottema/auto-deploy-test/tree/circleci-deploy-final-without-orb) and wrote up the whole thing on my blog in [Automating your Github library releases to Maven Central](https://web.archive.org/web/20191213071130/http://www.bennybottema.com/2019/02/20/automating-your-github-library-releases-to-maven-central/). The post saved me from explaining the setup from scratch every time someone asked, and I kept pulling it up whenever I needed a reminder myself.

I packaged the release jobs and commands as a [CircleCI Orb](https://github.com/bbottema-circleci/circleci-orbs) so other projects could reuse them. That November Sonatype announced a Maven Release Orb of its own. The announcement made my day.

<div class="journal-issue-quote">

<figure>

> We would like to thank Benny Bottema, the author of the [github-maven-deploy](https://circleci.com/developer/orbs/orb/github-maven-deploy/github-maven-deploy) Orb, for providing the technical foundation and inspiration for this project.

<figcaption>- Sonatype</figcaption>

</figure>

[27 November 2019 · Maven Central news](https://central.sonatype.org/news/20191127_maven_release_orb/)

</div>

<figure class="journal-email journal-captioned">
  <div class="journal-email-window">
    <header class="journal-email-title">
      <strong>Sent by CV Contact Form</strong>
    </header>
    <dl class="journal-email-headers">
      <dt>From</dt><dd><strong>Jeffry Hesse</strong> <span>• j••••e@sonatype.com</span></dd>
      <dt>To</dt><dd>benny@bennybottema.com</dd>
      <dt>Received</dt><dd><time datetime="2019-11-26T19:29:41+01:00">Nov 26, 2019, 19:29</time></dd>
    </dl>
    <blockquote class="journal-email-body">
      <p>Hi Benny!</p>
      <p>Dan did some work to build on what you did with your orb (which we used quite a bit!), we dropped a blog post about the work Dan did here: <a href="https://web.archive.org/web/20191213044259/https://blog.sonatype.com/circleci-maven-release-orb" aria-label="Archived copy of Dan Rollo’s Sonatype post">https://blog.sonatype.com/circleci-maven-release-orb</a> . We made sure to thank you and hopefully credit you for providing the base for the work we did, Open Source rocks and you are awesome.</p>
      <p>Cheers,<br>Jeffry</p>
    </blockquote>
  </div>
  <figcaption>Jeffry Hesse’s email about <a href="https://web.archive.org/web/20191213044259/https://blog.sonatype.com/circleci-maven-release-orb">Dan Rollo’s Sonatype post</a>.</figcaption>
</figure>

How cool is that?!

The CircleCI folks gave me a shout-out too and even sent me a T-shirt. Davin had only asked for [a dependency](/download.html#dependency).

[![Front and back of the black CircleCI T-shirt, with the CircleCI emblem on the front and wordmark on the back.](/assets/journal/articles/the-early-days-of-simple-java-mail/circleci-t-shirt.jpg)](/assets/journal/articles/the-early-days-of-simple-java-mail/circleci-t-shirt.jpg)

*A fun little memento from 2019 I keep around.*

## I don’t always say yes

When [someone asked for proxy support](/sources/google-code/vesijama/issue-3.html#comment-6), I said *not now*. I ended up [adding SOCKS support myself](https://github.com/bbottema/simple-java-mail/issues/38) years later. In 10.0.0 I [replaced the local bridge](https://github.com/bbottema/simple-java-mail/issues/922) so Simple Java Mail connects directly to the authenticated SOCKS proxy. Copying sent mail into an IMAP folder got a [*no*](https://github.com/bbottema/simple-java-mail/issues/191#issuecomment-460758992). That was the application’s job.

Twenty years in, I’m glad people take the time to tell me where they got stuck. Sometimes they even turn up with a patch.
