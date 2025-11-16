#!/usr/bin/env python3
"""Simple test for single interest to verify end-to-end flow"""

import requests
import time
import sys

API_URL = "http://localhost:3000/api"
USER_ID = "test-user-single"

def main():
    print("=== Single Interest Test (Technology) ===\n")
    
    # Submit job
    print("Submitting job for Technology interest...")
    response = requests.post(
        f"{API_URL}/feed/generate",
        json={
            "userId": USER_ID,
            "interests": ["Technology"]
        }
    )
    
    if response.status_code not in [200, 202]:
        print(f"❌ Failed to submit job: {response.status_code}")
        print(response.text)
        sys.exit(1)
    
    data = response.json()
    job_id = data.get("jobId")
    print(f"✓ Job submitted: {job_id}\n")
    
    # Poll for completion
    print("Waiting for completion...")
    for i in range(60):  # 2 minutes max
        time.sleep(2)
        
        status_response = requests.get(f"{API_URL}/job-status/{job_id}")
        if status_response.status_code != 200:
            print(f"❌ Status check failed: {status_response.status_code}")
            continue
        
        status_data = status_response.json()
        current_status = status_data.get("status")
        
        print(f"[{i*2}s] Status: {current_status}")
        
        if current_status == "completed":
            print(f"\n✓ Job completed!")
            print(f"Result: {status_data.get('result', {})}")
            
            # Check database
            print("\nChecking database for articles...")
            db_response = requests.get(f"{API_URL}/feed/articles?userId={USER_ID}")
            if db_response.status_code == 200:
                articles = db_response.json()
                print(f"✓ Found {len(articles)} articles in database")
                
                # Show first article
                if articles:
                    article = articles[0]
                    print(f"\nFirst article:")
                    print(f"  Title: {article.get('title', 'N/A')}")
                    print(f"  URL: {article.get('url', 'N/A')}")
                    print(f"  Source: {article.get('source', 'N/A')}")
            break
        
        elif current_status == "failed":
            print(f"\n❌ Job failed!")
            print(f"Error: {status_data.get('error')}")
            sys.exit(1)
    else:
        print("\n⏱ Timeout waiting for completion")
        sys.exit(1)

if __name__ == "__main__":
    main()
