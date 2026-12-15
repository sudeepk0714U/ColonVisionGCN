#!/usr/bin/env bash

set -Eeuo pipefail

: "${AWS_REGION:?}"
: "${IMAGE_URI:?}"
: "${MODEL_BUCKET:?}"
: "${MODEL_KEY:?}"

APP_DIR=/opt/colonvision

cd "$APP_DIR"

mkdir -p model data

test -f .env
test -f compose.yaml

echo "Downloading model from S3..."

aws s3 cp \
    "s3://${MODEL_BUCKET}/${MODEL_KEY}" \
    model/best_vit_small.pth.new

mv model/best_vit_small.pth.new \
   model/best_vit_small.pth

echo "Authenticating with ECR..."

REGISTRY="${IMAGE_URI%%/*}"

aws ecr get-login-password --region "$AWS_REGION" | \
    docker login --username AWS \
    --password-stdin "$REGISTRY"

export IMAGE_URI

printf 'IMAGE_URI=%s\n' "$IMAGE_URI" > .image.env

COMPOSE=(
    docker compose
    --env-file .env
    --env-file .image.env
    -f compose.yaml
)

echo "Pulling Docker image..."
"${COMPOSE[@]}" pull

echo "Applying database migrations..."
"${COMPOSE[@]}" run --rm web \
    python manage.py migrate --noinput

echo "Starting application..."
"${COMPOSE[@]}" up -d \
    --remove-orphans \
    --wait \
    --wait-timeout 240

echo "Verifying deployment..."
"${COMPOSE[@]}" ps

echo "Deployment successful!"