"""Bundle the license texts of the locked crates fetched for the Windows target."""
import os
from collections import defaultdict
from pathlib import Path
import sys
import tomllib

root = Path(os.environ.get("CARGO_HOME", Path.home()/".cargo"))/"registry"/"src"
licenses = defaultdict(list)
lines = []
for dep in tomllib.loads(Path("Cargo.lock").read_text())["package"]:
    if not dep.get("source"):
        continue
    label = dep["name"] + "-" + dep["version"]
    package = next(root.glob("*/" + label), None)
    if not package:
        continue
    meta = tomllib.loads((package/"Cargo.toml").read_text(encoding="utf-8"))["package"]
    lines.append(f'{label}   {meta.get("license","")}   {meta.get("repository","")}')
    for file in sorted(package.iterdir()):
        if file.is_file() and file.name.lower().startswith(("license", "licence", "copyright", "notice", "copying")):
            licenses[file.read_text(encoding="utf-8", errors="replace").strip()].append(label)
if not any(line.startswith("bevy_framegen-") for line in lines):
    raise Exception("Missing Cargo source directory")
with Path(sys.argv[1]).open("w", encoding="utf-8") as out:
    print("Among The City / Windows x64\n", *lines, sep="\n", file=out)
    for text, crates in licenses.items():
        print("\n", ", ".join(crates), "\n", text, file=out)
