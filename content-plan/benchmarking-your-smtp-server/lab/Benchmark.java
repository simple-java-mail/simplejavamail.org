import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.simplejavamail.api.SimpleJavaMail;
import org.simplejavamail.api.email.*;
import org.simplejavamail.api.email.config.SmtpDeliveryOptions;
import org.simplejavamail.api.mailer.*;
import org.simplejavamail.api.mailer.config.*;
import org.simplejavamail.config.ConfigLoader;

/** Bounded, synthetic sends between the two private Docker nodes in compose.yaml. */
public class Benchmark {
    static final Path OUT = Path.of("/out");
    static final String FROM = "bench@relay.bench.test", TO = "bench@sink.bench.test";
    static final String TEMPLATE_ID = "<m0000000000@bench.test>";
    static final SimpleJavaMail MAIL = SimpleJavaMail.withConfig(ConfigLoader.builder().load());
    static final List<MailSendOutcome> outcomes = Collections.synchronizedList(new ArrayList<>());
    static final Map<String, String> templates = new HashMap<>();
    static int sequence;

    static Mailer mailer(int port, int workers, boolean pool) {
        var builder = MAIL.mailerBuilder()
            .withSMTPServer("relay.bench.test", port, "bench", "fixture-only")
            .withTransportStrategy(TransportStrategy.SMTP_TLS)
            .withTlsConfig(TlsConfig.builder().verifyingServerIdentity(true).build())
            .withConnectionConfig(ConnectionConfig.builder().withSessionTimeout(Duration.ofSeconds(8)).build())
            .withAsyncExecutionConfig(AsyncExecutionConfig.builder().withThreadPoolSize(workers).build())
            .withSendHandlers(MailSendHandlers.builder().withResultObserver(outcomes::add).build());
        if (pool) builder.withConnectionPoolConfig(ConnectionPoolConfig.builder()
            .withCoreSize(0).withMaxSize(workers).withClaimTimeout(Duration.ofSeconds(8)).build());
        return builder.buildMailer();
    }

    static Email exact(String eml, String id, boolean requireTls) {
        var builder = MAIL.emailBuilder().startingFromExactEml(eml.replace(TEMPLATE_ID, id).getBytes(StandardCharsets.ISO_8859_1))
            .withEnvelopeSender(FROM).withEnvelopeRecipients(TO);
        if (requireTls) builder.withSmtpDeliveryOptions(SmtpDeliveryOptions.builder().withTlsRequiredForOnwardDelivery().build());
        return builder.buildEmail();
    }

