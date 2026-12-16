#!/bin/sh
# Pone la fecha y hora actual como version en cada enlace a css y js.
# Córrelo ANTES de subir a GitHub cada vez que cambies algo: así el
# navegador ve una direccion distinta y se baja el archivo nuevo solo.
python3 - <<'PY'
import re, pathlib, datetime
V = datetime.datetime.now().strftime("%Y%m%d%H%M")
pat = [
  (r'(href="css/[\w.-]+\.css)(\?v=[\w]+)?(")',  lambda m: m.group(1)+"?v="+V+m.group(3)),
  (r'(src="js/[\w.-]+\.js)(\?v=[\w]+)?(")',     lambda m: m.group(1)+"?v="+V+m.group(3)),
  (r'(from\s+"\./(?:js/)?[\w.-]+\.js)(\?v=[\w]+)?(")', lambda m: m.group(1)+"?v="+V+m.group(3)),
]
for f in ["index.html","app.html"] + [str(p) for p in pathlib.Path("js").glob("*.js")]:
    p = pathlib.Path(f); t = p.read_text(encoding="utf8"); n = t
    for r, fn in pat: n = re.sub(r, fn, n)
    if n != t: p.write_text(n, encoding="utf8"); print("versionado:", f)
print("VERSION =", V)
PY
