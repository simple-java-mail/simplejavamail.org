# Benchmarking Your SMTP Server — measured on 6 December 2026

With eight sends offered together, two different limits produced almost exactly **1.85 first-hop acceptances per second**. The client-limited run accepted all 40 measured sends. The relay-limited run accepted 10 and refused the other 30 connections. The throughput graph alone would have led to the same diagnosis for both.

![Accepted sends per second at each wave width, plus accepted and refused counts and total elapsed time across the five waves of eight in each run](evidence/2026-12-06/plateaus.png)

## What ran

One SJM process submitted to Postfix 3.11.8. A second Postfix 3.11.8 node delivered into a disposable Maildir. All three ran on one internal Docker bridge on the workstation, with zero published ports. The first relay had one explicit route to the sink. Its return mailbox collected the delivery failure report. Both SMTP hops used a private CA and verified server names. The submission hop also authenticated.

The SJM runtime came from the 10.0.0 development branch at `069290cb9c69b74f426d229072ac01ed2b850261`. Its Maven artifact version at this revision is 9.3.9. The focused reactor was built with JDK 17.0.20 using the workstation's shared Maven repository. The sending JVM was Temurin 17.0.21.1+2. Docker Engine 29.8.1 had 16 CPUs and 15.53 GiB available to its Linux VM, shared with the host's other work. [Environment and image IDs](evidence/2026-12-06/environment.json) · [JAR hashes](evidence/2026-12-06/jars.json) · [Postfix configuration](evidence/2026-12-06/postfix-config.txt)

## First inspect the connection and the message

The authenticated connection probe connected to `relay.bench.test:2525` and authenticated using LOGIN after STARTTLS. Before TLS, the relay advertised STARTTLS and SIZE 2097152. After TLS it advertised AUTH and REQUIRETLS. The probe recorded TLS 1.3, `TLS_AES_256_GCM_SHA384` and a successful connection with server identity checking enabled. This was its own dedicated connection. [Full probe and rehearsal output](evidence/2026-12-06/probe-and-rehearsal.txt)

Both emails used one envelope recipient, `bench@sink.bench.test`, and the return address `bench@relay.bench.test`. Full rehearsal produced **2,384 bytes** for the text message and **271,870 bytes** for the same text with a deterministic 192 KiB binary attachment. The runner froze each EML, varied only its fixed-width Message-ID, and used exact EML for the measured submissions. Every accepted send's provider-reported message size matched its workload's rehearsed size. [Captured workload EMLs](evidence/2026-12-06/workloads.zip) · [Runnable SJM client](lab/Benchmark.java)

## Connection reuse on the ordinary listener

Three measured blocks of 20 sequential small messages followed a four-message warm-up for each mode.

| Connection setup | Accepted | Distinct first-hop sessions carrying measured mail | Accepted/s | Successful send p95 |
| --- | ---: | ---: | ---: | ---: |
| Fresh authenticated STARTTLS connection for each email | 60/60 | 60 | 11.75 | 110.0 ms |
| One open connection per block of 20 | 60/60 | 3 | 49.77 | 21.8 ms |
| Warm SJM connection pool, maximum one | 60/60 | 1 | 60.35 | 21.2 ms |

The open-connection blocks include opening and closing their connection in wall time. Individual SJM send timings in that mode start inside the open scope. The pool carried its warmed connection across all three measured blocks. The physical session counts were reconstructed from Postfix's incoming connection, cleanup and Message-ID records.

## Two throughput plateaus

Both listeners delayed the end-of-DATA reply by one second to make the bottleneck observable. Both used fresh TLS connections, one recipient and the small workload. Each wave offered 1, 2, 4 or 8 asynchronous sends together and waited for their terminal outcomes. Each width had one warm-up wave and five measured waves. Retry and failover policies were left off.

| Eight sends per wave | Client limited to two workers | Relay limited to two simultaneous sessions |
| --- | ---: | ---: |
| SJM workers | 2 | 8 |
| Accepted / offered | 40 / 40 | 10 / 40 |
| Accepted/s | 1.842 | 1.846 |
| Successful send p95 | 4.343 s | 1.113 s |
| Successful scheduling p95 | 3.284 s | 0.168 ms |
| Failed send p95 | — | 2.653 ms |

