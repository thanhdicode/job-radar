"""Debug script — dump HTML to inspect Facebook's embedded data format."""
import asyncio
import json
from pathlib import Path

import httpx
from fb_crawler.graphql.graphql_client import GraphQLClient, load_cookies_from_session


async def debug():
    session = json.loads(Path("data/sessions/fb_session.json").read_text(encoding="utf-8"))
    cookies = load_cookies_from_session(session)
    client = GraphQLClient(cookies=cookies)

    group_id = "646581655532668"
    url = f"https://www.facebook.com/groups/{group_id}/"

    http_client = await client._get_client()
    response = await http_client.get(url, headers={"Accept": "text/html"}, timeout=15.0)

    html = response.text
    print(f"HTML length: {len(html)}")
    print(f"Status: {response.status_code}")

    # Save HTML for inspection
    Path("debug_group.html").write_text(html, encoding="utf-8")
    print("Saved to debug_group.html")

    # Search for common patterns
    import re

    # Look for any 15+ digit numbers (potential post IDs)
    long_numbers = re.findall(r'\b(\d{15,25})\b', html)
    print(f"\nLong numbers (15-25 digits): {len(long_numbers)}")
    for n in long_numbers[:10]:
        # Show context around each
        idx = html.find(n)
        context = html[max(0, idx-50):idx+len(n)+50]
        print(f"  {n}: ...{context}...")

    # Look for "post" related strings
    for pattern in ['"post_id"', '"story_id"', '"top_level_post_id"', '"message"', '"text"',
                    '"creation_time"', '"author"', '"actor"', '"name"', '"url"',
                    '"feedback"', '"comment"', '"reaction"', '"group"']:
        count = html.count(pattern)
        if count > 0:
            print(f"\n  Pattern '{pattern}': {count} occurrences")
            # Show first occurrence with context
            idx = html.find(pattern)
            context = html[max(0, idx-30):idx+100]
            print(f"    First: ...{context}...")

    await client.close()


if __name__ == "__main__":
    asyncio.run(debug())
