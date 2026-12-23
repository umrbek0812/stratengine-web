FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

WORKDIR /app

# Install runtime dependencies
COPY cloud_burst/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# Reuse shared pure-Python solver_core alongside cloud_burst service
COPY solver_core /app/solver_core
COPY cloud_burst /app/cloud_burst

ENV PYTHONPATH=/app

EXPOSE 8080
CMD ["sh", "-c", "uvicorn cloud_burst.app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
