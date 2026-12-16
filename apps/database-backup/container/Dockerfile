FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
RUN apt-get update && apt-get install -y --no-install-recommends age=1.2.1-1+b5 postgresql-client-17=17.12-0+deb13u1 python3=3.13.5-1 \
    && rm -rf /var/lib/apt/lists/*
COPY export.py export.sql /
USER 65534:65534
EXPOSE 8080
CMD ["python3", "/export.py"]
