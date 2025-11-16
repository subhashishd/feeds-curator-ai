#!/bin/bash

# Worker startup script
# Runs Celery worker with Celery Beat for scheduled tasks

set -e

# Source environment variables
if [ -f .env ]; then
    export $(cat .env | grep -v '#' | xargs)
fi

# Install Playwright browsers if needed
echo "Checking Playwright installation..."
python -m playwright install chromium

# Start Celery worker with Beat scheduler
echo "Starting Celery worker and Beat scheduler..."
# Import tasks module first to register tasks with Celery
python -c "import sys; sys.path.insert(0, '.'); import tasks"
celery -A celery_app worker --loglevel=info --beat --scheduler celery.beat:PersistentScheduler
