#!/usr/bin/env python3
"""Fill the thumb_url column of data/poster-links.csv and check that each source page is alive.

The show card shows a small thumbnail of the poster, loaded by the visitor's browser straight from
the source (nothing is copied or hosted here). This script finds the image URL politely:

  - robots.txt of each source is read first with this script's user agent; a source that disallows
    its page paths, or whose robots.txt cannot be read, is skipped (its rows keep the button only);
  - one request every DELAY seconds (about 0.8 requests a second), a descriptive user agent, and the
    run stops after 5 failures in a row that look like blocking (403, 429, 5xx);
  - Deadlists pages hold one poster image: the first <img src> on the page; archive.org items use
    the Archive's own thumbnail service (https://archive.org/services/img/<identifier>), which is also
    the item page's og:image;
  - a thumb_url is kept only if a HEAD request answers 200 with an image/* content type;
  - a source page that answers 404 or 410 is dropped from poster-links.csv (listed in
    data/build/poster-links-dropped.csv); that show then keeps its generated placeholder).

Sources skipped on purpose: Flickr (robots.txt "User-agent: *  Disallow: /") and GDAO (its public
robots.txt disallows /files/, where its images live, and it was unreachable, HTTP 504, throughout).

Results are cached in data/build/poster-thumb-check.csv so a run can be resumed:
    python3 data/build/resolve_poster_thumbs.py
"""
import csv
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.path.join(HERE, ".."))
UA = "gd-touring-map-poster-check/1.0 (+https://github.com/grateful-dead-touring-map/grateful-dead-touring-map; unofficial fan project)"
DELAY = 1.25
TIMEOUT = 30
SKIP = {"www.flickr.com": "robots.txt disallows all paths for unnamed crawlers",
        "www.gdao.org": "robots.txt disallows /files/ (where images live); site unreachable (504) during the run"}
CACHE = os.path.join(HERE, "poster-thumb-check.csv")
CACHE_COLS = ["source_url", "page_status", "thumb_url", "thumb_status", "content_type", "content_length", "checked"]

_last = [0.0]
_blocked = [0]


class NoRedirectFollow(urllib.request.HTTPRedirectHandler):
    pass


def req(url, method="GET", headers=None):
    wait = DELAY - (time.time() - _last[0])
    if wait > 0:
        time.sleep(wait)
    _last[0] = time.time()
    h = {"User-Agent": UA, "Accept": "*/*"}
    h.update(headers or {})
    r = urllib.request.Request(url, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=TIMEOUT) as resp:
            body = resp.read(200000) if method == "GET" else b""
            _blocked[0] = 0
            return resp.status, dict(resp.headers), body, resp.geturl()
    except urllib.error.HTTPError as e:
        if e.code in (403, 429) or e.code >= 500:
            _blocked[0] += 1
            if _blocked[0] >= 5:
                sys.exit(f"stopping: 5 blocking-looking failures in a row (last {e.code} for {url})")
        else:
            _blocked[0] = 0
        return e.code, dict(e.headers or {}), b"", url
    except Exception as e:  # network trouble: record and move on
        _blocked[0] += 1
        if _blocked[0] >= 5:
            sys.exit(f"stopping: 5 failures in a row (last {e!r} for {url})")
        return 0, {}, b"", url


def robots_ok(host, sample_path):
    rp = urllib.robotparser.RobotFileParser()
    status, _, body, _ = req(f"https://{host}/robots.txt")
    if status != 200:
        return False, f"robots.txt answered HTTP {status}"
    rp.parse(body.decode("utf-8", "replace").splitlines())
    ok = rp.can_fetch(UA, f"https://{host}{sample_path}")
    return ok, "robots.txt allows" if ok else "robots.txt disallows"


def head_image(url):
    status, h, _, final = req(url, "HEAD")
    if status in (403, 405, 501):
        status, h, _, final = req(url, "GET", {"Range": "bytes=0-1023"})
        status = 200 if status in (200, 206) else status
    ctype = h.get("Content-Type", h.get("content-type", "")).split(";")[0].strip().lower()
    clen = h.get("Content-Length", h.get("content-length", ""))
    return status, ctype, clen


