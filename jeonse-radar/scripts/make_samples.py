#!/usr/bin/env python3
"""Render the synthetic specimen documents used by the bundled demo.

Everything here is fictional: the parties, the property and the amounts are invented,
and every page carries a SYNTHETIC SPECIMEN watermark. They exist so anyone can try
Jeonse Radar without uploading a real contract.
"""
from __future__ import annotations

import os
from typing import List, Tuple

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "static", "sample")
FONT_DIR = "/usr/share/fonts/pickle-hwp"
SANS = os.path.join(FONT_DIR, "NotoSansCJKkr-Regular.ttf")
SERIF = os.path.join(FONT_DIR, "NotoSerifCJKkr-Regular.ttf")
# Fallback for machines without the pickle font folder
if not os.path.exists(SANS):
    SANS = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
if not os.path.exists(SERIF):
    SERIF = SANS

W, H = 1240, 1754
INK = (24, 26, 30)
GREY = (110, 116, 126)
RULE = (60, 64, 72)
PAPER = (253, 252, 248)


def f(size: int, serif: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(SERIF if serif else SANS, size)


def new_page() -> Tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGB", (W, H), PAPER)
    draw = ImageDraw.Draw(img)
    # faint specimen watermark
    mark = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    md = ImageDraw.Draw(mark)
    wm_font = f(120, serif=True)
    for y in range(260, H, 520):
        for x in range(-340, W, 760):
            tile = Image.new("RGBA", (900, 220), (0, 0, 0, 0))
            ImageDraw.Draw(tile).text((10, 10), "SYNTHETIC SPECIMEN", font=f(64, serif=True), fill=(200, 70, 70, 46))
            tile = tile.rotate(24, expand=True)
            mark.alpha_composite(tile, (x, y))
    img.paste(mark, (0, 0), mark)
    draw = ImageDraw.Draw(img)
    draw.rectangle([44, 44, W - 44, H - 44], outline=RULE, width=3)
    return img, draw


def text(draw: ImageDraw.ImageDraw, xy, s: str, size: int = 26, fill=INK, serif: bool = False,
         anchor: str = "la", spacing: int = 8, width: int | None = None):
    font = f(size, serif)
    if width:
        draw.multiline_text(xy, s, font=font, fill=fill, anchor=anchor, spacing=spacing, align="left")
    else:
        draw.text(xy, s, font=font, fill=fill, anchor=anchor)


def rule(draw: ImageDraw.ImageDraw, y: int, x0: int = 80, x1: int = W - 80, width: int = 2):
    draw.line([(x0, y), (x1, y)], fill=RULE, width=width)


def row(draw, y: int, label: str, value: str, label_w: int = 230, size: int = 26, x0: int = 84):
    text(draw, (x0, y), label, size - 2, GREY)
    text(draw, (x0 + label_w, y), value, size)
    return y + 52


# ---------------------------------------------------------------------------

def contract_page_1() -> Image.Image:
    img, d = new_page()
    text(d, (W / 2, 110), "주택 임대차 계약서", 54, serif=True, anchor="ma")
    text(d, (W / 2, 182), "SYNTHETIC SPECIMEN — 실제 계약서가 아닌 샘플입니다", 22, fill=(180, 60, 60), anchor="ma")
    rule(d, 228)

    y = 262
    text(d, (84, y), "계약 당사자", 30, serif=True); y += 54
    y = row(d, y, "임대인 성명", "김철수")
    y = row(d, y, "주민등록번호", "700101-1******")
    y = row(d, y, "주    소", "서울특별시 영등포구 선유로 100, 3층")
    y += 20
    y = row(d, y, "임차인 성명", "이영희")
    y = row(d, y, "주민등록번호", "010101-5******")
    y = row(d, y, "주    소", "서울특별시 마포구 월드컵로 10, 201호")
    y += 16
    rule(d, y); y += 30

    text(d, (84, y), "임대차 목적물", 30, serif=True); y += 54
    y = row(d, y, "소    재    지", "서울특별시 영등포구 선유로 100, 101동 1203호")
    y = row(d, y, "건물 내역", "아파트 · 전용면적 59.82㎡")
    y += 16
    rule(d, y); y += 30

    text(d, (84, y), "계약 내용", 30, serif=True); y += 58
    text(d, (84, y), "제1조 (보증금) 임대인은 위 부동산에 관하여 보증금을", 26); y += 42
    text(d, (84, y), "        금 이억오천만 원정 (₩250,000,000)으로 정한다.", 26); y += 64
    text(d, (84, y), "제2조 (차임) 월 차임은 없으며, 관리비는 임차인이 부담한다.", 26); y += 46
    text(d, (84, y), "제3조 (임대차 기간) 2026년 12월 30일부터 2028년 12월 29일까지", 26); y += 42
    text(d, (84, y), "        (24개월)로 한다.", 26); y += 64
    text(d, (84, y), "제4조 (지급 일정) 계약금 금 25,000,000원은 2026년 12월 20일에,", 26); y += 42
    text(d, (84, y), "        잔금 금 225,000,000원은 2026년 12월 30일에 각 지급한다.", 26); y += 64
    text(d, (84, y), "제5조 (특약사항) 별지 제2쪽에 기재된 특약사항을 포함한다.", 26); y += 90

    text(d, (W / 2, y), "2026년 12월 20일", 30, serif=True, anchor="ma"); y += 80
    text(d, (160, y), "임대인 :  김철수   (서명)", 28)
    text(d, (700, y), "임차인 :  이영희   (서명)", 28)

    text(d, (W / 2, H - 110), "— 1 / 2 —", 22, fill=GREY, anchor="ma")
    return img


def contract_page_2() -> Image.Image:
    img, d = new_page()
    text(d, (W / 2, 110), "특 약 사 항", 54, serif=True, anchor="ma")
    text(d, (W / 2, 182), "SYNTHETIC SPECIMEN — 실제 계약서가 아닌 샘플입니다", 22, fill=(180, 60, 60), anchor="ma")
    rule(d, 228)

    clauses = [
        ("제1조", "임대인과 임차인은 본 계약의 내용을 성실히 이행한다."),
        ("제2조", "계약기간 만료 시 보증금의 반환은 임대인의 자금 사정에 따라 최대 3개월까지 연기될 수 있으며, 임차인은 이에 동의한다."),
        ("제3조", "임차인은 계약 종료 시 도배·장판 교체, 청소 및 모든 원상복구 비용을 전액 부담한다."),
        ("제4조", "임차인은 임대인의 근저당권 설정 및 추가 담보 제공에 대하여 이의를 제기하지 않는다."),
        ("제5조", "전입신고 및 확정일자는 잔금 지급 후 임대인이 대리하여 처리한다."),
        ("제6조", "임차인은 임대인의 사전 동의 없이 전대하거나 임차권을 양도할 수 없다."),
        ("제7조", "계약이 중도 해지되는 경우 중개보수는 임차인이 전액 부담한다."),
    ]
    y = 270
    for number, body in clauses:
        text(d, (84, y), f"{number}", 27, serif=True)
        # wrap body to ~46 chars per line
        lines = [body[i:i + 40] for i in range(0, len(body), 40)]
        for i, line in enumerate(lines):
            text(d, (200, y + i * 44), line, 27)
        y += 44 * len(lines) + 26
        rule(d, y - 8, 84, W - 84, 1)

    text(d, (84, y + 40), "위 특약사항을 확인하였습니다.", 26)
    text(d, (W / 2, y + 110), "2026년 12월 20일", 30, serif=True, anchor="ma")
    text(d, (160, y + 180), "임대인 :  김철수   (서명)", 28)
    text(d, (700, y + 180), "임차인 :  이영희   (서명)", 28)
    text(d, (W / 2, H - 110), "— 2 / 2 —", 22, fill=GREY, anchor="ma")
    return img


def registry_extract() -> Image.Image:
    img, d = new_page()
    text(d, (W / 2, 100), "등기사항전부증명서 (말소사항 포함)", 40, serif=True, anchor="ma")
    text(d, (W / 2, 162), "SYNTHETIC SPECIMEN — 실제 등기부등본이 아닌 샘플입니다", 22, fill=(180, 60, 60), anchor="ma")
    rule(d, 204)

    y = 236
    d.rectangle([84, y, W - 84, y + 44], fill=(238, 236, 228))
    text(d, (100, y + 8), "【 표 제 부 】", 26)
    y += 62
    y = row(d, y, "표시번호", "1")
    y = row(d, y, "접수", "2019년 5월 20일")
    y = row(d, y, "소재지", "서울특별시 영등포구 선유로 100, 101동 1203호")
    y = row(d, y, "건물내역", "철근콘크리트조 아파트 59.82㎡")
    y += 20

    d.rectangle([84, y, W - 84, y + 44], fill=(238, 236, 228))
    text(d, (100, y + 8), "【 갑 구 】 (소유권에 관한 사항)", 26)
    y += 62
    text(d, (100, y), "순위번호  1", 25); y += 40
    text(d, (140, y), "소유권보존", 25); y += 40
    text(d, (140, y), "2019년 5월 20일  (접수 제12345호)", 24, fill=GREY); y += 42
    text(d, (140, y), "소  유  자    김현주    (700101-2******)", 27); y += 74

    d.rectangle([84, y, W - 84, y + 44], fill=(238, 236, 228))
    text(d, (100, y + 8), "【 을 구 】 (소유권 이외의 권리에 관한 사항)", 26)
    y += 62
    text(d, (100, y), "순위번호  1", 25); y += 40
    text(d, (140, y), "근저당권설정", 25); y += 40
    text(d, (140, y), "2025년 3월 14일  (접수 제22222호)", 24, fill=GREY); y += 42
    text(d, (140, y), "채권최고액    금 이억사천만 원 (₩240,000,000)", 27); y += 44
    text(d, (140, y), "채  무  자    김현주", 26); y += 42
    text(d, (140, y), "근저당권자    ○○은행", 26); y += 62
    rule(d, y, 100, W - 100, 1); y += 30

    text(d, (100, y), "순위번호  2", 25); y += 40
    text(d, (140, y), "가압류", 25); y += 40
    text(d, (140, y), "2025년 11월 2일  (접수 제33333호)", 24, fill=GREY); y += 42
    text(d, (140, y), "청구금액    금 삼천오백만 원 (₩35,000,000)", 27); y += 44
    text(d, (140, y), "채  권  자    △△캐피탈 주식회사", 26); y += 42
    text(d, (140, y), "채  무  자    김현주", 26); y += 60

    text(d, (W / 2, H - 110), "— 인터넷등기소 발급 샘플 —", 22, fill=GREY, anchor="ma")
    return img


def main() -> int:
    os.makedirs(OUT, exist_ok=True)
    pages = {
        "contract_p1.png": contract_page_1(),
        "contract_p2.png": contract_page_2(),
        "registry.png": registry_extract(),
    }
    for name, img in pages.items():
        path = os.path.join(OUT, name)
        img.save(path, "PNG", optimize=True)
        print("wrote", path, img.size)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