In the first run the later jobs spent most of their time waiting to start. In the second, Postfix returned `421` at connection opening. SJM recorded connection setup failures before message submission. Looking only at the successful sends would make the second configuration appear much quicker. [SJM observations and matching relay log lines](evidence/2026-12-06/timing-examples.txt)

## Connection limits and a settings check

Separate listeners isolated the per-source-IP session count and connection-open rate. A Python SMTP client on the sink node used the same authenticated STARTTLS account for these connection-only probes.

- **Held sessions.** The control accepted four simultaneous authenticated sessions. The capped listener accepted two, returned `421 4.7.0` for the third and fourth, and accepted a replacement after one session closed.
- **Connection opens.** With one connection at a time, the control accepted all eight opens. On the listener configured for six opens per 60 seconds, attempts seven and eight received `421 4.7.0`. The next probe, 65.2 seconds after the last refusal, authenticated successfully. The client saw “too many connections” in both tests. The relay logged *concurrency limit exceeded* or *rate limit exceeded* and identified the listener. [Timestamped probe results](evidence/2026-12-06/connections.json)
- **Combined policy.** On a separate listener with both caps and the same one-second reply delay, one pooled connection with one worker accepted **18/18 at 0.985/s**, p95 **1.017 s**. Two pooled connections with two workers accepted **18/18 at 1.966/s**, p95 **1.023 s**. Each used its warmed sessions throughout three six-message blocks. For the illustrative budget of zero refusals and a 1.5 s successful-send p95, one is a conservative starting configuration and two is the higher tested setting for this workload. [Machine-readable profile](evidence/2026-12-06/profile.json)

## Encoded payload throughput

On the ordinary listener, two workers used a warm two-connection pool. Each size was offered at 8, 24 and 48 messages/s in three two-second windows per rate. Alternating the size order across repetitions reduced order bias. Both sizes sustained the highest paced rate. Three more blocks of 32 messages per size ran back-to-back with at most two sends in flight.

| Workload | Offered | Accepted/s | Accepted encoded MiB/s | Successful send p95 |
| --- | --- | ---: | ---: | ---: |
| Text, 2,384 B | 48/s | 47.98 | 0.109 | 19.6 ms |
| With attachment, 271,870 B | 48/s | 47.89 | 12.417 | 29.8 ms |
| Text, 2,384 B | Back-to-back | 115.99 | 0.264 | 22.6 ms |
| With attachment, 271,870 B | Back-to-back | 78.78 | 20.426 | 32.4 ms |

MiB/s counts accepted first-hop message bytes divided by elapsed time. The physical link capacity, hourly quotas and behavior with other accounts remain unknown. The observed speeds include the client, TLS transport, Postfix queue and shared Docker host. [All rates, sample counts and percentiles](evidence/2026-12-06/summary.csv)

## Onward TLS

The relay used an explicit static next hop, a private trusted CA, hostname verification and Postfix's `smtp_requiretls_policy=enforce`. The local sink's REQUIRETLS advertisement was switched off while keeping STARTTLS, its certificate and the route in place. The two REQUIRETLS emails used `withTlsRequiredForOnwardDelivery()`.

| Case | SJM at the submission hop | What happened next |
| --- | --- | --- |
| Both nodes advertised REQUIRETLS | `250`, `ACCEPTED`, REQUIRETLS issued | The sink saw `MAIL FROM ... REQUIRETLS` over verified TLS. The message reached its Maildir. |
| Sink stopped advertising REQUIRETLS | `250`, `ACCEPTED`, REQUIRETLS issued | TLS still verified. The relay returned a DSN with status **5.7.30**. The sink received no copy of that message. |
| Ordinary email on the same restricted route | `250`, `ACCEPTED`, REQUIRETLS flag false | Delivery succeeded over verified TLS. The sink's MAIL command carried no REQUIRETLS parameter. |
| A separate first-hop listener omitted REQUIRETLS | SJM reported `REJECTED` with a transport compatibility exception | SJM stopped before submitting the message. There was no relay queue ID. |

For the protected message that bounced, the SJM reply was `250 2.0.0 Ok: queued as 601A2E286`. The same relay queue ID later logged `tls=secure/!requiretls:none, dsn=5.7.30, status=bounced`. The report in the sender's mailbox contains the original Message-ID and the failed recipient. [Receipt and SMTP excerpts](evidence/2026-12-06/onward-tls.txt) · [Actual DSN](evidence/2026-12-06/tls-off-dsn.eml) · [Postfix REQUIRETLS behavior](https://www.postfix.org/REQUIRETLS_README.html) · [RFC 8689](https://datatracker.ietf.org/doc/html/rfc8689#section-4.2.1)

