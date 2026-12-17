"""Export the fixed snapshot for GitHub Pages without a server process."""
import json
import shutil
from pathlib import Path

from analytics import Usage


def export(destination):
    usage = Usage()
    destination.mkdir(parents=True, exist_ok=True)
    for asset in Path(__file__).with_name("web").iterdir():
        if asset.is_file():
            shutil.copyfile(asset, destination / asset.name)
    shutil.copyfile(Path(__file__).with_name("demo.js"), destination / "api.js")
    (destination / ".nojekyll").touch()

    def write(name, payload):
        (destination / name).write_text(
            json.dumps(payload, separators=(",", ":"), allow_nan=False), encoding="utf-8"
        )

    # Share daily history across all selections. Fetch only the requested end date.
    default = usage.report()
    histories = {item["name"]: item["history"] for item in default["services"]}
    write("snapshot.json", dict(days=usage.days, names=usage.names, quality=usage.quality,
                                histories=histories))
    for last, end in enumerate(usage.days):
        ranges = []
        for start in usage.days[:last + 1]:
            report = usage.report(start, end)
            for item in report["services"]:
                del item["history"]
            ranges.append({key: report[key] for key in ("previous", "detection", "services")})
        write(f"ending-{last}.json", ranges)


if __name__ == "__main__":
    export(Path("dist"))
