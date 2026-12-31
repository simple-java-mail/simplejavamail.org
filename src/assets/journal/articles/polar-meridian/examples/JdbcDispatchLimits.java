import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

/**
 * Give an older request a chance to send when several dispatchers share a recipient allowance.
 * A request that needs two places can otherwise lose every opening to a stream of smaller jobs.
 * The outbox and the allowance ledger share one database. See dispatch-limits.sql and PolarStorage.
 * This controls when the application admits a job. SMTP transmission may happen later.
 */
public final class JdbcDispatchLimits implements PolarMeridianDispatcher.SendLimits {
    private final DataSource database;
    private final String owner;

    public JdbcDispatchLimits(DataSource database, String owner) {
        this.database = database;
        this.owner = owner;
    }

    @Override
    public boolean tryAcquireOrDefer(String attemptId, PolarMeridianDispatcher.Job job, String sendingQuotaGroup,
            int recipientCount) throws SQLException {
        return checkQuota(job, sendingQuotaGroup, recipientCount, java.util.Objects.requireNonNull(attemptId));
    }

    /** If the job fits, leave its claim open and let preparation run outside this transaction. */
    @Override
    public boolean deferIfInsufficient(PolarMeridianDispatcher.Job job, String group, int recipients) throws SQLException {
        return !checkQuota(job, group, recipients, null);
    }

    private boolean checkQuota(PolarMeridianDispatcher.Job job, String sendingQuotaGroup, int recipientCount,
            String attemptId) throws SQLException {
        if (recipientCount < 1) {
            throw new IllegalArgumentException("Count all final envelope recipients before dispatch");
        }
        try (Connection tx = database.getConnection()) {
            tx.setTransactionIsolation(Connection.TRANSACTION_READ_COMMITTED);
            tx.setAutoCommit(false);
            try {
                boolean fits = checkClaim(tx, job, attemptId, sendingQuotaGroup, recipientCount);
                tx.commit();
                return fits;
            } catch (SQLException | RuntimeException failure) {
                try {
                    tx.rollback();
                } catch (SQLException rollbackFailure) {
                    failure.addSuppressed(rollbackFailure);
                }
                throw failure;
            }
        }
    }

    private boolean checkClaim(Connection tx, PolarMeridianDispatcher.Job job, String attemptId,
            String group, int recipients) throws SQLException {
        // Every instance takes the same locks in the same order. Only read the other jobs.
        Limit limit = lockLimit(tx, group, job.workload);
        Claim claim = lockClaim(tx, job);
        Instant now = databaseTime(tx);
        if (!now.isBefore(claim.expiresAt)) {
            expireUnsentClaim(tx, job);
            return false;
        }
        limit.requirePossibleSize(recipients);
        Usage used = countUsage(tx, group, job.workload, now);
        long dailyRoom = limit.per24Hours - used.retainedDay;
        long secondRoom = limit.perSecond - used.lastSecond;
        // An older job can wait for this second's charges to clear. It still has to fit a
        // full second and what remains of the daily share, even if an operator changed the limits.
        long largestEligibleJob = Math.min(dailyRoom, limit.perSecond);
        if (recipients > dailyRoom || recipients > secondRoom
                || olderJobHasPriority(tx, job, claim, group, largestEligibleJob, now)) {
            deferForQuota(tx, job, group, recipients, now);
            return false;
        }

        // Only a finished rehearsal supplies an attempt ID. Another worker can spend quota between the two checks.
        if (attemptId != null) {
            insertCharge(tx, attemptId, job.requestId, group, job.workload, recipients, now);
            recordAdmission(tx, job, attemptId);
        }
        return true;
    }

    private Claim lockClaim(Connection tx, PolarMeridianDispatcher.Job job) throws SQLException {
        try (PreparedStatement query = statement(tx,
                "SELECT created_at, expires_at FROM pm_jobs WHERE id=? AND workload=? AND owner=? AND claim_token=? " +
                        "AND state='CLAIMED' AND quota_attempt IS NULL FOR UPDATE")) {
            query.setString(1, job.requestId);
            query.setString(2, job.workload.name());
            query.setString(3, owner);
            query.setString(4, job.claimToken);
            try (ResultSet row = query.executeQuery()) {
                if (!row.next()) {
                    throw new IllegalStateException("Only the current owner of an uncharged claim may request allowance");
                }
                return new Claim(row.getTimestamp(1), row.getTimestamp(2).toInstant());
            }
        }
    }

