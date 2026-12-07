#!/usr/bin/env python3
"""Fill the thumb_url column of data/poster-links.csv and check that each source page is alive.

The show card shows a small thumbnail of the poster, loaded by the visitor's browser straight from
the source (nothing is copied or hosted here). This script finds the image URL politely:

  - robots.txt of each source is read first with this script's user agent; a source that disallows
    its page paths, or whose robots.txt cannot be read, is skipped (its rows keep the button only); the same check
    is made for the host of each thumbnail before it is requested;
  - one request every DELAY seconds (about 0.8 requests a second), a descriptive user agent, and a
    source is given up (its remaining rows keep the button only) after 5 failures in a row that look
    like blocking (403, 429, 5xx, no answer);
  - Deadlists pages hold one poster image: the first <img src> on the page; archive.org items use
    the Archive's own thumbnail service (https://archive.org/services/img/<identifier>), which is also
    the item page's og:image; every other source (round 2) uses the page's og:image, the picture the
    site publishes for sharing the page, and no thumbnail where the page has none;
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
# og:image values from these hosts are video stills or logos, not the poster
NOT_POSTER_IMAGE_HOSTS = {"img.youtube.com", "i.ytimg.com"}
CACHE = os.path.join(HERE, "poster-thumb-check.csv")
CACHE_COLS = ["source_url", "page_status", "thumb_url", "thumb_status", "content_type", "content_length", "checked"]

_last = [0.0]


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
            return resp.status, dict(resp.headers), body, resp.geturl()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), b"", url
    except Exception:  # network trouble: record and move on
        return 0, {}, b"", url


_robots = {}


def robots(host):
    """(parser or None, note) for a host; a missing robots.txt (404/410) allows everything, any other failure skips the host."""
    if host in SKIP:
        return None, SKIP[host]
    if host not in _robots:
        rp = urllib.robotparser.RobotFileParser()
        status, _, body, _ = req(f"https://{host}/robots.txt")
        if status == 200:
            rp.parse(body.decode("utf-8", "replace").splitlines())
            _robots[host] = (rp, "robots.txt read")
        elif status in (404, 410):
            rp.parse([])
            _robots[host] = (rp, "no robots.txt (HTTP %d): nothing disallowed" % status)
        else:
            _robots[host] = (None, f"robots.txt answered HTTP {status}")
    return _robots[host]


def may_fetch(url):
    rp, _ = robots(urllib.parse.urlparse(url).netloc)
    return rp is not None and rp.can_fetch(UA, url)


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


def og_image(html, base):
    for m in re.finditer(r"<meta\b[^>]*>", html, flags=re.I):
        tag = m.group(0)
        if re.search(r"""\b(?:property|name)\s*=\s*["']og:image(?::url)?["']""", tag, flags=re.I):
            c = re.search(r"""\bcontent\s*=\s*["']([^"']+)["']""", tag, flags=re.I)
            if c:
                return urllib.parse.urljoin(base, c.group(1).strip().replace("&amp;", "&"))
    return ""


def main():
    rows = list(csv.DictReader(open(os.path.join(DATA, "poster-links.csv"), encoding="utf-8")))
    done = {}
    if os.path.exists(CACHE):
        for r in csv.DictReader(open(CACHE, encoding="utf-8")):
            done[r["source_url"]] = r
    hosts = {}
    for r in rows:
        hosts.setdefault(urllib.parse.urlparse(r["source_url"]).netloc, []).append(r)
    for host, rs in hosts.items():
        if all(u["source_url"] in done for u in rs) and host not in SKIP:
            continue
        rp, note = robots(host)
        ok = sum(1 for r in rs if may_fetch(r["source_url"])) if rp else 0
        print(f"{host}: {len(rs)} rows, {ok} fetchable ({note})", flush=True)
    new = not os.path.exists(CACHE)
    cf = open(CACHE, "a", encoding="utf-8", newline="")
    cw = csv.DictWriter(cf, fieldnames=CACHE_COLS, lineterminator="\n")
    if new:
        cw.writeheader()
    urls = []
    for r in rows:
        u = r["source_url"]
        if u not in done and u not in urls and may_fetch(u):
            urls.append(u)
    print(f"{len(urls)} pages to check", flush=True)
    fails, gave_up = {}, set()
    for n, u in enumerate(urls, 1):
        host = urllib.parse.urlparse(u).netloc
        if host in gave_up:
            continue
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
            if status in (403, 429, 0) or status >= 500:
                fails[host] = fails.get(host, 0) + 1
                if fails[host] >= 5:
                    gave_up.add(host)
                    print(f"giving up on {host}: 5 blocking-looking failures in a row", flush=True)
            else:
                fails[host] = 0
            if status == 200:
                page = body.decode("utf-8" if host != "www.deadlists.com" else "iso-8859-1", "replace")
                t = first_img(page, final) if host == "www.deadlists.com" else og_image(page, final)
                if t.startswith("http://"):
                    t = "https://" + t[len("http://"):]
                if t and urllib.parse.urlparse(t).netloc not in NOT_POSTER_IMAGE_HOSTS and may_fetch(t):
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
    dropped_path = os.path.join(HERE, "poster-links-dropped.csv")
    if os.path.exists(dropped_path):  # keep earlier drops: a dropped show is no longer in poster-links.csv
        seen = {(d["show_id"], d["source_url"]) for d in dropped}
        dropped += [d for d in csv.DictReader(open(dropped_path, encoding="utf-8")) if (d["show_id"], d["source_url"]) not in seen]
    with open(dropped_path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["show_id", "source_name", "source_url", "page_status"], lineterminator="\n")
        w.writeheader()
        w.writerows(dropped)
    print(stats)


if __name__ == "__main__":
    main()
