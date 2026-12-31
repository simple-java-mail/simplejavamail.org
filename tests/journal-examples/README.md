# Journal application examples

All three dispatchers use one outcome to settle a claim. The checks keep SMTP acceptance available when optional diagnostics are absent and when cleanup fails. The Staple & Sons check also rejects the storage task and verifies that the warning leaves the original storage stage exceptional and the claim unfinished.

## Staple & Sons

Several invoices share the same subject and recipient. The test uses the job ID and claim token to locate the archived Message-ID even when a result worker rejects a write.

Compile the downloadable [MailDispatcher.java](../../src/assets/journal/articles/staple-and-sons/examples/MailDispatcher.java) with `MailDispatcherTest.java` against the matching Simple Java Mail classes and dependencies. Include `modules/simple-java-mail/target/test-classes` for the local SMTP fixture and AssertJ for its checks. The test holds both send workers, verifies that only 22 of 100 jobs leave the outbox, then releases the workers and checks every attempt. It distinguishes a confirmed loopback submission from a logging-only run and an opaque `CustomMailer` handoff.

The dispatcher must pick up work committed during startup. An invoice accepted by SMTP keeps its receipt if the status update fails. A lost acknowledgement after a committed update leaves the invoice submitted. The checks also cover result writes on a storage worker, storage rejection without a fallback write, failed ID generation, archive and submission failures, stale claims and shutdown.

```powershell
$exampleClasses = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('staple-example-' + [Guid]::NewGuid().ToString('N')))
javac -proc:none --release 11 -cp $exampleClasspath -d $exampleClasses.FullName `
  src/assets/journal/articles/staple-and-sons/examples/MailDispatcher.java `
  tests/journal-examples/MailDispatcherTest.java
if ($LASTEXITCODE -ne 0) { throw 'Compilation failed' }
java -cp "$($exampleClasses.FullName);$exampleClasspath" MailDispatcherTest
```

## Polar Meridian and RelayDesk

`PolarMeridianDispatcherTest.java` runs without sending email. It uses real offline MIME/S/MIME preparation, fake submission calls, and an isolated in-memory H2 database. The H2 check exercises JDBC transactions and concurrent connections; it is not a PostgreSQL integration or throughput test.

Use JDK 11 or newer, the matching Simple Java Mail development classes and their dependencies, plus H2 (validated with 2.1.214). The examples live in the website, outside the Java library's reactor. The dispatcher checks all three recipient rejection choices and restores an exact Email with the archived delivery envelope. Only a genuine admission rejection for the current attempt refunds quota. A nested rejection, failed ID generation, a rejected task, a failed database write, a lost commit acknowledgement and a cleanup failure after acceptance exercise the recovery paths.

From the website directory, supply the development/test dependency classpath and a disposable output directory:

```powershell
$exampleClasses = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('polar-example-' + [Guid]::NewGuid().ToString('N')))
# Set $exampleClasspath to the development classes/dependencies, including H2.
javac -proc:none --release 11 -cp $exampleClasspath -d $exampleClasses.FullName `
  src/assets/journal/articles/polar-meridian/examples/PolarMeridianDispatcher.java `
  src/assets/journal/articles/polar-meridian/examples/PolarMeridianMailers.java `
  src/assets/journal/articles/polar-meridian/examples/OrderConfirmationComposer.java `
  src/assets/journal/articles/polar-meridian/examples/JdbcDispatchLimits.java `
  tests/journal-examples/PolarMeridianDispatcherTest.java
if ($LASTEXITCODE -ne 0) { throw 'Compilation failed' }
java -cp "$($exampleClasses.FullName);$exampleClasspath" PolarMeridianDispatcherTest `
  src/assets/journal/articles/polar-meridian/examples/dispatch-limits.sql `
  ../modules/simple-java-mail/src/test/resources
```

The bulk checks reserve only after the dispatcher knows the Mailer. A full queue skips rehearsal, quota and storage. An exhausted shared quota returns the place. A successful submission uses the reservation once. The urgent and routine checks keep the post-archive rejection and refund path.

The tests cover the concrete order-confirmation composer, permission/certificate/final-message failures, quota deferral, full queues, attempt identity, actual-envelope counts, selective retention, archived/submission byte identity, S/MIME decryption/signature integrity, DSN/REQUIRETLS preservation, Bcc/header safety, confirmed/partial/unknown outcomes, failed archive insertion, rejected callbacks, failed request updates, rate and rolling-day accounting, unfinished charges, sending quota group isolation and competing JDBC connections. The H2 fixture uses the same outbox and quota schema as the runnable example. It checks a deferred statement across two owners with a controlled clock. The [PostgreSQL regressions](../../../tools/integration-patterns/polar-meridian/README.md#restart-one-instance-while-the-other-is-sending) also exercise real row locks, the daily remainder and the bounded priority of a slow worker.

`PolarMeridianMailersTest.java` exercises the new configuration helper and uses the Java checkout's existing public `testutil.smtp` fixtures. Add `modules/simple-java-mail/target/test-classes` to the classpath, compile it with `PolarMeridianMailers.java`, then run `PolarMeridianMailersTest`. It checks factory locks, absent/zero timing samples, a failed primary greeting, backup submission with identical retained bytes, return to the primary and no replay after a lost final reply. All sockets bind to loopback and use fixture plain SMTP; this does not validate production TLS or send external mail.

`RelayDeskMailExamplesTest.java` exercises the shared dispatch helper with a logging-only Mailer. It checks empty reads, wake-up and release after a failed preparation. It also verifies that a separate storage worker records the right job after the observer executor rejects a notification, holds after failed ID generation or a failed write, and an untouched claim if the storage executor rejects its task. The [RelayDesk Docker scenario](../../../tools/integration-patterns/relaydesk/README.md) covers the pool condition with two local SMTP servers and PostgreSQL.

The same Java test covers tenant-scoped key selection (including configured and hidden recipients), missing-key holds, real offline OpenPGP signing/encryption/decryption, recipient-level retry feedback, optional size facts and the authenticated-probe call. It rejects a different return address, missing or reordered mailboxes and a refused warehouse copy. It also checks that the operator summary omits addresses and raw replies. Its source/compile instructions are in the [RelayDesk README](../../src/assets/journal/articles/relaydesk/examples/README.md). Synthetic receipt/probe checks use public test materials. The Java library's protocol tests cover SMTP wire behavior separately.