def first_img(html, base):
    html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    m = re.search(r"<img\b[^>]*?\bsrc\s*=\s*[\"']([^\"']+)[\"']", html, flags=re.I)
    return urllib.parse.urljoin(base, m.group(1).strip()) if m else ""


def main():
    rows = list(csv.DictReader(open(os.path.join(DATA, "poster-links.csv"), encoding="utf-8")))
    done = {}
    if os.path.exists(CACHE):
        for r in csv.DictReader(open(CACHE, encoding="utf-8")):
            done[r["source_url"]] = r
    hosts = {}
    for r in rows:
        hosts.setdefault(urllib.parse.urlparse(r["source_url"]).netloc, []).append(r)
    allowed = {}
    for host, rs in hosts.items():
        if host in SKIP:
            allowed[host] = (False, SKIP[host])
        else:
            allowed[host] = robots_ok(host, urllib.parse.urlparse(rs[0]["source_url"]).path)
        print(f"{host}: {len(rs)} rows, {'FETCH' if allowed[host][0] else 'SKIP'} ({allowed[host][1]})", flush=True)
    new = not os.path.exists(CACHE)
    cf = open(CACHE, "a", encoding="utf-8", newline="")
    cw = csv.DictWriter(cf, fieldnames=CACHE_COLS, lineterminator="\n")
    if new:
        cw.writeheader()
    urls = []
    for r in rows:
        u = r["source_url"]
        if u not in done and u not in urls and allowed[urllib.parse.urlparse(u).netloc][0]:
            urls.append(u)
    print(f"{len(urls)} pages to check", flush=True)
    for n, u in enumerate(urls, 1):
        host = urllib.parse.urlparse(u).netloc
        out = dict.fromkeys(CACHE_COLS, "")
        out["source_url"], out["checked"] = u, date.today().isoformat()
        if host == "archive.org":
            ident = u.rstrip("/").split("/")[-1]
            status, _, _, _ = req(u, "HEAD")
            out["page_status"] = status
            if status == 200:
                t = f"https://archive.org/services/img/{ident}"
                ts, ct, cl = head_image(t)
                out.update(thumb_url=t, thumb_status=ts, content_type=ct, content_length=cl)
        else:
            status, _, body, final = req(u)
            out["page_status"] = status
            if status == 200:
                t = first_img(body.decode("iso-8859-1", "replace"), final)
                if t:
                    ts, ct, cl = head_image(t)
                    out.update(thumb_url=t, thumb_status=ts, content_type=ct, content_length=cl)
        cw.writerow(out)
        cf.flush()
        done[u] = out
        if n % 50 == 0:
            print(f"  {n}/{len(urls)}", flush=True)
    cf.close()

    kept, dropped = [], []
    stats = {"thumb": 0, "button_only": 0, "dropped_404": 0}
    for r in rows:
        c = done.get(r["source_url"])
        host = urllib.parse.urlparse(r["source_url"]).netloc
        r["thumb_url"] = ""
        if c is not None and str(c["page_status"]) in ("404", "410"):
            dropped.append(dict(show_id=r["show_id"], source_name=r["source_name"], source_url=r["source_url"], page_status=c["page_status"]))
            stats["dropped_404"] += 1
            continue
        if c is not None and str(c["thumb_status"]) == "200" and c["content_type"].startswith("image/"):
            r["thumb_url"] = c["thumb_url"]
            stats["thumb"] += 1
        else:
            stats["button_only"] += 1
        kept.append(r)
    with open(os.path.join(DATA, "poster-links.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["show_id", "source_name", "source_url", "thumb_url"], lineterminator="\n")
        w.writeheader()
        w.writerows(kept)
    with open(os.path.join(HERE, "poster-links-dropped.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["show_id", "source_name", "source_url", "page_status"], lineterminator="\n")
        w.writeheader()
        w.writerows(dropped)
    print(stats)


if __name__ == "__main__":
    main()
