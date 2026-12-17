FROM node:22-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS math
WORKDIR /math
COPY math/package.json math/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM python:3.13-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONPATH=/app/src \
    VENTGR_CONTENT_DIR=/var/lib/ventgr/content

RUN apt-get update && apt-get install -y --no-install-recommends fonts-liberation2 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.lock ./
RUN pip install --no-cache-dir --no-compile -r requirements.lock \
    && groupadd --system --gid 10001 ventgr \
    && useradd --system --uid 10001 --gid ventgr --no-create-home --shell /usr/sbin/nologin ventgr \
    && mkdir -p /var/lib/ventgr/content \
    && chown ventgr:ventgr /var/lib/ventgr/content

COPY --from=math /usr/local/bin/node /usr/local/bin/node
COPY --from=math /math/node_modules ./math/node_modules
COPY math/render.cjs ./math/render.cjs
COPY src/ ./src/
COPY web/ ./web/
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD ["python", "-c", "import urllib.request; r = urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=2); raise SystemExit(0 if r.status == 200 else 1)"]
CMD ["python", "-m", "ventgr_docs"]
