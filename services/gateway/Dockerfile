FROM python:3.12-slim
WORKDIR /srv/streamvox
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY gateway.py kick_api.py ./
USER 10001
EXPOSE 8787
CMD ["uvicorn", "gateway:create_app", "--factory", "--host", "0.0.0.0", "--port", "8787", "--no-access-log", "--limit-concurrency", "64"]
