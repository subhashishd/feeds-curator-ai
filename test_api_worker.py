#!/usr/bin/env python3
"""
Test script to call the feed generation API

This script triggers background workers via the API endpoints.
Useful for testing the system without importing Python agent code directly.
"""

import asyncio
import httpx
import json
import time
from datetime import datetime

# Test configuration
API_BASE_URL = "http://localhost:3000/api"
TEST_INTERESTS = [
    "Indian startups",
    "Bollywood",
    "Indian food",
    "Production Engineering",
    "Indian sports",
]

# Test user ID
TEST_USER_ID = "test-user-manual"


async def test_feed_generation():
    """Test feed generation for all test interests"""
    print("=" * 80)
    print("Feed Generation API Test")
    print("=" * 80)
    print(f"API Base URL: {API_BASE_URL}")
    print(f"Test Interests: {TEST_INTERESTS}")
    print("=" * 80)
    print()

    async with httpx.AsyncClient(timeout=30.0) as client:
        jobs = {}

        # Step 1: Submit ONE job with ALL interests
        print("Step 1: Submitting feed generation job (all interests)...")
        print("-" * 80)

        try:
            print(f"\n📤 Submitting job for interests: {TEST_INTERESTS}")
            
            response = await client.post(
                f"{API_BASE_URL}/feed/generate",
                json={
                    "userId": TEST_USER_ID,
                    "interests": TEST_INTERESTS,  # All interests in one request
                },
                headers={"Content-Type": "application/json"},
            )

            print(f"   Status: {response.status_code}")
            
            if response.status_code in (200, 202):
                data = response.json()
                job_id = data.get("jobId")
                print(f"   ✅ Job ID: {job_id}")
                jobs["all_interests"] = {
                    "job_id": job_id,
                    "submitted_at": datetime.now(),
                    "status": "submitted",
                    "interests": TEST_INTERESTS,
                }
            else:
                print(f"   ❌ Error: {response.text}")
                jobs["all_interests"] = {
                    "job_id": None,
                    "submitted_at": datetime.now(),
                    "status": "failed",
                    "error": response.text,
                }

        except Exception as e:
            print(f"   ❌ Exception: {str(e)}")
            jobs["all_interests"] = {
                "job_id": None,
                "submitted_at": datetime.now(),
                "status": "error",
                "error": str(e),
            }

        print()
        print("=" * 80)
        print("Step 2: Polling for job completion...")
        print("-" * 80)

        # Step 2: Poll for job completion
        max_wait_seconds = 300  # 5 minutes max
        poll_interval = 5  # Poll every 5 seconds
        start_time = time.time()

        while time.time() - start_time < max_wait_seconds:
            all_done = True
            pending_count = 0

            for interest, job_info in jobs.items():
                if job_info["status"] in ("completed", "failed", "error"):
                    continue

                job_id = job_info["job_id"]
                if not job_id:
                    continue

                pending_count += 1

                try:
                    response = await client.get(f"{API_BASE_URL}/job-status/{job_id}")

                    if response.status_code == 200:
                        data = response.json()
                        status = data.get("status", "unknown")
                        
                        if status == "completed":
                            articles = data.get("articles", [])
                            job_info["status"] = "completed"
                            job_info["article_count"] = len(articles)
                            print(
                                f"✅ {interest}: {len(articles)} articles fetched"
                            )
                        elif status == "processing":
                            all_done = False
                        else:
                            print(f"⏳ {interest}: status={status}")
                            all_done = False

                except Exception as e:
                    print(f"⚠️  {interest}: polling error - {str(e)}")
                    all_done = False

            if all_done or pending_count == 0:
                break

            elapsed = int(time.time() - start_time)
            remaining = max_wait_seconds - elapsed
            print(
                f"[{elapsed}s] Waiting for {pending_count} jobs... (timeout in {remaining}s)"
            )
            await asyncio.sleep(poll_interval)

        print()
        print("=" * 80)
        print("Test Summary")
        print("=" * 80)

        completed = sum(1 for j in jobs.values() if j["status"] == "completed")
        failed = sum(1 for j in jobs.values() if j["status"] in ("failed", "error"))
        total_articles = sum(
            j.get("article_count", 0)
            for j in jobs.values()
            if j["status"] == "completed"
        )

        print(f"Total Interests: {len(TEST_INTERESTS)}")
        print(f"Completed: {completed}")
        print(f"Failed: {failed}")
        print(f"Total Articles: {total_articles}")
        print()

        for interest, job_info in jobs.items():
            status_emoji = "✅" if job_info["status"] == "completed" else "❌"
            article_count = job_info.get("article_count", 0)
            print(f"{status_emoji} {interest}: {job_info['status']}")
            if job_info.get("error"):
                print(f"   Error: {job_info['error']}")
            if article_count > 0:
                print(f"   Articles: {article_count}")

        print()
        print("=" * 80)

        if completed == len(TEST_INTERESTS):
            print("✅ All jobs completed successfully!")
            print(f"Total articles fetched: {total_articles}")
            return 0
        else:
            print(f"⚠️  {failed} job(s) failed or did not complete")
            return 1


if __name__ == "__main__":
    exit_code = asyncio.run(test_feed_generation())
    exit(exit_code)
