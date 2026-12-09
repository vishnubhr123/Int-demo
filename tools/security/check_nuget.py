"""Fails when `dotnet list package --vulnerable --format json` reports a high or critical advisory."""
import json
import sys

data = json.load(open(sys.argv[1], encoding="utf-8-sig"))
bad = []
for p in data.get("projects", []):
    for fw in p.get("frameworks", []):
        for kind in ("topLevelPackages", "transitivePackages"):
            for pkg in fw.get(kind, []):
                for v in pkg.get("vulnerabilities", []):
                    sev = v.get("severity", "")
                    line = f'{p.get("path", "?").split("/")[-1]}: {pkg.get("id")} {pkg.get("resolvedVersion")} {sev} {v.get("advisoryurl", "")}'
                    print(line)
                    if sev.lower() in ("high", "critical"):
                        bad.append(line)
if bad:
    print(f"{len(bad)} high or critical NuGet advisories")
    sys.exit(1)
print("no high or critical NuGet advisories")
