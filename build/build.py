"""Builds site/index.html for My Red Robin (the families app).
Parts: src/template.html, the Rocker's styles (src/rocker.css), the Portal screens (src/portal.js + src/portal.css,
copied from the Rocker), src/app.js and src/site.css, and src/config.json (bridge URL, version, demo).
Run: python3 build/build.py          -> site/index.html (the app families use)
     python3 build/build.py --test   -> site/test/index.html (the test copy: src/config.test.json on top of config.json,
                                        i.e. the TEST bridge; purple TEST strip; no install, no home-screen manifest)"""
import pathlib, json, os, sys
root = pathlib.Path(__file__).parent.parent
src = root / "src"
test = "--test" in sys.argv
cfg = json.loads((src / "config.json").read_text())
if test:
    cfg.update(json.loads((src / "config.test.json").read_text()))
    assert cfg.get("test") is True and cfg["api"].startswith("https://script.google.com/"), "set the test bridge URL in src/config.test.json"
if os.environ.get("RRS_API"): cfg["api"] = os.environ["RRS_API"]  # local testing only
css = "\n".join((src / f).read_text() for f in ["rocker.css", "portal.css", "site.css"])
page = (src / "template.html").read_text()
for key, val in [("/*__CSS__*/", css), ("/*__CONFIG__*/", json.dumps(cfg)),
                 ("/*__PORTAL__*/", (src / "portal.js").read_text()), ("/*__APP__*/", (src / "app.js").read_text())]:
    assert page.count(key) == 1, key
    page = page.replace(key, val.replace("</script", "<\\/script"))
if test:   # the test copy lives one folder down and shares the icons; it is never installed
    page = page.replace('<link rel="manifest" href="manifest.webmanifest">\n', "")
    page = page.replace("<title>My Red Robin</title>", "<title>My Red Robin TEST</title>")
    page = page.replace('href="icons/', 'href="../icons/').replace('src="icons/', 'src="../icons/').replace('url(icons/', 'url(../icons/')
    assert 'manifest.webmanifest' not in page.split("</head>")[0]
out = root / ("site/test/index.html" if test else "site/index.html")
out.parent.mkdir(exist_ok=True)
out.write_text(page)
print(f"wrote {out} ({out.stat().st_size:,} bytes), version {cfg['version']}, demo={cfg['demo']}, test={bool(cfg.get('test'))}")
