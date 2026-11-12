"""Fictional secondhand examples. Prices are illustrative, never live offers."""

CATALOGUE = [
    {
        "id": "01",
        "title": "Stoneware coffee mug",
        "brand": "Studio pottery",
        "category": "Home",
        "price": 18,
        "condition": "Very good",
        "tags": "handmade ceramic mug coffee",
    },
    {
        "id": "02",
        "title": "Cream mushroom table lamp",
        "brand": "Unbranded",
        "category": "Home",
        "price": 24,
        "condition": "Good",
        "tags": "cream mushroom table lamp warm reading light",
    },
    {
        "id": "04",
        "title": "Dusty rose knit cardigan",
        "brand": "Unbranded",
        "category": "Clothing",
        "price": 32,
        "condition": "Very good",
        "tags": "dusty rose cardigan knit sweater",
    },
    {
        "id": "05",
        "title": "Chestnut crossbody bag",
        "brand": "Unbranded",
        "category": "Accessories",
        "price": 45,
        "condition": "Good",
        "tags": "chestnut brown bag crossbody everyday",
    },
    {
        "id": "19",
        "title": "Small artificial Christmas tree",
        "brand": "Unbranded",
        "category": "Home",
        "price": 28,
        "condition": "Very good",
        "tags": "christmas xmas tree festive artificial fir",
    },
    {
        "id": "20",
        "title": "Christmas embroidered pillow",
        "brand": "Unbranded",
        "category": "Home",
        "price": 14,
        "condition": "Very good",
        "tags": "christmas xmas pillow cushion festive embroidered",
    },
]

# Explicit product identities prevent category/seasonal keyword false positives.
# Match compound products before generic nouns (a book stand is not a book).
FAMILY_ALIASES: dict[str, tuple[str, ...]] = {
    "book_stand": ("book stand", "book holder", "reading stand"),
    "yoga_block": ("yoga block", "yoga blocks"),
    "resistance_band": ("resistance band", "resistance bands", "pilates bands"),
    "tree": ("tree", "trees", "fir"),
    "pillow": ("pillow", "pillows", "cushion", "cushions"),
    "mug": ("mug", "mugs", "cup", "cups"),
    "lamp": ("lamp", "lamps"),
    "cardigan": ("cardigan", "cardigans"),
    "bag": ("bag", "bags", "tote", "crossbody"),
    "bottle": ("bottle", "bottles"),
    "vase": ("vase", "vases"),
    "scarf": ("scarf", "scarves"),
    "sketchbook": ("sketchbook", "sketchbooks", "notebook", "notebooks"),
    "shirt": ("shirt", "shirts"),
    "book": ("book", "books", "paperback", "creative act", "psalm for the wild built"),
}

ITEM_FAMILIES = {
    "01": "mug",
    "02": "lamp",
    "04": "cardigan",
    "05": "bag",
    "19": "tree",
    "20": "pillow",
}

# Every catalogue item has its own matching sheet subject.
# Unsupported families have no catalogue entries and return no recommendations.
ITEM_IMAGES: dict[str, tuple[int, str]] = {
    "19": (0, "Sample illustration of a small Christmas tree; not a live listing"),
    "20": (1, "Sample illustration of a Christmas pillow; not a live listing"),
    "01": (2, "Sample illustration of a ceramic mug; not a live listing"),
    "02": (3, "Sample illustration of a cream mushroom table lamp; not a live listing"),
    "04": (4, "Sample illustration of a dusty rose knit cardigan; not a live listing"),
    "05": (5, "Sample illustration of a chestnut crossbody bag; not a live listing"),
}
