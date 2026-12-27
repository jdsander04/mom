FROM public.ecr.aws/docker/library/python:3.12-alpine

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py .

ENV MCP_HOST=0.0.0.0
USER nobody
EXPOSE 8100
CMD ["python", "server.py"]