    // Leave room for an older statement even if only one place is free this second.
    // The rolling daily budget can keep the statement waiting longer. In that case the invoice may pass.
    private boolean olderJobHasPriority(Connection tx, PolarMeridianDispatcher.Job job, Claim claim,
            String group, long largestEligibleJob, Instant now) throws SQLException {
        try (PreparedStatement query = statement(tx,
                "SELECT 1 FROM pm_jobs WHERE waiting_group=? AND workload=? AND waiting_recipients<=? " +
                        "AND (created_at, id) < (?, ?) AND expires_at>? " +
                        "AND (state='READY' OR (state='CLAIMED' AND priority_until>?)) LIMIT 1")) {
            query.setString(1, group);
            query.setString(2, job.workload.name());
            query.setLong(3, largestEligibleJob);
            query.setTimestamp(4, claim.createdAt);
            query.setString(5, job.requestId);
            query.setTimestamp(6, Timestamp.from(now));
            query.setTimestamp(7, Timestamp.from(now));
            try (ResultSet row = query.executeQuery()) {
                return row.next();
            }
        }
    }

    private void expireUnsentClaim(Connection tx, PolarMeridianDispatcher.Job job) throws SQLException {
        try (PreparedStatement update = statement(tx,
                "UPDATE pm_jobs SET state='EXPIRED', waiting_group=NULL, waiting_recipients=NULL, " +
                        "priority_until=NULL, owner=NULL, claim_token=NULL WHERE id=?")) {
            update.setString(1, job.requestId);
            update.executeUpdate();
        }
    }

    private void deferForQuota(Connection tx, PolarMeridianDispatcher.Job job, String group,
            int recipients, Instant now) throws SQLException {
        try (PreparedStatement update = statement(tx,
                "UPDATE pm_jobs SET state='READY', not_before=?, waiting_group=?, waiting_recipients=?, " +
                        "priority_until=NULL, owner=NULL, claim_token=NULL WHERE id=?")) {
            update.setTimestamp(1, Timestamp.from(now.plusSeconds(1)));
            update.setString(2, group);
            update.setInt(3, recipients);
            update.setString(4, job.requestId);
            update.executeUpdate();
        }
    }

    private void recordAdmission(Connection tx, PolarMeridianDispatcher.Job job, String attemptId) throws SQLException {
        // Keep the claim for settlement. Other jobs can spend the remaining allowance immediately.
        try (PreparedStatement update = statement(tx,
                "UPDATE pm_jobs SET quota_attempt=?, waiting_group=NULL, waiting_recipients=NULL, " +
                        "priority_until=NULL WHERE id=?")) {
            update.setString(1, attemptId);
            update.setString(2, job.requestId);
            update.executeUpdate();
        }
    }

    private Limit lockLimit(Connection tx, String sendingQuotaGroup,
            PolarMeridianDispatcher.Workload workload) throws SQLException {
        try (PreparedStatement statement = statement(tx,
                "SELECT per_second, per_24_hours FROM mail_dispatch_limit " +
                        "WHERE sending_quota_group = ? AND workload = ? FOR UPDATE")) {
            statement.setString(1, sendingQuotaGroup);
            statement.setString(2, workload.name());
            try (ResultSet row = statement.executeQuery()) {
                if (!row.next()) {
                    throw new SQLException("No approved dispatch limit for " + sendingQuotaGroup + "/" + workload);
                }
                return new Limit(row.getLong(1), row.getLong(2));
            }
        }
    }

