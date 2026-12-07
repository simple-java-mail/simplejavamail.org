FROM debian@sha256:501494a9e260de3e9e8989acab51064bbf4235f10cca22957df12d89f3023e12
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      postfix=3.11.8-1 libsasl2-modules sasl2-bin openssl python3 ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home bench
