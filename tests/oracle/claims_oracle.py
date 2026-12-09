"""Differential check (dev only): pyx12 and NexBridge's 837P pack judge the same made-up claims.

Usage: set NB_ORACLE_OUT=<folder>; dotnet test tests/Engine.Formats.X12.Tests --filter Pack837P; python tests/oracle/claims_oracle.py <folder>
Prints, per claim, both verdicts and whether they agree. Disagreements are expected where one checks a rule the other does not;
they are listed so each can be explained.
"""
import glob, json, os, re, subprocess, sys

def pyx12_verdict(path):
    r = subprocess.run([sys.executable, "-m", "pyx12.scripts.x12valid", path], capture_output=True, text=True)
    out = (r.stdout + r.stderr).strip()
    if "Map not found" in out: return None, ["pyx12 has no map for this guide"]
    ok = re.search(r":\s*OK\s*$", out) is not None
    errs = [re.sub(r"^\S+ \S+ ERROR ", "", l) for l in out.splitlines() if " ERROR " in l]
    return ok, errs

def main(folder):
    claims = sorted(glob.glob(os.path.join(folder, "claims", "*.837")))
    agree = 0; skipped = 0
    for c in claims:
        name = os.path.basename(c)[:-4]
        ours = json.load(open(c[:-4] + ".ours.json"))
        ok, errs = pyx12_verdict(c)
        if ok is None:
            print(f"SKIP    {name:32} {errs[0]}"); skipped += 1; continue
        same = ours["ok"] == ok
        agree += same
        print(f"{'AGREE   ' if same else 'DIFFER  '}{name:32} ours={'ok' if ours['ok'] else 'errors'} pyx12={'ok' if ok else 'errors'}")
        if not same or not ok:
            for e in (ours["issues"][:3] if not ours["ok"] else []): print("     ours : " + e[:160])
            for e in errs[:3]: print("     pyx12: " + e[:160])
    print(f"{agree} of {len(claims) - skipped} compared files: same verdict ({skipped} skipped: no pyx12 map)")

if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("NB_ORACLE_OUT", "oracle-out")))
