"""Quick test script for GraphQL client."""
import asyncio
import json
from pathlib import Path

from fb_crawler.graphql.graphql_client import GraphQLClient, load_cookies_from_session


async def test():
    session = json.loads(Path("data/sessions/fb_session.json").read_text(encoding="utf-8"))
    cookies = load_cookies_from_session(session)
    print(f"Cookies loaded: {len(cookies)}")

    client = GraphQLClient(cookies=cookies)

    # Get fb_dtsg
    dtsg = await client._ensure_fb_dtsg()
    print(f"fb_dtsg: {dtsg[:20] if dtsg else None}...")

    # Test fetch group posts
    group_id = "646581655532668"
    print(f"\nFetching posts for group {group_id}...")
    posts, cursor = await client.fetch_group_posts(group_id, cursor=None, count=5)
    print(f"Posts: {len(posts)}, Cursor: {cursor is not None}")
    for p in posts[:3]:
        print(f"  post_id={p.post_id} text={p.text[:80]}...")

    await client.close()


if __name__ == "__main__":
    asyncio.run(test())
