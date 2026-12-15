#!/usr/bin/env python3
"""호남고(go/) 페이지를 호남중 페이지에서 만들어요. 두 학교는 같은 js·css를 쓰고(go/는 ../js, ../css),
학교마다 다른 것(js/site.js가 주소로 고름, go/data/firebase-config.js, go/data/school-honamgo.js, go/css/site.css, go/img)만 따로예요.
배포 전에 늘 실행: python3 tools/make-go.py  (go/의 index.html·request.html·check.html·data/version.json을 새로 씀)"""
import os, re, shutil
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_DATA = {'data/firebase-config.js'}  # 학교별 파일(go/data에 따로 있음)

def conv(s):
    s = s.replace('data/school-honam.js', 'data/school-honamgo.js')
    def src(m):
        attr, q, path = m.group(1), m.group(2), m.group(3)
        base = path.split('?')[0]
        if base.startswith(('js/', 'css/')) or (base.startswith('data/') and base not in LOCAL_DATA and 'school-honamgo' not in base):
            path = '../' + path
        return '%s=%s%s' % (attr, q, path)
    s = re.sub(r'(src|href)=(["\'])((?:js|css|data)/[^"\']+)', src, s)
    s = s.replace('img/favicon.svg', 'img/favicon-go.svg').replace('img/apple-touch-icon.png', 'img/apple-touch-icon-go.png')
    s = s.replace('호남중학교', '호남고등학교').replace('호남중', '호남고').replace('target="honam-request"', 'target="honamgo-request"')
    s = s.replace('<!-- 학교별 설정(호남고/호남고) -->', '<!-- 학교별 설정(호남중/호남고) -->')
    # 호남고만 쓰는 색·로고: 마지막 스타일시트 뒤에
    last = list(re.finditer(r'<link rel="stylesheet" href="[^"]+">', s))
    if last:
        e = last[-1].end(); v = re.search(r'\?v=(\d+)', last[-1].group(0))
        s = s[:e] + '\n<link rel="stylesheet" href="css/site.css?v=%s">' % (v.group(1) if v else '1') + s[e:]
    return s

for f in ['index.html', 'request.html', 'check.html']:
    with open(os.path.join(ROOT, f), encoding='utf-8') as h: s = h.read()
    out = '<!-- 이 파일은 tools/make-go.py가 ../' + f + '에서 만들어요. 여기서 고치지 말고 ../' + f + '를 고치세요 -->\n'
    s = s.replace('<!doctype html>\n', '<!doctype html>\n' + out, 1)
    with open(os.path.join(ROOT, 'go', f), 'w', encoding='utf-8') as h: h.write(conv(s))
shutil.copyfile(os.path.join(ROOT, 'data/version.json'), os.path.join(ROOT, 'go/data/version.json'))
print('go/ 페이지를 새로 만들었어요')
