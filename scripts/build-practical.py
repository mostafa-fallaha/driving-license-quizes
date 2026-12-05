#!/usr/bin/env python3
"""Build the practical study guide from its Markdown source using cmark-gfm and FFmpeg."""

import json
from pathlib import Path
import re
import struct
import subprocess


ROOT = Path(__file__).resolve().parents[1]
MATERIALS = ROOT / "materials"
ASSETS = ROOT / "dist" / "assets"
IMAGE_DIRECTORY = ASSETS / "practical"
ANSWER_PREFIX = "**الجواب** — "
TOPIC_CATEGORIES = {
    "equipment": (
        "أوراق السائق والسيارة",
        "غراض بصندوق السيارة",
        "زيت المحرّك وزيت الفيتاس",
        "المسّاحات وفلتر الهوا والمكيّف والردياتير",
        "البطّارية والفيوزات وزيت الفرام والدينامو",
        "الفحوصات الدورية والإطارات",
    ),
    "controls": (
        "خطوط تسخين الزجاج الخلفي",
        "أضوية السيارة الخلفية",
        "أضوية السيارة الأمامية",
        "تشغيل الأضوية شمال المقود",
        "المسّاحات يمين المقود",
        "عدّادات التابلو",
        "لمبات التابلو",
    ),
    "emergencies": (
        "ارتفاع حرارة المحرّك",
        "ضوّ البطارية",
        "التوقّف الاضطراري",
        "طفّاية الحريق",
        "التصرّف بعد حادث",
    ),
    "road": (
        "سلامة الأطفال",
        "علامات سطح الطريق",
        "الأفضلية عند التقاطع والمستديرة",
        "سرعة الأوتوستراد ومسافة الأمان",
    ),
}


def publish_image(match):
    name, alt = match.groups()
    source = MATERIALS / "images" / f"{name}.png"
    with source.open("rb") as image:
        image.seek(16)
        width, height = struct.unpack(">II", image.read(8))

    IMAGE_DIRECTORY.mkdir(parents=True, exist_ok=True)
    subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(source),
        "-frames:v", "1", "-c:v", "libwebp", "-quality", "86",
        str(IMAGE_DIRECTORY / f"{name}.webp"),
    ], check=True)

    url = f"assets/practical/{name}.webp"
    return (
        f'<a class="practical-image" href="{url}">'
        f'<img src="{url}" alt="{alt}" loading="lazy" decoding="async" '
        f'width="{width}" height="{height}"></a>'
    )


def render_answer(markdown):
    html = subprocess.run(["cmark-gfm"], input=markdown, text=True, capture_output=True, check=True).stdout
    return re.sub(r'<img src="images/([a-z0-9-]+)\.png" alt="([^"]*)" />', publish_image, html).strip()


def build():
    categories = {topic: category for category, topics in TOPIC_CATEGORIES.items() for topic in topics}
    markdown = (MATERIALS / "delne-w-khaberne.md").read_text(encoding="utf-8")
    sections = re.split(r"^## (.+)\n", markdown, flags=re.MULTILINE)[1:]
    topics = []
    for title, section in zip(sections[::2], sections[1::2]):
        lead, *entries = re.split(r"^\*\*السؤال\*\* — (.+)\n", section, flags=re.MULTILINE)
        if lead.strip() or not entries:
            raise ValueError(f"Expected questions under {title}")

        questions = []
        for prompt, answer in zip(entries[::2], entries[1::2]):
            answer = answer.strip()
            if not answer.startswith(ANSWER_PREFIX):
                raise ValueError(f"Missing answer for {prompt}")
            questions.append({"prompt": prompt, "answer": render_answer(answer.removeprefix(ANSWER_PREFIX))})
        topics.append({"title": title, "category": categories[title], "questions": questions})

    (ASSETS / "practical.js").write_text(
        "// Generated from materials/delne-w-khaberne.md by scripts/build-practical.py.\n"
        f"const practicalTopics = {json.dumps(topics, ensure_ascii=False, indent=2)};\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    build()