    static void prepareMessages() throws Exception {
        try (Mailer relay = mailer(2525, 1, false); var report = writer("probe-and-rehearsal.txt")) {
            var probe = relay.sync().probe().withAuthentication().connection();
            report.println(probe);
            if (!probe.isSuccessful() || !probe.isTlsActive() || !probe.isAuthenticated()) throw new IOException(probe.toString());
            for (String size : List.of("small", "large")) {
                var composed = MAIL.emailBuilder().startingBlank().from(FROM).to(TO).withSubject("Journal fixture")
                    .fixingMessageId(TEMPLATE_ID).fixingSentDate(Instant.parse("2026-12-06T12:00:00Z"))
                    .withPlainText(("0123456789abcdef".repeat(4) + "\r\n").repeat(32));
                if (size.equals("large")) {
                    byte[] attachment = new byte[192 * 1024];
                    new Random(980).nextBytes(attachment);
                    composed.withAttachment("sample.bin", attachment, "application/octet-stream");
                }
                byte[] bytes = relay.rehearse(composed.buildEmail()).getEmlBytes();
                String template = new String(bytes, StandardCharsets.ISO_8859_1);
                if (template.indexOf(TEMPLATE_ID) < 0 || template.indexOf(TEMPLATE_ID) != template.lastIndexOf(TEMPLATE_ID))
                    throw new IOException("Expected one fixed-width message identifier");
                MailRehearsal rehearsal = relay.rehearse(exact(template, TEMPLATE_ID, false));
                if (!Arrays.equals(bytes, rehearsal.getEmlBytes())) throw new IOException("Exact EML changed in rehearsal");
                Files.write(OUT.resolve(size + ".eml"), bytes);
                report.printf("%n%s workload%nfull=%s%nenvelopeFrom=%s%nenvelopeRecipients=%s%nmessageId=%s%nencodedBytes=%d%nsha256=%s%n",
                    size, rehearsal.isFullRehearsal(), rehearsal.getEnvelopeSender(), rehearsal.getEnvelopeRecipients(),
                    rehearsal.getEmailId(), rehearsal.getEncodedSize(), HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)));
            }
        }
    }

    static PrintWriter writer(String file) throws IOException {
        return new PrintWriter(Files.newBufferedWriter(OUT.resolve(file), StandardCharsets.UTF_8));
    }
    static String ms(Duration d) { return d == null ? "" : String.format(Locale.ROOT, "%.3f", d.toNanos() / 1e6); }
    static String measured(MailSendMeasurement m) { return ms(m.getElapsed()); }
    static String clean(Object value) { return value == null ? "" : value.toString().replaceAll("[\\t\\r\\n]+", " "); }
    static void row(PrintWriter out, Object... fields) {
        out.println(String.join("\t", Arrays.stream(fields).map(Benchmark::clean).toList()));
    }
    static String failure(Throwable e) {
        StringJoiner text = new StringJoiner(" -> ");
        for (int i=0; e != null && i<6; i++, e=e.getCause()) text.add(e.getClass().getSimpleName()+": "+e.getMessage());
        return text.toString();
    }

    record Job(String id, Email email) {}
    static final class Run implements AutoCloseable {
        final String mode;
        final int code;
        final PrintWriter sends, blocks;
        Run(String mode, int code) throws IOException {
            this.mode=mode; this.code=code;
            sends=writer(mode+"-sends.tsv"); blocks=writer(mode+"-blocks.tsv");
            row(sends,"mode","width","repeat","size","pace","message_id","observation_id","requested_utc","finished_utc",
                "success","receipt","smtp_code","smtp_reply","requiretls_issued","message_bytes","server_max_bytes",
                "elapsed_ms","preparation_ms","scheduling_ms","acquisition_ms","mime_ms","submission_ms","cleanup_ms","failure");
            row(blocks,"mode","width","repeat","size","pace","submitted","accepted","elapsed_ms","start_utc");
        }
        void block(Mailer relay, String size, int width, int repeat, int count, int pace, boolean dedicated, boolean async) throws Exception {
            List<Job> jobs = new ArrayList<>();
            for (int i=0;i<count;i++) {
                String id = String.format(Locale.ROOT,"<m%02d%02d%06d@bench.test>",code,width,++sequence);
                boolean requireTls = mode.equals("tls-on") || mode.equals("tls-off") || mode.equals("first-hop-off");
                jobs.add(new Job(id,exact(templates.get(size),id,requireTls)));
            }
            outcomes.clear();
            Instant start=Instant.now();
            long clock=System.nanoTime();
            if (dedicated) {
                relay.withOpenConnection(sender -> { for (Job job:jobs) sender.sendMail(job.email()); });
            } else if (async) {
                ArrayDeque<CompletableFuture<?>> inflight = new ArrayDeque<>();
                for (int i=0;i<jobs.size();i++) {
                    if (inflight.size()>=width) inflight.removeFirst().get(30,TimeUnit.SECONDS);
                    if (pace>0) waitUntil(clock+i*1_000_000_000L/pace);
                    inflight.add(relay.async().sendMail(jobs.get(i).email()).getCompletion().handle((v,e)->null));
                }
                for (var pending:inflight) pending.get(30,TimeUnit.SECONDS);
                if (pace>0) waitUntil(clock+count*1_000_000_000L/pace);
            } else {
                for (Job job:jobs) relay.sync().sendMail(job.email());
            }
            Duration elapsed=Duration.ofNanos(System.nanoTime()-clock);
            Map<String,MailSendOutcome> byId = new HashMap<>();
            for (var o:List.copyOf(outcomes)) {
                String id=o.getEffectiveMessageId()!=null?o.getEffectiveMessageId():o.getInitialMessageId();
                if (byId.put(id,o)!=null) throw new IOException("Duplicate outcome "+id);
            }
            if (byId.size()!=jobs.size()) throw new IOException("Observer count "+byId.size()+"/"+jobs.size());
            int accepted=0;
            for (Job job:jobs) {
                var o=Objects.requireNonNull(byId.get(job.id()), "Missing outcome for "+job.id()+" in "+byId.keySet());
                var d=o.getDiagnostics().orElseThrow();
                var receipt=o.getSubmissionReceipt().orElse(null);
                var response=receipt==null?null:receipt.getSmtpResponse().orElse(null);
                if (o.isSuccessful() && receipt!=null && receipt.isFullyAcceptedForSubmission()) accepted++;
                row(sends,mode,width,repeat,size,pace,job.id(),o.getObservationId(),o.getRequestedAt(),o.getCompletedAt(),
                    o.isSuccessful(),receipt==null?null:receipt.getStatus(),response==null?null:response.getReturnCode(),
                    response==null?null:response.getResponse(),receipt==null?null:receipt.isRequireTlsUsed(),
                    receipt==null?null:receipt.getMessageSize(),receipt==null?null:receipt.getServerMaximumMessageSize(),
                    ms(d.getElapsed()),measured(d.getPreparation()),measured(d.getScheduling()),measured(d.getConnectionAcquisition()),
                    measured(d.getMimePreparation()),measured(d.getSubmission()),measured(d.getCleanup()),o.getFailure().map(Benchmark::failure).orElse(""));
            }
            row(blocks,mode,width,repeat,size,pace,jobs.size(),accepted,ms(elapsed),start);
            sends.flush(); blocks.flush();
            if (sends.checkError()||blocks.checkError()) throw new IOException("Writing observations failed");
        }
        public void close(){sends.close();blocks.close();}
    }
    static void waitUntil(long target) throws InterruptedException {
        long left=target-System.nanoTime();
        if (left>0) TimeUnit.NANOSECONDS.sleep(left);
    }

    public static void main(String[] args) throws Exception {
        String mode=args[0];
        if (mode.equals("probe")) {prepareMessages();return;}
        List<String> modes=List.of("fresh","open","pooled","payload","client-cap","relay-cap","tls-on","tls-off","ordinary-control","first-hop-off","profile-one","profile-two");
        int code=modes.indexOf(mode)+1;
        if (code==0) throw new IllegalArgumentException(mode);
        for (String size:List.of("small","large")) templates.put(size,Files.readString(OUT.resolve(size+".eml"),StandardCharsets.ISO_8859_1));
        boolean holdout=mode.equals("profile-one")||mode.equals("profile-two");
        boolean pool=mode.equals("pooled")||mode.equals("payload")||holdout;
        int workers=switch(mode){case "relay-cap" -> 8; case "client-cap","payload","profile-two" -> 2; default -> 1;};
        int port=switch(mode){case "client-cap" -> 2528; case "relay-cap" -> 2529; case "first-hop-off" -> 2530; case "profile-one","profile-two" -> 2531; default -> 2525;};
        try (Run run=new Run(mode,code); Mailer relay=mailer(port,workers,pool)) {
            if (List.of("fresh","open","pooled").contains(mode)) {
                for(int rep=0;rep<=3;rep++) run.block(relay,"small",1,rep,rep==0?4:20,0,mode.equals("open"),false);
            } else if (mode.equals("payload")) {
                for(int rep=0;rep<=3;rep++) {
                    List<String> order=rep%2==0?List.of("small","large"):List.of("large","small");
                    for(String size:order) for(int rate:List.of(8,24,48,0)) {
                        int n=rep==0?4:rate==0?32:2*rate;
                        run.block(relay,size,2,rep,n,rate,false,true);
                    }
                }
            } else if (mode.equals("client-cap")||mode.equals("relay-cap")) {
                for(int width:List.of(1,2,4,8)) for(int rep=0;rep<=5;rep++)
                    run.block(relay,"small",width,rep,width,0,false,true);
            } else if (holdout) {
                for(int rep=0;rep<=3;rep++) run.block(relay,"small",workers,rep,rep==0?workers:6,0,false,true);
            } else {
                run.block(relay,"small",1,1,1,0,false,true);
            }
        }
        System.out.println("Completed "+mode);
    }
}
