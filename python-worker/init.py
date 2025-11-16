"""
Initialization Script

Verifies environment and database connectivity before starting worker
"""

import sys
import logging
import asyncio
import os
from pathlib import Path
from dotenv import load_dotenv
from utils.database import test_connection_sync

# Load .env from project root (feeds-curator-ai directory)
env_path = Path(__file__).parent.parent / ".env"
if env_path.exists():
    load_dotenv(env_path)
else:
    # Fallback to current working directory
    load_dotenv()


logger = logging.getLogger(__name__)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)


def check_environment():
    """Verify all required environment variables are set"""
    required_vars = [
        "ANTHROPIC_API_KEY",
        "DATABASE_URL",
        "REDIS_URL",
    ]
    
    optional_vars = [
        "JINA_API_KEY",
        "SERPAPI_API_KEY",
    ]
    
    missing = []
    for var in required_vars:
        if not os.getenv(var):
            missing.append(var)
    
    if missing:
        logger.error(f"Missing required environment variables: {', '.join(missing)}")
        return False
    
    logger.info("✅ All required environment variables set")
    return True


def check_database():
    """Verify database connectivity"""
    logger.info("Checking database connectivity...")
    
    if not test_connection_sync():
        logger.error("❌ Database connection failed")
        return False
    
    logger.info("✅ Database connection successful")
    return True


def check_redis():
    """Verify Redis connectivity"""
    logger.info("Checking Redis connectivity...")
    
    try:
        import redis
        import os
        
        redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
        r = redis.from_url(redis_url, decode_responses=True)
        r.ping()
        logger.info("✅ Redis connection successful")
        return True
    except Exception as e:
        logger.error(f"❌ Redis connection failed: {str(e)}")
        return False


def main():
    """Run all checks"""
    logger.info("🚀 Initializing Python Worker...")
    
    checks = [
        ("Environment Variables", check_environment),
        ("Database Connection", check_database),
        ("Redis Connection", check_redis),
    ]
    
    results = []
    for name, check_func in checks:
        logger.info(f"\n▶️  Checking {name}...")
        try:
            result = check_func()
            results.append((name, result))
        except Exception as e:
            logger.error(f"❌ {name} check failed with exception: {str(e)}")
            results.append((name, False))
    
    logger.info("\n" + "=" * 50)
    logger.info("Initialization Summary:")
    logger.info("=" * 50)
    
    all_passed = True
    for name, result in results:
        status = "✅ PASS" if result else "❌ FAIL"
        logger.info(f"{name}: {status}")
        if not result:
            all_passed = False
    
    logger.info("=" * 50)
    
    if all_passed:
        logger.info("✅ All checks passed! Worker is ready.")
        return 0
    else:
        logger.error("❌ Some checks failed. Please fix issues and retry.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
