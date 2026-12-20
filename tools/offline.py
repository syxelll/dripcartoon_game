"""Bundle the static game as one HTML file that also runs from file://."""

import base64
import json
import mimetypes
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"


def encode(data):
    return base64.b64encode(data).decode("ascii")


def mime(path):
    return mimetypes.guess_type(path)[0] or "application/octet-stream"


def data_url(path):
    return f"data:{mime(path)};base64,{encode(path.read_bytes())}"


def module_map():
    # Relative imports in a data: module have no base URL. Give each module
    # a bare specifier, using the same module instance for all cache suffixes.
    imports = {}
    pending = ["game.js"]
    while pending:
        path = pending.pop()
        if "dc/" + path in imports:
            continue

        def resolve(match):
            relative = match[1].partition("?")[0]
            child = posixpath.normpath(posixpath.join(posixpath.dirname(path), relative))
            pending.append(child)
            return f"from 'dc/{child}'"

        source = (ROOT / path).read_text(encoding="utf-8")
        source = re.sub(r"""\bfrom\s*['"](\.[^'"]+\.js(?:\?[^'"]*)?)['"]""", resolve, source)
        imports["dc/" + path] = "data:text/javascript;base64," + encode(source.encode())
    return json.dumps({"imports": imports}, separators=(",", ":"))


BOOTSTRAP = """
<script type="module">
import {DefaultLoadingManager} from 'dc/vendor/three.module.js';
const files = new Map();
DefaultLoadingManager.setURLModifier(path => {
  if (/^(blob|data):/.test(path)) return path;
  const key = new URL(path,document.baseURI).pathname.split('/assets/').pop();
  if (files.has(key)) return files.get(key);
  const data = document.getElementById('asset-'+key);
  if (!data) throw new Error('Missing offline asset: '+key);
  const binary = atob(data.textContent);
  const bytes = new Uint8Array(binary.length);
  for (let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes],{type:data.dataset.mime}));
  files.set(key,url);
  data.remove();
  return url;
});
await import('dc/game.js');
</script>
"""


def build(destination):
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="preload" [^>]+>', "", html)
    def stylesheet(match):
        css = (ROOT / match[1]).read_text(encoding="utf-8")
        return "<style>" + css + "</style>"

    html = re.sub(r'<link rel="stylesheet" href="([^"?]+)(?:\?[^"]*)?">', stylesheet, html)
    for path in [*ASSETS.glob("fonts/*.ttf"), *ASSETS.glob("portraits/*.png")]:
        key = path.relative_to(ROOT).as_posix()
        url = data_url(path)
        html = html.replace("./" + key, url).replace(key, url)

    before, after = re.split(r'<script type="module" src="\./game\.js[^"]*"></script>', html)
    with destination.open("w", encoding="utf-8") as out:
        out.write(before)
        for path in [ROOT / "vendor/THREE-LICENSE.txt", *sorted(ASSETS.glob("fonts/*.txt"))]:
            out.write('<script type="text/plain">' + path.read_text(encoding="utf-8") + "</script>\n")
        for path in sorted(ASSETS.rglob("*")):
            if path.suffix not in {".glb", ".jpg", ".png", ".json"}:
                continue
            if path.parent.name == "portraits" or path.name in {"report.json", "skyline.jpg"}:
                continue
            key = path.relative_to(ASSETS).as_posix()
            out.write(f'<script type="application/octet-stream" id="asset-{key}" data-mime="{mime(path)}">')
            out.write(encode(path.read_bytes()))
            out.write("</script>\n")
        out.write('<script type="importmap">' + module_map() + "</script>\n")
        out.write(BOOTSTRAP + after)


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("Dripcartoon.html"))
