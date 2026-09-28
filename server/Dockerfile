# Auto Rush multiplayer server. Works on Render, Railway, Fly.io, Cloud Run,
# Koyeb or any VPS. Run ONE instance: the rooms live in the process's memory.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app

USER nobody
EXPOSE 8000
# $PORT is set by most hosts; --ws-max-size caps a single message (poses are ~150 bytes)
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --ws-max-size 4096 --no-server-header"]
