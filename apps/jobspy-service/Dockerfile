# JobRadar JobSpy sidecar — bounded wrapper around the jobspy scraper library.
FROM python:3.12-slim

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml ./
COPY src ./src
RUN pip install --no-cache-dir .

# Non-root user
RUN adduser --disabled-password --gecos appuser appuser
USER appuser

ENV PORT=8200
EXPOSE 8200
HEALTHCHECK --interval=30s --timeout=5s CMD curl -f http://localhost:8200/health || exit 1
CMD ["uvicorn", "jobspy_service.main:app", "--host", "0.0.0.0", "--port", "8200"]
