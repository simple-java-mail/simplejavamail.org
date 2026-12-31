"""Package the measured assets linked from the benchmarking Journal article."""
from pathlib import Path
import shutil
import zipfile


ROOT = Path(__file__).resolve().parent
EVIDENCE = ROOT / 'evidence/2026-12-06'
ASSETS = ROOT.parents[1] / 'src/assets/journal/articles/benchmarking-your-smtp-server'

RUN_INSTRUCTIONS = """## Run the lab from this archive

Use PowerShell 7, Git, Maven, Python 3.11+ and Docker Compose. Point `JAVA_HOME` and your shell's Maven environment at JDK 17. Start in the extracted directory. The source checkout below uses the published parent of the measured revision. The only difference between the two revisions was a documentation file. The current Java example uses the fluent probe API. During reproduction, `prepare.py` restores the original probe call in a scratch copy for the pinned checkout.

```powershell
$benchLab = (Resolve-Path -LiteralPath 'lab').Path
$benchProject = 'sjm-journal-profile-' + [guid]::NewGuid().ToString('N').Substring(0,8)
$benchTemp = Join-Path ([IO.Path]::GetTempPath()) $benchProject
$benchSource = Join-Path $benchTemp 'source'
$benchRuntime = Join-Path $benchTemp 'runtime'
$benchEvidence = Join-Path $benchTemp 'evidence'
$benchRevision = '2cc515b12c07e1128ec2923be7ee32251d7d04c1'
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path $benchTemp | Out-Null
git init --quiet $benchSource
git -C $benchSource fetch --no-tags --depth=1 https://github.com/bbottema/simple-java-mail.git $benchRevision
git -C $benchSource checkout --detach FETCH_HEAD
Push-Location $benchSource
try {
    mvn -B -pl modules/simple-java-mail -am package dependency:build-classpath '-Dmaven.test.skip=true' '-Dlicense.skip=true' '-Djacoco.skip=true' '-Dmaven.javadoc.skip=true' '-Dspotbugs.skip=true' '-Dmdep.outputFile=target/benchmark-runtime-cp.txt' '-DincludeScope=runtime'
} finally { Pop-Location }
docker build -t sjm-journal-postfix:3.11.8 $benchLab
python "$benchLab/prepare.py" $benchSource $benchRuntime
python "$benchLab/run_lab.py" all $benchRuntime $benchProject --destination $benchEvidence --revision $benchRevision
python "$benchLab/analyze.py" $benchEvidence
```

The lab's [complete Java client](lab/Benchmark.java) exposes the probe and rehearsal, fresh and reused connections, async timing tests, pooled settings checks, and onward TLS scenarios. The runner sets up the private relays, calls each Java example, collects their output, and takes the Compose project down. New measurements go into the scratch directory. The captured run in this ZIP includes the dependency hashes, image IDs and Postfix package version. If the Debian testing mirror has advanced, use the matching package from a dated Debian mirror or the previously built image for the replay.
"""

LAB_FILES = (
    'Benchmark.java', 'Dockerfile', 'compose.yaml', 'postfix_node.py',
    'make-certs.sh', 'prepare.py', 'run_lab.py', 'limits.py',
    'mailboxes.py', 'analyze.py', 'plot.py',
)
EVIDENCE_FILES = (
    'blocks.tsv', 'connections.json', 'debian-packages.tsv', 'environment.json',
    'jars.json', 'mailboxes.tsv.gz', 'onward-tls.txt', 'plateaus.png',
    'postfix-config.txt', 'probe-and-rehearsal.txt', 'profile.json', 'relay.log.gz',
    'sends.tsv.gz', 'sink-m0701000001.eml', 'sink-m0901000001.eml', 'sink.log.gz',
    'summary.csv', 'timing-examples.txt', 'tls-control-replay.tsv', 'tls-off-dsn.eml',
    'workloads.zip',
)


def main():
    report, separator, _ = (ROOT / 'README.md').read_text(encoding='utf-8').partition('\n## Reproduce\n')
    if not separator:
        raise ValueError('Expected the lab reproduction section')
    files = {'README.md': (report.rstrip() + '\n\n' + RUN_INSTRUCTIONS).encode('utf-8')}
    for name in LAB_FILES:
        files[f'lab/{name}'] = (ROOT / 'lab' / name).read_bytes()
    for name in EVIDENCE_FILES:
        files[f'evidence/2026-12-06/{name}'] = (EVIDENCE / name).read_bytes()

    ASSETS.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(EVIDENCE / 'plateaus.png', ASSETS / 'plateaus.png')
    with zipfile.ZipFile(ASSETS / 'smtp-benchmark-lab.zip', 'w') as archive:
        for name, content in sorted(files.items()):
            entry = zipfile.ZipInfo(name, date_time=(2026, 12, 6, 0, 0, 0))
            archive.writestr(entry, content, compress_type=zipfile.ZIP_DEFLATED)


if __name__ == '__main__':
    main()
