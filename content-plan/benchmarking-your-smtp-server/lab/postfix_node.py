"""Start one of the two private Postfix nodes used by the Journal experiment."""
import os
import grp
import subprocess
import sys
from pathlib import Path


def command(*args):
    return subprocess.check_output(args, text=True)


def listener(port, overrides=()):
    lines = [f"{port} inet n - n - 20 smtpd"]
    for setting in overrides:
        lines.append(f"  -o {{ {setting} }}")
    return "\n".join(lines)


def main(role):
    if role not in ("relay", "sink"):
        raise ValueError(role)
    hostname = f"{role}.bench.test"
    common = [
        "compatibility_level=3.11", f"myhostname={hostname}", "mydomain=bench.test",
        f"mydestination={hostname}", "inet_interfaces=all", "inet_protocols=ipv4",
        "mynetworks=127.0.0.0/8", "relay_domains=" + ("sink.bench.test" if role == "relay" else ""),
        "alias_maps=", "alias_database=",
        "home_mailbox=Maildir/", "maillog_file=/dev/stdout", f"syslog_name=bench/{role}",
        "default_transport=error:Only the lab route is allowed", "relay_transport=error:Outside lab",
        "smtpd_relay_restrictions=reject_unauth_destination", "smtpd_peername_lookup=no",
        "smtpd_tls_security_level=encrypt", "smtpd_tls_loglevel=1", "message_size_limit=2097152",
        f"smtpd_tls_cert_file=/certs/{role}.crt", f"smtpd_tls_key_file=/certs/{role}.key",
        "requiretls_enable=yes", "smtpd_client_connection_count_limit=0",
        "smtpd_client_event_limit_exceptions=", "anvil_rate_time_unit=60s",
    ]
    listeners = [listener(2525)]
    if role == "relay":
        common.extend([
            "transport_maps=inline:{ { sink.bench.test = smtp:[sink.bench.test]:2525 } }",
            "smtp_host_lookup=native", "smtp_tls_security_level=secure", "smtp_tls_secure_cert_match=nexthop",
            "smtp_tls_CAfile=/certs/ca.crt", "smtp_requiretls_policy=enforce", "smtp_tls_loglevel=1",
            "smtp_connection_cache_on_demand=no", "smtpd_sasl_auth_enable=yes",
            "smtpd_tls_auth_only=yes", "smtpd_sasl_local_domain=bench.test",
            "smtpd_recipient_restrictions=permit_sasl_authenticated,reject",
        ])
        # A separate smtpd service gives each constraint its own anvil counters.
        delay = "smtpd_end_of_data_restrictions = sleep 1"
        listeners.extend([
            listener(2526, ["smtpd_client_connection_count_limit = 2"]),
            listener(2527, ["smtpd_client_connection_rate_limit = 6"]),
            listener(2528, [delay]),
            listener(2529, [delay, "smtpd_client_connection_count_limit = 2"]),
            listener(2530, ["smtpd_discard_ehlo_keywords = requiretls"]),
            listener(2531, [delay, "smtpd_client_connection_count_limit = 2", "smtpd_client_connection_rate_limit = 6"]),
        ])
        sasl = Path("/etc/postfix/sasl/smtpd.conf")
        sasl.parent.mkdir(exist_ok=True)
        sasl.write_text("pwcheck_method: auxprop\nauxprop_plugin: sasldb\nmech_list: PLAIN LOGIN\n")
        subprocess.run(["saslpasswd2", "-p", "-c", "-u", "bench.test", "bench"],
                       input=b"fixture-only\n", check=True)
        os.chown("/etc/sasldb2", 0, grp.getgrnam("postfix").gr_gid)
        os.chmod("/etc/sasldb2", 0o640)
    command("postconf", "-e", *common)
    services = []
    for line in command("postconf", "-M").splitlines():
        fields = line.split()
        if fields[1] != "inet":
            fields[4] = "n"  # The private CA and Docker resolver are outside a chroot.
            services.append(" ".join(fields))
    Path("/etc/postfix/master.cf").write_text("\n".join(listeners + services) + "\n")
    os.execvp("postfix", ["postfix", "start-fg"])


if __name__ == "__main__":
    main(sys.argv[1])
