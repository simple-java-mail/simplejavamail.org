-- Application tables, NOT settings pushed to an SMTP provider.
-- PostgreSQL. Provision limits administratively; producers must not edit them.
-- Minimal shared outbox for JdbcDispatchLimits. The Docker application's PolarStorage
-- also maintains the archive and adds settlement columns to existing demo installations.
CREATE TABLE IF NOT EXISTS pm_jobs (
    id TEXT PRIMARY KEY,
    workload TEXT NOT NULL,
    scenario TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'READY',
    claim_token TEXT,
    owner TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT clock_timestamp(),
    not_before TIMESTAMP WITH TIME ZONE DEFAULT clock_timestamp(),
    expires_at TIMESTAMP WITH TIME ZONE DEFAULT clock_timestamp() + INTERVAL '1' HOUR,
    waiting_group TEXT,
    waiting_recipients INTEGER,
    priority_until TIMESTAMP WITH TIME ZONE,
    quota_attempt TEXT,
    submission TEXT
);

CREATE TABLE mail_dispatch_limit (
    sending_quota_group VARCHAR(200) NOT NULL,
    workload VARCHAR(20) NOT NULL CHECK (workload IN ('URGENT', 'ROUTINE', 'BULK')),
    per_second BIGINT NOT NULL CHECK (per_second >= 0),
    per_24_hours BIGINT NOT NULL CHECK (per_24_hours >= 0),
    PRIMARY KEY (sending_quota_group, workload)
);

CREATE TABLE mail_dispatch_charge (
    attempt_id VARCHAR(255) PRIMARY KEY,
    request_id VARCHAR(200) NOT NULL,
    sending_quota_group VARCHAR(200) NOT NULL,
    workload VARCHAR(20) NOT NULL,
    recipients INTEGER NOT NULL CHECK (recipients > 0),
    granted_at TIMESTAMP WITH TIME ZONE NOT NULL,
    finished_at TIMESTAMP WITH TIME ZONE,
    FOREIGN KEY (sending_quota_group, workload) REFERENCES mail_dispatch_limit (sending_quota_group, workload)
);

CREATE INDEX mail_dispatch_charge_usage
    ON mail_dispatch_charge (sending_quota_group, workload, finished_at, granted_at);

-- Illustrative allocations for THIS service in Europe, not AWS defaults or
-- measured Polar Meridian traffic. Together: 200 recipients/s and 2 million/24h.
-- The messaging team must approve their combined use, account for other senders,
-- and leave operational margin below the actual upstream limits.
INSERT INTO mail_dispatch_limit VALUES
    ('eu-application-mail', 'URGENT', 100, 200000),
    ('eu-application-mail', 'ROUTINE', 20, 1200000),
    ('eu-application-mail', 'BULK', 80, 600000);

-- Retention maintenance may delete completed charges older than 24 hours.
-- Never purge unfinished charges by age alone: investigate their request/attempt
-- records first. A crashed dispatcher may have submitted the message successfully.
