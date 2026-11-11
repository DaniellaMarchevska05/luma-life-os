from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.db import Record, index_record
from app.models import COLLECTIONS, Profile


async def seed(db: AsyncSession, demo_data: bool) -> None:
    if await db.get(Record, "profile"):
        return
    db.add(Record(id="profile", collection="profile", data=Profile().model_dump(mode="json")))
    if not demo_data:
        return
    today = datetime.now(ZoneInfo("Europe/Prague")).date()
    start = datetime.combine(today, datetime.min.time(), tzinfo=ZoneInfo("Europe/Prague"))
    samples: dict[str, list[dict[str, object]]] = {
        "tasks": [
            {
                "title": "Finish the portfolio case study",
                "priority": "high",
                "due_date": str(today),
                "category": "Work",
            },
            {
                "title": "Pick up flowers for the apartment",
                "priority": "low",
                "due_date": str(today),
                "category": "Personal",
            },
            {
                "title": "Book a weekend pottery class",
                "priority": "medium",
                "due_date": str(today + timedelta(days=2)),
                "category": "Personal",
            },
            {"title": "Send the project proposal", "completed": True, "category": "Work"},
        ],
        "events": [
            {
                "title": "Design studio catch-up",
                "start": (start + timedelta(hours=10)).isoformat(),
                "end": (start + timedelta(hours=11)).isoformat(),
                "color": "lavender",
            },
            {
                "title": "Pilates at Vinohrady",
                "start": (start + timedelta(hours=17, minutes=30)).isoformat(),
                "end": (start + timedelta(hours=18, minutes=30)).isoformat(),
                "color": "sage",
            },
            {
                "title": "Dinner with Klára",
                "start": (start + timedelta(days=1, hours=19)).isoformat(),
                "end": (start + timedelta(days=1, hours=21)).isoformat(),
                "color": "peach",
            },
        ],
        "habits": [
            {
                "title": "Morning movement",
                "color": "sage",
                "days": [str(today - timedelta(days=i)) for i in (1, 2, 3, 5)],
            },
            {
                "title": "Read 20 pages",
                "color": "lavender",
                "days": [str(today - timedelta(days=i)) for i in (0, 1, 3)],
            },
            {
                "title": "A little time outside",
                "color": "butter",
                "days": [str(today - timedelta(days=i)) for i in (1, 2, 4)],
            },
        ],
        "books": [
            {
                "title": "The Creative Act",
                "author": "Rick Rubin",
                "pages": 186,
                "total_pages": 432,
                "color": "butter",
            },
            {
                "title": "A Psalm for the Wild-Built",
                "author": "Becky Chambers",
                "pages": 72,
                "total_pages": 160,
                "color": "sage",
            },
            {
                "title": "The Art of Noticing",
                "author": "Rob Walker",
                "pages": 256,
                "total_pages": 256,
                "status": "finished",
                "color": "peach",
            },
        ],
        "measurements": [
            {
                "date": str(today - timedelta(days=7 * i)),
                "waist": 70 + i * 0.4,
                "hips": 94 + i * 0.2,
                "glutes": 98 + i * 0.3,
            }
            for i in range(4)
        ],
        "workouts": [
            {"date": str(today - timedelta(days=1)), "title": "Morning Pilates", "duration": 45},
            {"date": str(today - timedelta(days=3)), "title": "Letná park walk", "duration": 60},
        ],
        "stickers": [
            {
                "title": "A gentle reminder",
                "content": "Make room for the things that make you feel like yourself.",
                "color": "butter",
                "x": 24,
                "y": 20,
                "rotation": -2,
            },
            {
                "title": "Weekend ideas",
                "content": "Farmers market at Náplavka\nCoffee and a long walk\nTry a new recipe",
                "color": "sage",
                "x": 280,
                "y": 70,
                "rotation": 2,
            },
            {
                "title": "On my mind",
                "content": "A quieter morning. A little more creating.",
                "color": "lavender",
                "x": 520,
                "y": 30,
                "rotation": -1,
            },
        ],
        "wishlist": [
            {
                "title": "Everyday ceramic mug",
                "query": "handmade ceramic mug",
                "max_price": 35,
                "category": "Home",
            },
            {
                "title": "A good reading lamp",
                "query": "warm reading lamp",
                "max_price": 90,
                "category": "Home",
            },
            {
                "title": "A little Xmas tree",
                "query": "small artificial Christmas tree",
                "max_price": 40,
                "category": "Home",
            },
            {
                "title": "Christmas pillow",
                "query": "Christmas embroidered pillow",
                "max_price": 20,
                "category": "Home",
            },
        ],
        "focus_sessions": [
            {
                "started_at": (datetime.now(UTC) - timedelta(days=1)).isoformat(),
                "duration": 25,
                "completed": True,
            }
        ],
    }
    for collection, items in samples.items():
        for i, item in enumerate(items):
            row = Record(
                id=f"sample-{collection}-{i + 1}",
                collection=collection,
                data=COLLECTIONS[collection].model_validate(item).model_dump(mode="json"),
            )
            db.add(row)
            await index_record(db, row)
