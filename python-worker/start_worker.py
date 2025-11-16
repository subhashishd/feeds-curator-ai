#!/usr/bin/env python3
"""
Celery worker startup script

Imports tasks to register them, then starts the Celery worker.
This ensures tasks are registered before the worker begins processing.
"""

import sys
import os

# Add current directory to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Import tasks to register them with Celery
print("📦 Registering tasks...")
import tasks  # noqa: F401

# Now start the Celery worker
print("🚀 Starting Celery worker...")
from celery_app import app
from celery.bin import celery as celery_module

if __name__ == "__main__":
    # Build the command line - celery worker --loglevel=info --beat
    argv = [
        'celery',
        '-A', 'celery_app',
        'worker',
        '--loglevel=info',
        '--beat',
        '--scheduler=celery.beat:PersistentScheduler'
    ]
    cmd = celery_module.celery()
    cmd.execute_from_commandline(argv)
