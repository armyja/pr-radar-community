"""Check the exact local Forge artifact in an isolated workspace. No publishing."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "plugin"
FILES = set("""
ghost.json main.js panel.html panel.js settings.html settings.js ui.css
assets/icon.png intro/en.md intro/zh-CN.md locales/en.json locales/zh-CN.json
""".split())


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(package, sandbox):
    with zipfile.ZipFile(package) as z:
        require(len(z.namelist()) == len(FILES) and set(z.namelist()) == FILES,
                "Unexpected, duplicate or missing files")
        for name in sorted(FILES):
            content = z.read(name)
            require(content == (SOURCE / name).read_bytes(), f"Stale package file: {name}")
            if name.endswith(".png"):
                require(content.startswith(b"\x89PNG\r\n\x1a\n"), "Invalid PNG")
            else:
                text = content.decode("utf-8")
                require(not re.search(
                    r"/Users/|/home/|[A-Z]:\\Users\\|-----BEGIN [A-Z ]*PRIVATE KEY-----|"
                    r"gh[pousr]_[a-zA-Z0-9]{24,}|github_pat_[a-zA-Z0-9_]{30,}|"
                    r"\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b",
                    text, re.I), f"Review private data in {name}")
            path = sandbox / "plugin" / name
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(content)
        m = json.loads(z.read("ghost.json"))
        require(m["id"] == "pr-radar-community" and m["icon"] == "assets/icon.png", "Identity")
        require(m["network"]["hosts"] == ["api.github.com"], "Changed network scope")
        require(m["agent"] == dict(tasks=True, observe=True,
                hostTools=["usage", "github", "history", "handoff", "scheduler", "control"]), "Review task permissions")
        require(m["subscribe"] == {"hooks":["will-model-request"]} and m["confirm"], "Consent")
        require(not m.get("node") and not m.get("fs"), "Unexpected execution permissions")
        require(m["releaseNotes"].strip(), "Missing update notes")
        tools = [t["name"] for t in m["tools"]]
        require(set(tools) == {"pr_board","pr_route","radar_health","repair_brief","read_budget",
                               "update_budget","enable_mainline","auto_follow_mine"} and len(tools) == 8, "Unexpected tools")
        require(next(t for t in m["tools"] if t["name"]=="auto_follow_mine").get("approval")=="each-call", "Missing follow consent")
        for lang in ("zh-CN", "en"):
            doc = z.read(m["readme"][lang]).decode("utf-8")
            locale = json.loads(z.read(m["locales"][lang]))
            require(set(locale["tools"]) == set(tools), "Missing translated tools")
            require("v" + m["version"] in doc and "pr-radar-community/issues/new/choose" in doc,
                    "Stale introduction")
        return dict(version=m["version"], files=len(FILES),
                    sha256=hashlib.sha256(package.read_bytes()).hexdigest(),
                    icon=hashlib.sha256(z.read(m["icon"])).hexdigest())


def run():
    m = json.loads((SOURCE / "ghost.json").read_text())
    package = SOURCE / (m["id"] + "-" + m["version"] + ".cindy")
    with tempfile.TemporaryDirectory(prefix="radar-verify-") as folder:
        sandbox = Path(folder)
        summary = validate(package, sandbox)
        env = dict(os.environ)
        env.pop("PREVIEW", None)
        for script in ("main.js", "settings.js", "panel.js"):
            subprocess.run(["node", "--check", "plugin/" + script], cwd=sandbox, check=True, timeout=10)
        # Test scripts resolve Playwright from the author workspace. All plugin
        # files (including the browser fixtures) are read from the unpacked ZIP.
        for args, limit in [
            (["--test", "--test-timeout=10000", str(ROOT/"tests/engine.test.cjs")], 45),
            ([str(ROOT/"tests/ui.cjs")], 120),
        ]:
            subprocess.run(["node", *args], cwd=sandbox, env=env, check=True, timeout=limit)
        print("Verified Forge archive", json.dumps(summary))


if __name__ == "__main__":
    run()
