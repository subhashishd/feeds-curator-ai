#!/usr/bin/env python3
"""
Test API Task Submission

Submits a task via the API endpoint and monitors if the worker picks it up
"""

import requests
import time
import json
import sys

API_URL = "http://localhost:3000/api"

def submit_task(user_id, interests):
    """Submit a task via the API"""
    try:
        response = requests.post(
            f"{API_URL}/feed/generate",
            json={
                "userId": user_id,
                "interests": interests,
            },
            timeout=5
        )
        
        if response.status_code == 202:
            data = response.json()
            print(f"✅ Task submitted successfully")
            print(f"   Job ID: {data.get('jobId')}")
            return data.get('jobId')
        else:
            print(f"❌ Failed to submit task: {response.status_code}")
            print(f"   Response: {response.text}")
            return None
    except Exception as e:
        print(f"❌ Error submitting task: {str(e)}")
        return None

def check_task_status(job_id):
    """Check task status via API"""
    try:
        response = requests.get(
            f"{API_URL}/job-status/{job_id}",
            timeout=5
        )
        
        if response.status_code == 200:
            return response.json()
        else:
            print(f"❌ Failed to check status: {response.status_code}")
            return None
    except Exception as e:
        print(f"❌ Error checking status: {str(e)}")
        return None

def main():
    print("=" * 80)
    print("API Task Submission Test")
    print("=" * 80)
    
    # Submit task
    job_id = submit_task("test-user-api", ["Machine Learning", "Python"])
    if not job_id:
        print("Failed to submit task")
        sys.exit(1)
    
    print("\nMonitoring task processing...")
    print("-" * 80)
    
    # Poll status
    start_time = time.time()
    max_wait = 60  # 60 seconds
    
    while time.time() - start_time < max_wait:
        status_data = check_task_status(job_id)
        
        if status_data:
            status = status_data.get('status', 'unknown')
            print(f"Status: {status}")
            
            if status == "processing":
                print("✅ Worker is processing the task!")
                break
            elif status == "completed":
                print("✅ Task completed!")
                break
            elif status == "failed":
                print("❌ Task failed!")
                print(f"Error: {status_data.get('error')}")
                break
        
        time.sleep(3)
    else:
        print(f"⏱️  Timeout - task still in status: {status}")
    
    print("=" * 80)

if __name__ == "__main__":
    main()
