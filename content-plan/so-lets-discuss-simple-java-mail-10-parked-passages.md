# Passages set aside from So, let's discuss Simple Java Mail 10

## After the four roadmap cards

One question went back well before the comparison research. In 2021 a user asked how to read the SMTP server's reply and [ended up capturing the debug log](https://github.com/bbottema/simple-java-mail/issues/336#issuecomment-920992474). I eventually [put that reply on the submission receipt](https://github.com/bbottema/simple-java-mail/issues/654). For version 10 I had a question of my own. If the relay stopped talking, what could SJM *still* tell the application? I took that up as part of the [broader work on SMTP reliability](https://github.com/bbottema/simple-java-mail/issues/722).

## After the feature table

### Recovery needs to know what failed

Say you send an invoice to a customer and copy their accounts department. The relay might accept one address and refuse the other. Or the connection might drop after upload, before you get the final reply. I [made partial and uncertain outcomes explicit on the receipt](https://github.com/bbottema/simple-java-mail/issues/710), then added [the SMTP reply for each recipient when it's available](https://github.com/bbottema/simple-java-mail/issues/723).

When I turned to recovery, [connection failover](https://github.com/bbottema/simple-java-mail/issues/755) came first. If the chosen relay can't provide a usable connection, SJM can try an approved alternative and reconsider the primary on later sends, while preserving the sending requirements that apply. A busy pool still follows its normal waiting rules, because more work than the pool can handle doesn't establish that the relay is broken.

The [retry policy](https://github.com/bbottema/simple-java-mail/issues/756) came next, for a relay that clearly refused the whole submission with a temporary error. It's configured separately and can schedule bounded attempts with backoff, reusing the prepared message and staying with the selected relay. Partial or uncertain acceptance stops automatic replay. That gives the application useful recovery without turning an exception into permission to send the invoice twice.

Both capabilities preserve one logical send and its final result, so the application can investigate the recovery as part of the same operation. If the server's reply goes missing, the application still has to decide what to do, since the invoice may already have been accepted.

[Live progress](/analyzing-send-results.html#section-live-progress) also shows what a send is doing now, including available upload progress and connection stages. It extends the same direction: the application should have useful information while work is happening, as well as when it finishes.
