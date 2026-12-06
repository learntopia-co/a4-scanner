#!/usr/bin/env python3
"""E2E 검증용 '비스듬히 찍은 A4 서류' 이미지 2장을 만듭니다."""

import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")
FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
FONT_BOLD = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Bold.otf" if os.path.exists(
    "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Bold.otf"
) else FONT

PAGE_W, PAGE_H = 900, 1273


def font(size, bold=False):
    return ImageFont.truetype(FONT_BOLD if bold else FONT, size)


def make_page(variant: int) -> Image.Image:
    page = Image.new("RGB", (PAGE_W, PAGE_H), (252, 251, 248))
    d = ImageDraw.Draw(page)

    d.text((70, 70), "강의 의뢰서", font=font(48, True), fill=(20, 24, 33))
    d.line((70, 132, 830, 132), fill=(30, 34, 44), width=3)
    d.text((70, 150), "2026학년도 하반기 직무연수 · 런토피아", font=font(22), fill=(70, 76, 90))

    body = [
        "1. 연수 개요",
        "   · 과정명: 생성형 AI 활용 수업 설계 실습",
        "   · 대상: 초·중등 교원 30명   · 일시: 2026. 12. 18.(금) 13:00~17:00",
        "   · 장소: 서울특별시교육청 연수원 3강의실",
        "",
        "2. 강사 정보",
        "   · 성명: 최태영   · 소속: 런토피아",
        "   · 연락처: 010-9450-5540   · 이메일: learntopiaco@gmail.com",
        "",
        "3. 요청 사항",
        "   · 실습용 노트북 지참 여부를 사전에 안내해 주시기 바랍니다.",
        "   · 강의 자료는 연수 3일 전까지 이메일로 제출해 주세요.",
        "   · 당일 리허설은 12시 30분부터 진행됩니다.",
        "",
        "4. 강사료 지급",
        "   · 지급액: 금 800,000원 (세금계산서 발행)",
        "   · 지급일: 연수 종료 후 14일 이내",
    ]
    y = 190
    for line in body:
        bold = line.strip().startswith(("1.", "2.", "3.", "4."))
        d.text((70, y), line, font=font(21, bold), fill=(18, 22, 31) if bold else (45, 50, 62))
        y += 34

    # 표
    top = y + 24
    d.rectangle((70, top, 830, top + 160), outline=(90, 100, 120), width=2)
    for i in range(1, 4):
        d.line((70, top + i * 40, 830, top + i * 40), fill=(120, 130, 148), width=1)
    d.line((250, top, 250, top + 160), fill=(120, 130, 148), width=1)
    rows = ["구분", "세부 내용", "비고"]
    for i, label in enumerate(rows):
        d.text((86, top + 10 + i * 40), label, font=font(19, True), fill=(30, 36, 48))
        d.text((270, top + 10 + i * 40), "연수 운영" if i == 0 else "확인 완료", font=font(19), fill=(60, 66, 80))
        d.text((700, top + 10 + i * 40), "필수" if i == 0 else "-", font=font(19), fill=(60, 66, 80))

    # 서명·도장
    d.text((70, top + 220), "위와 같이 강의를 의뢰합니다.", font=font(22), fill=(35, 40, 52))
    d.text((520, top + 290), "런토피아 대표 최태영", font=font(21), fill=(40, 46, 58))
    d.ellipse((680, top + 250, 780, top + 350), outline=(200, 52, 52), width=5)
    d.text((704, top + 288), "직인", font=font(24, True), fill=(200, 52, 52))

    if variant == 2:
        d.text((70, PAGE_H - 46), "※ 본 문서는 E2E 검증용 두 번째 페이지입니다.", font=font(19), fill=(80, 86, 100))

    # 조명 불균일(왼쪽 밝고 오른쪽 살짝 어둡게)
    grad = np.linspace(1.0, 0.86, PAGE_W).reshape(1, PAGE_W, 1)
    arr = np.asarray(page).astype(np.float32) * grad
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def perspective_coeffs(quad, size):
    """출력 quad → 입력 사각형(size) 매핑 계수."""
    w, h = size
    dst = [(0, 0), (w, 0), (w, h), (0, h)]
    A, b = [], []
    for (x, y), (u, v) in zip(quad, dst):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        b.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        b.append(v)
    return np.linalg.solve(np.array(A, dtype=np.float64), np.array(b, dtype=np.float64))


def compose(page: Image.Image, quad, out_size):
    bg = Image.new("RGB", out_size, (34, 38, 46))
    # 배경 질감
    noise = np.random.default_rng(7).normal(0, 6, (out_size[1], out_size[0], 1))
    bg_arr = np.asarray(bg).astype(np.float32) + noise
    bg = Image.fromarray(np.clip(bg_arr, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(bg)

    # 그림자
    shadow = Image.new("L", out_size, 0)
    ImageDraw.Draw(shadow).polygon([(x + 14, y + 18) for x, y in quad], fill=150)
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    bg.paste(Image.new("RGB", out_size, (10, 12, 16)), (0, 0), shadow)

    coeffs = perspective_coeffs(quad, page.size)
    warped = page.transform(out_size, Image.PERSPECTIVE, coeffs, Image.BICUBIC)
    mask = Image.new("L", page.size, 255).transform(out_size, Image.PERSPECTIVE, coeffs, Image.BICUBIC)
    mask = mask.point(lambda v: 255 if v > 60 else v)
    bg.paste(warped, (0, 0), mask)
    return bg


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    out_size = (1400, 1800)
    quads = [
        [(230, 260), (1180, 150), (1290, 1620), (120, 1520)],
        [(320, 150), (1300, 300), (1150, 1660), (90, 1500)],
    ]
    for i, quad in enumerate(quads, start=1):
        img = compose(make_page(i), quad, out_size)
        path = os.path.join(OUT_DIR, f"doc{i}.png")
        img.save(path, quality=92)
        print(path, img.size)


if __name__ == "__main__":
    main()
