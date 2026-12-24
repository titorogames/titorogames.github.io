"""제목용 글꼴을 사이트 제목에 실제로 쓰는 글자만 남겨 fonts/*.woff2 로 줄인다.
lang/*.json 의 글을 바꾸면 다시 실행한다. 언어별로 빠진 글자와 빠진 번역도 알려 준다.
  python tools/subset_fonts.py <ttf 폴더>
ttf 폴더에 넣을 파일 (모두 Google Fonts, OFL):
  Fredoka.ttf, Jua-Regular.ttf, MPLUSRounded1c-ExtraBold.ttf, ZCOOLKuaiLe-Regular.ttf"""
import json, pathlib, re, sys
from fontTools import subset

root = pathlib.Path(__file__).resolve().parent.parent
src = pathlib.Path(sys.argv[1])
texts = {p.stem: json.loads(p.read_text('utf-8')) for p in sorted((root / 'lang').glob('*.json'))}
ascii_ = ''.join(map(chr, range(32, 127))) + '©·–—’“”…'
TITLES = ('allGames', 'heroTitle', 'navContact', 'comingSoon', 'ctaGooglePlay', 'ctaAppStore')
# 시스템 글꼴로 제목을 그리는 언어
SYSTEM = {'zh-Hant', 'th', 'hi', 'mr', 'ne', 'ur', 'ar', 'bn', 'ta', 'te', 'gu'}
css = (root / 'style.css').read_text('utf-8')
WORLD = set(re.findall(r':lang\((\w+)\)', re.search(r':is\((.*)\) \{ --display:"Titoro World"', css)[1]))
LATIN = set(texts) - WORLD - SYSTEM - {'ko', 'ja', 'zh'}


def chars(langs):
    out = ascii_
    for lang in langs:
        d = texts[lang]
        out += ''.join(d[k] for k in TITLES) + ''.join(g['name'] for g in d['games'].values())
    return out


def leaves(d, path=''):
    for k, v in d.items():
        yield from leaves(v, f'{path}{k}.') if isinstance(v, dict) else [(path + k, v)]


for ttf, out, langs in (
    ('Fredoka.ttf', 'fredoka', LATIN),
    ('Jua-Regular.ttf', 'jua-ko', ['ko']),
    ('MPLUSRounded1c-ExtraBold.ttf', 'mplus-ja', ['ja']),
    ('MPLUSRounded1c-ExtraBold.ttf', 'mplus-world', WORLD),
    ('ZCOOLKuaiLe-Regular.ttf', 'kuaile-zh', ['zh']),
):
    opt = subset.Options(flavor='woff2', layout_features=['*'])
    font = subset.load_font(str(src / ttf), opt)
    cmap = set(map(chr, font.getBestCmap()))
    for lang in sorted(langs):
        if missing := set(chars([lang])) - set(ascii_) - cmap:
            print(f'  {out}: {lang} 에 없는 글자 {"".join(sorted(missing))}')
    s = subset.Subsetter(opt)
    s.populate(text=chars(sorted(langs)))
    s.subset(font)
    dst = root / 'fonts' / f'{out}.woff2'
    subset.save_font(font, str(dst), opt)
    print(f'{dst.name}: {dst.stat().st_size // 1024} KB, {len(langs)} 언어')

english = dict(leaves(texts['en']))
for lang, d in texts.items():
    if missing := [k for k in english if not dict(leaves(d)).get(k)]:
        print(f'번역 빠짐 {lang}: {", ".join(missing)}')
print(f'언어 {len(texts)}개 확인')
