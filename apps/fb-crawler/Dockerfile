FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml ./
RUN pip install --no-cache-dir uv && uv pip install --system .

COPY src/ ./src/
COPY config/ ./config/
COPY scripts/ ./scripts/

RUN playwright install chromium && playwright install-deps

RUN mkdir -p /data/sessions

EXPOSE 8100

CMD ["uvicorn", "fb_crawler.main:app", "--host", "0.0.0.0", "--port", "8100"]