A fresh Docker project with newly generated certificates reproduced the four TLS controls. Its sink stored two messages and its return mailbox stored one report. [Four replay observations](evidence/2026-12-06/tls-control-replay.tsv)

## Evidence and interpretation

The run recorded **1,599 logical sends**, including warm-ups. Postfix accepted 1,550 at submission. The sink stored 1,549 unique messages and the return mailbox stored the one matching DSN. The other 49 sends ended before submission. The analyzer reconciles Message-IDs, first-hop sessions, receipt sizes, downstream delivery and failure evidence. It excludes warm-ups from performance statistics.

- [Every SJM outcome and phase timing, gzipped TSV](evidence/2026-12-06/sends.tsv.gz) and [wall time for every block](evidence/2026-12-06/blocks.tsv)
- [Complete submission relay log](evidence/2026-12-06/relay.log.gz) and [complete receiving relay log](evidence/2026-12-06/sink.log.gz), with UTC Docker timestamps
- [Mailbox ledger and message digests](evidence/2026-12-06/mailboxes.tsv.gz), [delivered protected email](evidence/2026-12-06/sink-m0701000001.eml) and [ordinary control](evidence/2026-12-06/sink-m0901000001.eml)
- [Debian packages](evidence/2026-12-06/debian-packages.tsv) and [analysis script](lab/analyze.py)

Rates divide total accepted messages by total measured wall time for a scenario. The runner built the Email objects before starting each timer. Wall time ended at submission completion. Mailbox reconciliation happened after both queues drained. Percentiles use nearest rank over measured per-send observations. Successful latency and failed latency have separate populations. Blank phase measurements mean unavailable. The workload and rate probes cover short local runs with deliberately chosen policies. They support a dated profile for this route.

## Reproduce

From the Java repository root, use JDK 17 and the normal shared Maven cache. The mail-only reactor produces the runtime classpath. Use a clean checkout of the recorded revision to repeat this snapshot. The experiment files live in the separate website checkout. The current example uses `mailer.sync().probe().withAuthentication().connection()`. For the recorded checkout, `prepare.py` compiles a scratch copy using its original authenticated probe call.

```powershell
$benchRoot = (Get-Location).Path
$benchLab = Join-Path $benchRoot 'simplejavamail.org/content-plan/benchmarking-your-smtp-server/lab'
$benchProject = 'sjm-journal-profile-' + [guid]::NewGuid().ToString('N').Substring(0,8)
$benchTemp = Join-Path ([IO.Path]::GetTempPath()) $benchProject
$benchSource = Join-Path $benchTemp 'source'
$benchRuntime = Join-Path $benchTemp 'runtime'
$benchEvidence = Join-Path $benchTemp 'evidence'
$benchRevision = '069290cb9c69b74f426d229072ac01ed2b850261'
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path $benchTemp | Out-Null
git -c core.longpaths=true worktree add --detach $benchSource $benchRevision
Push-Location $benchSource
try {
    mvn -B -pl modules/simple-java-mail -am package dependency:build-classpath '-Dmaven.test.skip=true' '-Dlicense.skip=true' '-Djacoco.skip=true' '-Dmaven.javadoc.skip=true' '-Dspotbugs.skip=true' '-Dmdep.outputFile=target/benchmark-runtime-cp.txt' '-DincludeScope=runtime'
} finally { Pop-Location }
docker build -t sjm-journal-postfix:3.11.8 $benchLab
python "$benchLab/prepare.py" $benchSource $benchRuntime
python "$benchLab/run_lab.py" all $benchRuntime $benchProject --destination $benchEvidence --revision $benchRevision
python "$benchLab/analyze.py" $benchEvidence
```

Preparation uses Python 3.11+ and the JDK at `JAVA_HOME`. Docker image and package downloads happen during setup. The benchmark services then use only the private network. The runner tears down its Compose project and exports the evidence to the requested directory. The disposable runtime holds the test keys and copied JARs. The recorded Postfix image is cached locally as `sjm-journal-postfix:3.11.8`; rebuilding after Debian testing advances may require a dated Debian mirror for the recorded packages. To redraw the chart, run `python lab/plot.py <evidence-directory>` with matplotlib 3.10.8.
