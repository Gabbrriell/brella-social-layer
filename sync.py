"""Pull event posts from the Juicer API into data/wall.js. Standard library only.

  py sync.py account                      credits left and cost per network
  py sync.py platforms                    which networks support hashtags
  py sync.py pull "#CES2027" --platforms Instagram,TikTok --event "CES 2027" --track "Samsung,LG"
  py sync.py list                         numbered list of saved posts
  py sync.py hide 3 7                     remove posts from the wall for good
  py sync.py track "Samsung,LG,ASUS"      change the companies in the sponsor report

Only "pull" spends credits, and it shows the cost and asks first.
The key stays in .env on your machine. It never reaches the browser or the repo.
"""
import argparse, json, os, re, sys, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WALL, RAW, MEDIA = ROOT / "data/wall.js", ROOT / "data/raw.json", ROOT / "data/media"
BASE = os.environ.get("JUICER_API_BASE", "https://api.juicer.io/v1")
IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif"}
MAX_IMAGE = 4_000_000
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def api_key():
    key = os.environ.get("JUICER_API_KEY", "")
    env = ROOT / ".env"
    if not key and env.exists():
        for line in env.read_text(encoding="utf-8-sig").splitlines():
            if line.strip().startswith("JUICER_API_KEY="):
                key = line.split("=", 1)[1].strip().strip("\"'")
    if not key or key == "paste_your_key_here":
        sys.exit("No API key. Copy .env.example to .env and paste your Juicer key in it.")
    return key


def get(path, **params):
    url = BASE + path + ("?" + urllib.parse.urlencode(params) if params else "")
    req = urllib.request.Request(url, headers={
        "Authorization": "Bearer " + api_key(), "Accept": "application/json", "User-Agent": "event-social-layer/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        try:
            err = json.loads(body)["error"]
            sys.exit(f"Juicer said no ({e.code}, {err.get('code')}): {err.get('message')}")
        except (ValueError, KeyError, TypeError):
            sys.exit(f"Juicer returned {e.code}: {body[:300]}")
    except (urllib.error.URLError, TimeoutError) as e:
        sys.exit(f"Couldn't reach Juicer: {getattr(e, 'reason', e)}")


def account():
    data = get("/account")
    data = data.get("data", data)
    return data.get("credits") or {}


def cost_of(credits, platforms):
    table = {k.lower(): v for k, v in (credits.get("cost_per_call") or {}).items()}
    costs = [table.get(p.lower(), table.get("default")) for p in platforms]
    return None if any(c is None for c in costs) else sum(costs)


def identity(p):
    return f"{p.get('platform')}:{p.get('platform_id') or p.get('url') or p.get('message')}"


def load():
    return json.loads(RAW.read_text(encoding="utf-8")) if RAW.exists() else None


def download(url, name):
    """Social image links expire, so keep a local copy."""
    if not re.match(r"https?://", url or ""):
        return None
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            ext = IMAGE_TYPES.get(r.headers.get_content_type())
            data = r.read(MAX_IMAGE + 1)
        if not ext or len(data) > MAX_IMAGE:
            return None
        MEDIA.mkdir(parents=True, exist_ok=True)
        (MEDIA / (name + ext)).write_bytes(data)
        return "data/media/" + name + ext
    except (OSError, ValueError):
        return None


def save(state):
    state["posts"].sort(key=lambda p: p.get("post_created_at") or "", reverse=True)
    RAW.parent.mkdir(exist_ok=True)
    RAW.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
    out = {"sample": False, "event": state["event"], "tracked": state["tracked"], "posts": state["posts"]}
    text = json.dumps(out, ensure_ascii=False, indent=1).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    WALL.write_text("window.WALL = " + text + ";\n", encoding="utf-8")


def pull(a):
    platforms = [p.strip() for p in a.platforms.split(",") if p.strip()]
    credits = account()
    cost = cost_of(credits, platforms)
    print(f"Credits left: {credits.get('balance', 'unknown')}. This pull costs: {'unknown' if cost is None else cost}.")
    if not a.yes and input("Go ahead? [y/N] ").strip().lower() != "y":
        sys.exit("Nothing pulled, no credits spent.")
    params = {"term": a.term, "platforms": ",".join(platforms)}
    if a.term_type:
        params["term_type"] = a.term_type
    res = get("/data/posts", **params)

    old = load() or {}
    state = {
        "event": {"name": a.event or old.get("event", {}).get("name") or a.term.lstrip("#@"), "hashtag": a.term},
        "tracked": [t.strip() for t in a.track.split(",") if t.strip()] if a.track else old.get("tracked", []),
        "hidden": old.get("hidden", []), "posts": [],
    }
    if old.get("event", {}).get("hashtag", a.term) == a.term:
        state["posts"] = old.get("posts", [])
    known = {identity(p) for p in state["posts"]} | set(state["hidden"])
    # Save before fetching images, so paid-for posts survive a crash.
    fresh = [p for p in res.get("data", []) if identity(p) not in known]
    state["posts"] += fresh
    save(state)
    for p in fresh:
        for m in (p.get("media") or [])[:1]:
            src = m.get("preview_image_url") or (m.get("url") if m.get("type") == "image" else None)
            name = re.sub(r"[^A-Za-z0-9]+", "-", identity(p)).strip("-")[-80:]
            m["local"] = download(src, name)
    save(state)
    for s in res.get("meta", {}).get("platforms", []):
        print(f"  {s['platform']}: " + (f"{s.get('count', 0)} posts" if s.get("success") else f"failed, {s.get('error_code')}: {s.get('message')}"))
    print(f"{len(fresh)} new, {len(state['posts'])} on the wall. Open index.html to see it.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("account"); sub.add_parser("platforms"); sub.add_parser("list")
    h = sub.add_parser("hide"); h.add_argument("n", nargs="+", type=int)
    t = sub.add_parser("track"); t.add_argument("names")
    p = sub.add_parser("pull")
    p.add_argument("term"); p.add_argument("--platforms", required=True); p.add_argument("--event"); p.add_argument("--track")
    p.add_argument("--term-type", choices=["username", "hashtag", "channel", "mentions", "reviews"]); p.add_argument("--yes", action="store_true")
    a = ap.parse_args()
    if a.cmd == "pull":
        return pull(a)
    if a.cmd == "account":
        return print(json.dumps(account(), indent=2))
    if a.cmd == "platforms":
        return print(json.dumps(get("/platforms"), indent=2, ensure_ascii=False))
    state = load() or sys.exit("No saved posts yet. Run a pull first.")
    if a.cmd == "list":
        for i, post in enumerate(state["posts"], 1):
            print(f"{i:3}  {post.get('platform')}: {' '.join((post.get('message') or '(no text)').split())[:100]}")
        return
    if a.cmd == "track":
        state["tracked"] = [n.strip() for n in a.names.split(",") if n.strip()]
        save(state)
        return print("Now tracking: " + ", ".join(state["tracked"]))
    drop = {n for n in a.n if 1 <= n <= len(state["posts"])}
    state["hidden"] += [identity(p) for i, p in enumerate(state["posts"], 1) if i in drop]
    gone = [p for i, p in enumerate(state["posts"], 1) if i in drop]
    state["posts"] = [p for i, p in enumerate(state["posts"], 1) if i not in drop]
    save(state)
    kept = {m.get("local") for p in state["posts"] for m in p.get("media") or []}
    for local in {m.get("local") for p in gone for m in p.get("media") or []} - kept - {None}:
        (MEDIA / Path(local).name).unlink(missing_ok=True)
    print(f"Hid {len(drop)}. {len(state['posts'])} left.")


if __name__ == "__main__":
    main()
