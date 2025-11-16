"""
Manual Worker Test Script

Manually runs the feed generation worker with specific interests to populate database.
This allows testing the system before running the frontend app.

Usage:
    python test_manual_worker.py
"""

import asyncio
import logging
import os
import sys
from datetime import datetime
from pathlib import Path
from dotenv import load_dotenv

# Load .env from project root (feeds-curator-ai directory)
env_path = Path(__file__).parent.parent / ".env"
if env_path.exists():
    load_dotenv(env_path)
else:
    # Fallback to current working directory
    load_dotenv()

# Add python-worker to sys.path for imports
sys.path.insert(0, str(Path(__file__).parent))

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

# Test interests to populate database
TEST_INTERESTS = [
    "Indian startups",
    "Bollywood",
    "Indian food",
    "Production Engineering",
    "Indian sports",
]


async def main():
    """Run manual feed generation for test interests"""
    logger.info("=" * 80)
    logger.info("Starting Manual Worker Test")
    logger.info("=" * 80)
    logger.info(f"Interests to fetch: {TEST_INTERESTS}")
    logger.info("=" * 80)

    try:
        # Import here to ensure environment is loaded
        from agents.factory import AgentFactory

        # Initialize factory
        logger.info("Initializing Agent Factory...")
        factory = AgentFactory()
        logger.info("✅ Agent Factory initialized")

        # Get coordinator agent
        coordinator = factory.get_coordinator_agent()
        logger.info("✅ Coordinator Agent ready")

        # Run feed generation for each interest
        total_articles = 0
        results = {}

        for interest in TEST_INTERESTS:
            logger.info("")
            logger.info("-" * 80)
            logger.info(f"Processing interest: {interest}")
            logger.info("-" * 80)

            try:
                # Generate feed
                job_id = f"manual-test-{interest.replace(' ', '-')}-{datetime.now().timestamp()}"
                
                result = await coordinator.orchestrate_feed_generation(
                    job_id=job_id,
                    user_id="test-user",
                    interests=[interest],
                )

                logger.info(f"✅ Feed generation completed for: {interest}")
                logger.info(f"Result: {result}")
                
                results[interest] = result
                total_articles += 1

            except Exception as e:
                logger.error(f"❌ Failed to generate feed for {interest}: {str(e)}")
                results[interest] = {"success": False, "error": str(e)}

        # Summary
        logger.info("")
        logger.info("=" * 80)
        logger.info("Test Summary")
        logger.info("=" * 80)

        successful = sum(1 for r in results.values() if r.get("success"))
        failed = len(results) - successful

        logger.info(f"Total interests: {len(TEST_INTERESTS)}")
        logger.info(f"Successful: {successful}")
        logger.info(f"Failed: {failed}")
        logger.info("")

        for interest, result in results.items():
            status = "✅" if result.get("success") else "❌"
            logger.info(f"{status} {interest}: {result}")

        logger.info("")
        logger.info("=" * 80)
        logger.info("✅ Manual worker test completed!")
        logger.info("=" * 80)
        logger.info("")
        logger.info("Database should now be populated with articles for:")
        for interest in TEST_INTERESTS:
            logger.info(f"  • {interest}")
        logger.info("")
        logger.info("You can now run the frontend app:")
        logger.info("  cd /Users/subhashishdas/product-experiments/feeds-curator-ai")
        logger.info("  npm run dev")

    except Exception as e:
        logger.error(f"❌ Test failed with error: {str(e)}", exc_info=True)
        raise


if __name__ == "__main__":
    asyncio.run(main())
