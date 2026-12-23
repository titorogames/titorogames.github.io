"""제목용 글꼴을 사이트에 실제로 쓰는 글자만 남겨 fonts/*.woff2 로 줄인다.
i18n.json 이나 games.json 의 글을 바꾸면 다시 실행한다.
  python tools/subset_fonts.py <ttf 폴더>
ttf 폴더에 넣을 파일 (모두 Google Fonts, OFL):
  Fredoka.ttf, Jua-Regular.ttf, MPLUSRounded1c-ExtraBold.ttf, ZCOOLKuaiLe-Regular.ttf"""
import json, pathlib, sys
from fontTools import subset

root = pathlib.Path(__file__).resolve().parent.parent
src = pathlib.Path(sys.argv[1])
i18n = json.loads((root / 'i18n.json').read_text('utf-8'))
games = json.loads((root / 'games.json').read_text('utf-8'))
ascii_ = ''.join(map(chr, range(32, 127))) + '©·–—’“”…'


def text(lang):
    return ascii_ + ''.join(i18n[lang].values()) + ''.join(g[f].get(lang, '') for g in games for f in ('name', 'tagline', 'genre', 'hook'))


for ttf, out, chars in (
    ('Fredoka.ttf', 'fredoka', ascii_),
    ('Jua-Regular.ttf', 'jua-ko', text('ko')),
    ('MPLUSRounded1c-ExtraBold.ttf', 'mplus-ja', text('ja')),
    ('ZCOOLKuaiLe-Regular.ttf', 'kuaile-zh', text('zh')),
):
    opt = subset.Options(flavor='woff2', layout_features=['*'])
    font = subset.load_font(str(src / ttf), opt)
    s = subset.Subsetter(opt)
    s.populate(text=chars)
    s.subset(font)
    dst = root / 'fonts' / f'{out}.woff2'
    subset.save_font(font, str(dst), opt)
    missing = set(chars) - set(map(chr, font.getBestCmap()))
    print(f'{dst.name}: {dst.stat().st_size // 1024} KB, missing {len(missing)}')
