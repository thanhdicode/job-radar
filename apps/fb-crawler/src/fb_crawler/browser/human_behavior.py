"""Human behavior simulation — mouse movement, typing, scrolling, delays.

Based on BuzzPost (2026) anti-detection research:
- Delay 8-22s between actions (non-uniform, mostly 10-14s)
- Mouse movement via Bezier curves (30 frames @ 60fps)
- Typing 50-150ms/char with occasional backspace
- Scroll patterns: scroll-pause-read-scroll back
"""

from __future__ import annotations

import asyncio
import math
import random
from typing import Any

from playwright.async_api import Page, Locator

from ..settings import AntiDetectionSettings


def human_delay(settings: AntiDetectionSettings) -> float:
    """Generate a human-like delay between actions.

    Uses a triangular distribution centered on the mode value,
    so most delays cluster around 10-14s with occasional 20+.
    """
    return random.triangular(
        settings.action_delay_min,
        settings.action_delay_max,
        settings.action_delay_mode,
    )


async def human_sleep(settings: AntiDetectionSettings) -> None:
    """Sleep for a human-like delay."""
    delay = human_delay(settings)
    await asyncio.sleep(delay)


def _bezier_point(
    t: float,
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
) -> tuple[float, float]:
    """Compute a point on a cubic Bezier curve."""
    u = 1 - t
    x = (u**3 * p0[0] + 3 * u**2 * t * p1[0] + 3 * u * t**2 * p2[0] + t**3 * p3[0])
    y = (u**3 * p0[1] + 3 * u**2 * t * p1[1] + 3 * u * t**2 * p2[1] + t**3 * p3[1])
    return (x, y)


async def human_mouse_move(
    page: Page,
    target_x: float,
    target_y: float,
    settings: AntiDetectionSettings,
) -> None:
    """Move mouse to target along a Bezier curve (human-like path).

    Generates 30 frames at ~16ms intervals (60fps).
    Starts slow, accelerates in the middle, decelerates at the end.
    """
    # Get current mouse position (default to a random start point)
    start_x = random.uniform(100, 800)
    start_y = random.uniform(100, 400)

    # Two random control points for the Bezier curve
    cp1_x = start_x + random.uniform(-50, 200)
    cp1_y = start_y + random.uniform(-100, 100)
    cp2_x = target_x + random.uniform(-100, 50)
    cp2_y = target_y + random.uniform(-100, 50)

    frames = settings.mouse_frames
    frame_delay = 16 / 1000  # ~60fps

    for i in range(frames + 1):
        t = i / frames
        # Ease-in-out: slow start, fast middle, slow end
        eased_t = 0.5 * (1 - math.cos(math.pi * t))
        x, y = _bezier_point(
            eased_t,
            (start_x, start_y),
            (cp1_x, cp1_y),
            (cp2_x, cp2_y),
            (target_x, target_y),
        )
        await page.mouse.move(x, y)
        await asyncio.sleep(frame_delay)


async def human_click(
    page: Page,
    selector: str,
    settings: AntiDetectionSettings,
) -> None:
    """Click an element with human-like mouse movement."""
    element = await page.query_selector(selector)
    if element is None:
        raise ElementNotFoundError(f"Element not found: {selector}")

    box = await element.bounding_box()
    if box is None:
        raise ElementNotFoundError(f"Element has no bounding box: {selector}")

    # Add slight position variance (humans don't click exact center)
    target_x = box["x"] + box["width"] / 2 + random.uniform(-3, 3)
    target_y = box["y"] + box["height"] / 2 + random.uniform(-3, 3)

    await human_mouse_move(page, target_x, target_y, settings)
    await asyncio.sleep(random.uniform(0.1, 0.3))
    await page.mouse.click(target_x, target_y)
    await human_sleep(settings)


async def human_type(
    page: Page,
    selector: str,
    text: str,
    settings: AntiDetectionSettings,
) -> None:
    """Type text character-by-character with human-like timing."""
    element = await page.query_selector(selector)
    if element is None:
        raise ElementNotFoundError(f"Element not found: {selector}")

    await element.click()
    await asyncio.sleep(random.uniform(0.2, 0.5))

    for char in text:
        await page.keyboard.type(char)
        delay = random.uniform(
            settings.typing_delay_min / 1000,
            settings.typing_delay_max / 1000,
        )
        await asyncio.sleep(delay)

        # Occasional backspace + retype (human correction)
        if random.random() < settings.backspace_probability:
            await page.keyboard.press("Backspace")
            await asyncio.sleep(random.uniform(0.1, 0.3))
            await page.keyboard.type(char)
            await asyncio.sleep(delay)


async def human_scroll(
    page: Page,
    settings: AntiDetectionSettings,
    scroll_count: int = 3,
) -> None:
    """Scroll the page with human-like patterns.

    Humans scroll, pause to read, sometimes scroll back up,
    then continue scrolling down.
    """
    for i in range(scroll_count):
        # Scroll down a random amount
        scroll_amount = random.randint(300, 800)
        await page.mouse.wheel(0, scroll_amount)

        # Pause to "read"
        pause = random.uniform(settings.scroll_pause_min, settings.scroll_pause_max)
        await asyncio.sleep(pause)

        # Occasionally scroll back up (something caught the eye)
        if random.random() < settings.scroll_back_probability:
            back_amount = random.randint(100, 300)
            await page.mouse.wheel(0, -back_amount)
            await asyncio.sleep(random.uniform(1, 3))
            # Then continue scrolling down
            await page.mouse.wheel(0, back_amount + random.randint(100, 200))
            await asyncio.sleep(random.uniform(1, 2))


async def random_idle_action(
    page: Page,
    settings: AntiDetectionSettings,
) -> None:
    """Perform a random idle action to appear more human.

    Sometimes move the mouse, sometimes just wait.
    """
    action = random.choice(["move", "wait", "scroll_slightly"])

    if action == "move":
        x = random.uniform(200, 1000)
        y = random.uniform(200, 500)
        await human_mouse_move(page, x, y, settings)
    elif action == "scroll_slightly":
        await page.mouse.wheel(0, random.randint(50, 150))
        await asyncio.sleep(random.uniform(1, 3))
    else:
        await asyncio.sleep(random.uniform(2, 5))


class ElementNotFoundError(Exception):
    """Raised when an element is not found on the page."""
    pass
