"""
Python API Orchestration Layer

FastAPI server that:
1. Accepts feed generation requests from Next.js
2. Uses Celery's apply_async() to properly queue tasks
3. Provides status polling via Redis
4. Returns job metadata

Run with: uvicorn api:app --port 8000
"""

import os
import logging
from typing import List, Dict, Any, Optional
from datetime import datetime
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from celery_app import app as celery_app
import redis

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

# Initialize Redis for job metadata storage
redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
redis_client = redis.from_url(redis_url, decode_responses=True)

# Models
class FeedGenerationRequest(BaseModel):
    """Request to generate a personalized feed"""
    userId: str = Field(..., min_length=1, description="User ID")
    interests: List[str] = Field(
        ...,
        min_items=1,
        max_items=10,
        description="List of user interests"
    )

class TaskSubmissionResponse(BaseModel):
    """Response after task submission"""
    success: bool
    jobId: str
    status: str
    message: str

# Lifespan management
@asynccontextmanager
async def lifespan(app: FastAPI):
    """App startup and shutdown"""
    logger.info("🚀 Python API Orchestration Layer starting")
    logger.info(f"Celery broker: {celery_app.conf.broker_url}")
    logger.info(f"Redis: {redis_url}")
    yield
    logger.info("🛑 Python API Orchestration Layer shutting down")

# Create FastAPI app
app = FastAPI(
    title="Feed Curation API",
    description="Orchestrates task submission to background workers",
    version="1.0.0",
    lifespan=lifespan,
)

# Add CORS middleware to allow requests from Next.js
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:3001"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Routes

@app.post("/feed/generate", response_model=TaskSubmissionResponse)
async def submit_feed_generation(request: FeedGenerationRequest) -> TaskSubmissionResponse:
    """
    Submit a feed generation task
    
    This endpoint:
    1. Validates the request
    2. Queues a task with Celery using apply_async()
    3. Stores job metadata in Redis
    4. Returns job ID and status
    """
    try:
        logger.info(
            f"📨 Received feed generation request: "
            f"userId={request.userId}, interests={request.interests}"
        )
        
        # Generate job ID
        job_id = f"job-{request.userId}-{int(datetime.now().timestamp() * 1000)}"
        
        # Queue task using Celery's apply_async with task name
        # This properly formats the message for Kombu/Redis
        celery_result = celery_app.send_task(
            "tasks.feed_generation_task",
            kwargs={
                "job_id": job_id,
                "user_id": request.userId,
                "interests": request.interests,
            },
            queue="feed_generation",
            task_id=job_id,  # Use our job ID as the Celery task ID
        )
        
        # Store job metadata in Redis for status polling
        job_metadata = {
            "jobId": job_id,
            "userId": request.userId,
            "interests": ",".join(request.interests),
            "status": "queued",
            "createdAt": datetime.utcnow().isoformat(),
            "queuedAt": datetime.utcnow().isoformat(),
        }
        
        redis_client.hset(f"job:{job_id}", mapping=job_metadata)
        redis_client.expire(f"job:{job_id}", 3600)  # 1 hour TTL
        
        logger.info(f"✅ Task queued: jobId={job_id}")
        
        return TaskSubmissionResponse(
            success=True,
            jobId=job_id,
            status="queued",
            message=f"Feed generation started for interests: {', '.join(request.interests)}. "
                   f"Articles will be available shortly.",
        )
        
    except Exception as e:
        logger.error(f"❌ Failed to submit task: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Failed to queue feed generation: {str(e)}"
        )

@app.get("/job-status/{job_id}")
async def get_job_status(job_id: str) -> Dict[str, Any]:
    """
    Get the status of a queued or running job
    
    Returns:
        - status: "queued", "processing", "completed", or "failed"
        - metadata: Job creation time, user info, etc.
        - result: Final result if completed
        - error: Error message if failed
    """
    try:
        # Get job metadata from Redis
        job_data = redis_client.hgetall(f"job:{job_id}")
        
        if not job_data:
            raise HTTPException(
                status_code=404,
                detail=f"Job {job_id} not found"
            )
        
        # Check Celery task status
        celery_result = celery_app.AsyncResult(job_id)
        current_status = celery_result.status.lower()
        
        # Map Celery status to our status
        if current_status == "pending":
            status = "queued"
        elif current_status == "started":
            status = "processing"
        elif current_status == "success":
            status = "completed"
        elif current_status == "failure":
            status = "failed"
        else:
            status = current_status
        
        # Update job metadata with current status
        job_data["status"] = status
        
        # Add timing information
        if status == "processing" and not job_data.get("processingAt"):
            job_data["processingAt"] = datetime.utcnow().isoformat()
            redis_client.hset(f"job:{job_id}", "processingAt", job_data["processingAt"])
        
        if status == "completed" and not job_data.get("completedAt"):
            job_data["completedAt"] = datetime.utcnow().isoformat()
            if celery_result.result:
                job_data["result"] = str(celery_result.result)
                redis_client.hset(f"job:{job_id}", "result", job_data["result"])
            redis_client.hset(f"job:{job_id}", "completedAt", job_data["completedAt"])
        
        if status == "failed" and not job_data.get("error"):
            job_data["error"] = str(celery_result.info)
            redis_client.hset(f"job:{job_id}", "error", job_data["error"])
        
        logger.info(f"📊 Status check: jobId={job_id}, status={status}")
        
        return {
            "success": True,
            "data": {
                "jobId": job_id,
                "status": status,
                "createdAt": job_data.get("createdAt"),
                "queuedAt": job_data.get("queuedAt"),
                "processingAt": job_data.get("processingAt"),
                "completedAt": job_data.get("completedAt"),
                "result": job_data.get("result"),
                "error": job_data.get("error"),
                "estimatedTimeRemaining": 120 if status == "queued" else None,
            }
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Failed to get job status: {str(e)}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Failed to get job status: {str(e)}"
        )

@app.get("/health")
async def health_check() -> Dict[str, Any]:
    """Health check endpoint"""
    try:
        # Check Redis
        redis_client.ping()
        redis_status = "healthy"
    except Exception as e:
        logger.error(f"Redis health check failed: {str(e)}")
        redis_status = "unhealthy"
    
    # Check Celery
    try:
        # Try to inspect active tasks
        celery_app.control.inspect().active()
        celery_status = "healthy"
    except Exception as e:
        logger.error(f"Celery health check failed: {str(e)}")
        celery_status = "unhealthy"
    
    all_healthy = redis_status == "healthy" and celery_status == "healthy"
    
    return {
        "status": "healthy" if all_healthy else "degraded",
        "services": {
            "redis": redis_status,
            "celery": celery_status,
        },
        "timestamp": datetime.utcnow().isoformat(),
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
