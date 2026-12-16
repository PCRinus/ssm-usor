FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends age postgresql-client-17 python3 \
    && rm -rf /var/lib/apt/lists/*
COPY export.py export.sql /
USER 65534:65534
EXPOSE 8080
CMD ["python3", "/export.py"]
