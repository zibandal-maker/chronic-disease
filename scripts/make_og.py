#!/usr/bin/env python3
"""
make_og.py — 공유 미리보기 이미지(og:image, 1200×630) 생성기

registry.json의 가이드마다 public/og/<id>.png 를, 홈용으로 public/og/default.png 를 만든다.
빌드(build.js)는 public/og/<id>.png 가 있으면 그 가이드의 og:image로 쓰고, 없으면 default.png 를 쓴다.
→ 새 가이드를 추가하고 이 스크립트를 안 돌려도 미리보기는 기본 이미지로 나온다.

사용:  python3 scripts/make_og.py --font-dir <Pretendard OTF 폴더> [--emoji-font <NotoColorEmoji.ttf>]
필요:  Pillow (pip install pillow), Pretendard 글꼴(Bold·SemiBold·Medium .otf)
이미지 글자: 제목은 registry seoTitle의 ' — ' 앞부분(없으면 title), 부제는 guideline.
"""
import argparse, json, os, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
W, H = 1200, 630
PAD = 80

def hex2rgb(h, fallback=(43, 93, 125)):
    try:
        h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
    except Exception:
        return fallback

def wrap(draw, text, font, maxw, maxlines):
    """한글은 글자 단위, 구분자(· — , 공백) 우선으로 줄바꿈."""
    lines, cur = [], ''
    tokens, buf = [], ''
    for ch in text:
        buf += ch
        if ch in ' ·,—/':
            tokens.append(buf); buf = ''
    if buf: tokens.append(buf)
    for t in tokens:
        if draw.textlength(cur + t, font=font) <= maxw:
            cur += t; continue
        if cur: lines.append(cur.rstrip())
        cur = t.lstrip()
        while draw.textlength(cur, font=font) > maxw:   # 토큰 하나가 너무 길면 글자 단위로 자름
            i = len(cur)
            while i > 1 and draw.textlength(cur[:i], font=font) > maxw: i -= 1
            lines.append(cur[:i]); cur = cur[i:]
    if cur.strip(): lines.append(cur.rstrip())
    if len(lines) > maxlines:
        lines = lines[:maxlines]
        last = lines[-1]
        while last and draw.textlength(last + '…', font=font) > maxw: last = last[:-1]
        lines[-1] = last.rstrip(' ·,') + '…'
    return lines