    private Usage countUsage(Connection tx, String sendingQuotaGroup,
            PolarMeridianDispatcher.Workload workload, Instant now) throws SQLException {
        try (PreparedStatement statement = statement(tx,
                "SELECT COALESCE(SUM(CASE WHEN granted_at > ? THEN recipients ELSE 0 END), 0), " +
                        "COALESCE(SUM(recipients), 0) FROM mail_dispatch_charge " +
                        "WHERE sending_quota_group = ? AND workload = ? " +
                        "AND (finished_at IS NULL OR finished_at > ?)")) {
            statement.setTimestamp(1, Timestamp.from(now.minusSeconds(1)));
            statement.setString(2, sendingQuotaGroup);
            statement.setString(3, workload.name());
            statement.setTimestamp(4, Timestamp.from(now.minus(24, ChronoUnit.HOURS)));
            try (ResultSet row = statement.executeQuery()) {
                row.next();
                return new Usage(row.getLong(1), row.getLong(2));
            }
        }
    }

    private void insertCharge(Connection tx, String attemptId, String requestId, String sendingQuotaGroup,
            PolarMeridianDispatcher.Workload workload, int recipientCount, Instant now) throws SQLException {
        try (PreparedStatement statement = statement(tx,
                "INSERT INTO mail_dispatch_charge " +
                        "(attempt_id, request_id, sending_quota_group, workload, recipients, granted_at) " +
                        "VALUES (?, ?, ?, ?, ?, ?)")) {
            statement.setString(1, attemptId);
            statement.setString(2, requestId);
            statement.setString(3, sendingQuotaGroup);
            statement.setString(4, workload.name());
            statement.setInt(5, recipientCount);
            statement.setTimestamp(6, Timestamp.from(now));
            statement.executeUpdate();
        }
    }

    @Override
    public void complete(String attemptId) throws SQLException {
        // Retain the charge for 24 hours AFTER completion, not admission: a message
        // may wait in a local queue. Unfinished/uncertain charges do not expire here.
        execute("UPDATE mail_dispatch_charge SET finished_at = clock_timestamp() " +
                "WHERE attempt_id = ? AND finished_at IS NULL", attemptId);
    }

    @Override
    public void releaseUnsent(String attemptId) throws SQLException {
        // Only call with proof no SMTP work occurred, e.g. QUEUE_FULL.
        execute("DELETE FROM mail_dispatch_charge WHERE attempt_id = ?", attemptId);
    }

    private void execute(String sql, String attemptId) throws SQLException {
        try (Connection connection = database.getConnection()) {
            connection.setAutoCommit(true);
            try (PreparedStatement statement = statement(connection, sql)) {
                statement.setString(1, attemptId);
                statement.executeUpdate();
            }
        }
    }

    private Instant databaseTime(Connection tx) throws SQLException {
        // Read the actual database clock after acquiring the lock, rather than
        // PostgreSQL's transaction-start CURRENT_TIMESTAMP or each worker's clock.
        try (PreparedStatement statement = statement(tx, "SELECT clock_timestamp()");
                ResultSet row = statement.executeQuery()) {
            row.next();
            return row.getTimestamp(1).toInstant();
        }
    }

    private PreparedStatement statement(Connection connection, String sql) throws SQLException {
        PreparedStatement statement = connection.prepareStatement(sql);
        statement.setQueryTimeout(2);
        return statement;
    }

    private static final class Claim {
        final Timestamp createdAt;
        final Instant expiresAt;

        Claim(Timestamp createdAt, Instant expiresAt) {
            this.createdAt = createdAt;
            this.expiresAt = expiresAt;
        }
    }

    private static final class Limit {
        final long perSecond;
        final long per24Hours;

        Limit(long perSecond, long per24Hours) {
            this.perSecond = perSecond;
            this.per24Hours = per24Hours;
        }

        void requirePossibleSize(int recipients) {
            // A zero allocation pauses this workload. Recheck the size when service resumes.
            if (perSecond > 0 && per24Hours > 0 && (recipients > perSecond || recipients > per24Hours)) {
                throw new IllegalArgumentException("Message has more recipients than this workload can admit at once");
            }
        }
    }

    private static final class Usage {
        final long lastSecond;
        final long retainedDay;

        Usage(long lastSecond, long retainedDay) {
            this.lastSecond = lastSecond;
            this.retainedDay = retainedDay;
        }
    }
}
