FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m relay && mkdir /data && chown relay /data
COPY . .
ENV DB_PATH=/data/relay.db
USER relay
CMD ["sh","-c","if [ -n \"$OPENAI_API_KEY\" ] && [ -z \"$RELAY_TOKEN\" ]; then echo 'Set RELAY_TOKEN'; exit 1; fi; exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
