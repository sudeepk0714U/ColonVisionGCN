# Stage 1: Build React frontend
FROM node:22-alpine AS frontend

WORKDIR /app/frontend

COPY frontend/package*.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build


# Stage 2: Django production server
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    libglib2.0-0 libgl1 curl && \
    rm -rf /var/lib/apt/lists/*

COPY requirements-web.txt ./

# Install CPU-only PyTorch
RUN pip install --no-cache-dir torch torchvision \
    --index-url https://download.pytorch.org/whl/cpu

# Install remaining dependencies
RUN pip install --no-cache-dir \
    -r requirements-web.txt gunicorn

COPY manage.py ./
COPY server/ ./server/
COPY studies/ ./studies/
COPY utils/ ./utils/
COPY dataset/ ./dataset/

COPY --from=frontend /app/frontend/dist ./frontend/dist

EXPOSE 8000

CMD ["gunicorn", "server.wsgi:application", \
     "--bind", "0.0.0.0:8000", \
     "--workers", "1", \
     "--threads", "2", \
     "--timeout", "180"]