def emoji_img(emoji, font_path, size):
    if not font_path or not emoji: return None
    try:
        f = ImageFont.truetype(font_path, 109)          # NotoColorEmoji는 109px 고정 비트맵
        im = Image.new('RGBA', (160, 160), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d.text((80, 80), emoji, font=f, embedded_color=True, anchor='mm')
        bb = im.getbbox()
        if not bb: return None
        im = im.crop(bb)
        r = size / max(im.size)
        return im.resize((max(1, round(im.size[0]*r)), max(1, round(im.size[1]*r))), Image.LANCZOS)
    except Exception:
        return None

def render(out, headline, sub, tag, accent, emoji, chips, F, emoji_font, site_label):
    acc = hex2rgb(accent)
    im = Image.new('RGB', (W, H), (246, 248, 251))
    # 아주 옅은 세로 그라데이션
    top, bot = (247, 249, 252), (228, 233, 240)
    px = im.load()
    for y in range(H):
        c = tuple(round(top[i] + (bot[i]-top[i]) * y / H) for i in range(3))
        for x in range(W): px[x, y] = c
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 12], fill=acc)

    # 먼저 높이를 재서 위아래 가운데에 놓는다
    em = emoji_img(emoji, emoji_font, 88)
    hl_font = F['h1']
    maxw = W - PAD*2 - (110 if em else 0)
    while d.textlength(headline, font=hl_font) > maxw and hl_font.size > 52:
        hl_font = ImageFont.truetype(hl_font.path, hl_font.size - 4)
    hl_lines = wrap(d, headline, hl_font, maxw, 2)
    sub_lines = wrap(d, sub, F['sub'], W - PAD*2, 2 if chips else 3)
    total = (78 if tag else 0) + len(hl_lines) * (hl_font.size + 18) + 14 \
        + len(sub_lines) * (F['sub'].size + 14) + (78 if chips else 0)
    y = 12 + max(40, ((H - 92 - 12) - total) // 2)
    if tag:
        tw = d.textlength(tag, font=F['tag'])
        d.rounded_rectangle([PAD, y, PAD + tw + 36, y + 46], radius=23, fill=acc + (0,) if False else tuple(min(255, round(v*0.14 + 255*0.86)) for v in acc))
        d.text((PAD + 18, y + 23), tag, font=F['tag'], fill=tuple(round(v*0.8) for v in acc), anchor='lm')
        y += 78

    x0 = PAD
    if em:
        im.paste(em, (x0 + (88 - em.size[0]) // 2, y + (hl_font.size + 10 - em.size[1]) // 2 + 4), em)
        x0 += 110
    for ln in hl_lines:
        d.text((x0, y), ln, font=hl_font, fill=(26, 37, 48))
        y += hl_font.size + 18
    y += 14
    for ln in sub_lines:
        d.text((PAD, y), ln, font=F['sub'], fill=(80, 96, 110))
        y += F['sub'].size + 14
    if chips:
        y += 26; cx = PAD
        for c in chips:
            cw = d.textlength(c, font=F['chip']) + 36
            if cx + cw > W - PAD: break
            d.rounded_rectangle([cx, y, cx + cw, y + 52], radius=10, fill=(255, 255, 255), outline=(200, 210, 222), width=2)
            d.text((cx + 18, y + 26), c, font=F['chip'], fill=(38, 56, 78), anchor='lm')
            cx += cw + 14
    d.line([PAD, H - 92, W - PAD, H - 92], fill=(208, 216, 226), width=2)
    d.text((PAD, H - 50), site_label, font=F['foot'], fill=(110, 124, 138), anchor='lm')
    im.save(out, optimize=True)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--font-dir', required=True)
    ap.add_argument('--emoji-font', default='/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf')
    a = ap.parse_args()
    fp = lambda w: os.path.join(a.font_dir, f'Pretendard-{w}.otf')
    for w in ('Bold', 'SemiBold', 'Medium'):
        if not os.path.exists(fp(w)): sys.exit(f'글꼴 없음: {fp(w)}')
    F = {'h1': ImageFont.truetype(fp('Bold'), 76), 'sub': ImageFont.truetype(fp('Medium'), 32),
         'tag': ImageFont.truetype(fp('SemiBold'), 26), 'chip': ImageFont.truetype(fp('SemiBold'), 28),
         'foot': ImageFont.truetype(fp('Medium'), 26)}
    emoji_font = a.emoji_font if os.path.exists(a.emoji_font) else None
    reg = json.load(open(os.path.join(ROOT, 'src', 'registry.json'), encoding='utf-8'))
    meta = reg.get('meta', {})
    site = (meta.get('siteUrl') or '').replace('https://', '').replace('http://', '').rstrip('/')
    label = ' · '.join(x for x in [site, meta.get('siteName') or meta.get('title')] if x)
    out_dir = os.path.join(ROOT, 'public', 'og'); os.makedirs(out_dir, exist_ok=True)
    render(os.path.join(out_dir, 'default.png'), '한국 진료지침·심평원 급여 처방 가이드',
           meta.get('subtitle', ''), '', '#2b6cd4', '🩺', [], F, emoji_font, label)
    n = 1
    for g in reg['guides']:
        if g.get('external'): continue
        head = (g.get('seoTitle') or g['title']).split(' — ')[0].strip()
        render(os.path.join(out_dir, g['id'] + '.png'), head, g.get('guideline', ''), g.get('tag', ''),
               g.get('accent', '#2b5d7d'), g.get('emoji', ''), g.get('ogChips') or [], F, emoji_font, label)
        n += 1
    print(f'og 이미지 {n}장 → public/og/')

if __name__ == '__main__':
    main()
