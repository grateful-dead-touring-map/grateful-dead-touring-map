#!/usr/bin/env python3
"""Download the direct source image for each row of the substitutes list (ticket, ad, program).

Input:  internal/posters/handoff/substitutes.csv from the project store (one best item per show).
Output: raw images in a scratch folder plus fetch.jsonl, one record per row (resolved image URL, status, reason).
Run in two phases: the 820 rows backed by a fetched page first, then the 70 snippet-only rows (search-result evidence only).

Politeness: one request at a time per host, a descriptive user agent, robots.txt honored (including Crawl-delay,
which gdsets.com sets to 20 s), no logins, paywalls or access controls bypassed (a 401, 403 or HTML answer counts as a failure).

    python3 data/build/fetch_substitutes.py --phase 1 --work /tmp/sub
    python3 data/build/fetch_substitutes.py --phase 2 --work /tmp/sub
"""
import argparse
import csv
import hashlib
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from collections import defaultdict
from html.parser import HTMLParser

SRC = "/cursor/stores/bc-dae16988-8cde-4843-a0da-5de22f4adb57/internal/posters/handoff/substitutes.csv"
UA = "gd-touring-map-poster-check/1.0 (+https://github.com/grateful-dead-touring-map/grateful-dead-touring-map; unofficial fan project)"
MIN_DELAY = 2.0
IMG_EXT = (".jpg", ".jpeg", ".png", ".gif", ".webp")
BAD_NAME = re.compile(r"(logo|icon|avatar|banner|sprite|button|favicon|spacer|blank|pixel|donate|toplogo|header|badge|profile|emoji|gravatar|/ads?/|widget)", re.I)

_limit_lock = threading.RLock()
_hosts = {}
_robots = {}
SEM = threading.BoundedSemaphore(6)


def host_of(url):
    h = urllib.parse.urlsplit(url).netloc.lower()
    return h[4:] if h.startswith("www.") else h


class Limiter:
    def __init__(self, delay):
        self.delay, self.last, self.lock = delay, 0.0, threading.Lock()

    def wait(self):
        with self.lock:
            gap = self.delay - (time.time() - self.last)
            if gap > 0:
                time.sleep(gap)
            self.last = time.time()


def limiter(url):
    h = host_of(url)
    with _limit_lock:
        if h not in _hosts:
            _hosts[h] = Limiter(robots(url)[1])
        return _hosts[h]


def robots(url):
    sp = urllib.parse.urlsplit(url)
    key = sp.netloc.lower()
    with _limit_lock:
        if key in _robots:
            return _robots[key]
    rp = urllib.robotparser.RobotFileParser()
    ok, delay = True, MIN_DELAY
    try:
        req = urllib.request.Request(f"{sp.scheme}://{sp.netloc}/robots.txt", headers={"User-Agent": UA})
        txt = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")
        rp.parse(txt.splitlines())
        cd = rp.crawl_delay(UA) or rp.crawl_delay("*")
        if cd:
            delay = max(delay, float(cd))
    except urllib.error.HTTPError as e:
        rp = None
        if e.code >= 500:
            ok = False
    except Exception:
        ok = False
        rp = None
    res = (rp if ok else None, delay, ok)
    with _limit_lock:
        _robots[key] = res
    return res


def allowed(url):
    rp, _, ok = robots(url)
    if not ok:
        return False
    return rp.can_fetch(UA, url) if rp else True


class Skip(Exception):
    pass


def get(url, want="any"):
    if not allowed(url):
        raise Skip("robots.txt disallows or is unreachable")
    for attempt in (1, 2):
        limiter(url).wait()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "image/*,text/html;q=0.8,*/*;q=0.5"})
            with SEM:
                r = urllib.request.urlopen(req, timeout=60)
                return r.read(), r.headers.get_content_type(), r.geturl()
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                raise Skip(f"HTTP {e.code}: access restricted, not bypassed")
            if e.code < 500 or attempt == 2:
                raise RuntimeError(f"HTTP {e.code}")
        except Exception as e:
            if attempt == 2:
                raise RuntimeError(f"{type(e).__name__}: {e}")
            time.sleep(5)


class Links(HTMLParser):
    def __init__(self, base):
        super().__init__()
        self.base, self.imgs, self._a = base, [], None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "a" and a.get("href"):
            self._a = urllib.parse.urljoin(self.base, a["href"])
        elif tag == "img":
            srcs = [a.get("data-orig-file"), a.get("data-large-file"), a.get("data-src"), a.get("src")]
            ss = a.get("srcset") or a.get("data-srcset")
            if ss:
                best = max((p.strip().split() for p in ss.split(",") if p.strip()), key=lambda p: int(re.sub(r"\D", "", p[1]) or 0) if len(p) > 1 else 0)
                srcs.insert(0, best[0])
            src = next((s for s in srcs if s), None)
            if src:
                self.imgs.append((urllib.parse.urljoin(self.base, src), self._a, a.get("alt", "")))

    def handle_endtag(self, tag):
        if tag == "a":
            self._a = None


def is_img_url(u):
    return urllib.parse.urlsplit(u or "").path.lower().endswith(IMG_EXT)


def date_tokens(date):
    y, m, d = date.split("-")
    return {f"{y}-{m}-{d}", f"{y}{m}{d}", f"{y[2:]}{m}{d}", f"{m}{d}{y[2:]}", f"{m}-{d}-{y[2:]}"}


def pick_generic(html, base, date):
    p = Links(base)
    p.feed(html)
    cands = []
    for src, href, alt in p.imgs:
        full = href if is_img_url(href) else src
        if not is_img_url(full) or BAD_NAME.search(full):
            continue
        full = re.sub(r"-\d+x\d+(?=\.\w+$)", "", full) if "wp-content" in full else full
        score = 3 if href and is_img_url(href) else 0
        if any(t in full.replace("_", "-") or t in full for t in date_tokens(date)):
            score += 5
        if any(k in alt.lower() for k in ("ticket", "ad ", "program", "grateful")):
            score += 1
        cands.append((score, full))
    if not cands:
        return None, []
    cands.sort(key=lambda x: -x[0])
    return cands[0][1], [c[1] for c in cands[:5]]


_dsl_cache = {}


def deadstubs_row(year_url, date, show_venue):
    y, m, d = date.split("-")
    key = f"{m}-{d}-{y[2:]}"
    if year_url not in _dsl_cache:
        html = get(year_url)[0].decode("utf-8", "replace")
        _dsl_cache[year_url] = html
    html = _dsl_cache[year_url]
    for row in re.findall(r"<tr bgcolor='#444444'>.*?</tr>", html, re.S):
        if f">{key}</a>" not in row:
            continue
        links = re.findall(r"href='(showimage\.php\?iid=\d+[^']*)'>(\w+)</a>", row)
        tix = [u for u, k in links if k == "T"]
        venue = re.sub(r"<[^>]+>", "", re.search(r"<td valign='top'><a href='http[^']*'[^>]*>(.*?)</a>", row, re.S).group(1)) if "KEY=" in row else ""
        contrib = re.sub(r"<[^>]+>", " ", (re.findall(r"<td>(.*?)</td>", row, re.S) or [""])[-1]).strip()
        return tix, venue, contrib
    return None, "", ""


def resolve_deadstubs_image(page_url):
    html = get(page_url)[0].decode("utf-8", "replace")
    m = re.search(r"<center><img src='([^']+)'>.*?(?:From ([^<]+)<br>)?</center>", html, re.S)
    if not m:
        raise RuntimeError("no image on the DeadStubs image page")
    who = re.search(r"From ([^<]+)<br>", html)
    return urllib.parse.urljoin(page_url, m.group(1)), (who.group(1).strip() if who else "")


def process(row, work):
    url, date, kind = row["source_url"], row["date"], row["item_type"]
    rec = dict(show_id=row["show_id"], date=date, item_type=kind, snippet_only=row["snippet_only"], source_url=url, image_url="", page_url=url,
               status="", reason="", contributor="", raw="", bytes=0, mime="", candidates="")
    try:
        host = host_of(url)
        img_url = None
        if is_img_url(url) or urllib.parse.urlsplit(url).path.lower().endswith(".pdf"):
            img_url = url
        elif host == "deadstubs.com" and "showlist.php" in url:
            tix, venue, contrib = deadstubs_row(url, date, row["venue"])
            if tix is None:
                raise RuntimeError(f"date {date} not found on the DeadStubs year list")
            if not tix:
                raise RuntimeError("DeadStubs lists the date but has no ticket image for it")
            page = urllib.parse.urljoin(url, tix[0])
            rec["page_url"] = page
            img_url, rec["contributor"] = resolve_deadstubs_image(page)
            rec["candidates"] = f"deadstubs row venue: {venue}"
        elif host == "deadstubs.com" and "showimage.php" in url:
            img_url, rec["contributor"] = resolve_deadstubs_image(url)
        elif host == "web.archive.org":
            raise Skip("source is a Wayback Machine snapshot of an old year list, not an image page; not resolved to a file")
        else:
            body, ctype, final = get(url)
            if ctype.startswith("image/"):
                img_url = final
            else:
                img_url, cands = pick_generic(body.decode("utf-8", "replace"), final, date)
                rec["candidates"] = " | ".join(cands)
                rec["generic_page"] = True
                if not img_url:
                    raise Skip("page has no identifiable image file (images may be script-loaded or behind a gallery)")
        rec["image_url"] = img_url
        path = os.path.join(work, "raw", hashlib.sha1(img_url.encode()).hexdigest() + ".bin")
        if not os.path.exists(path):
            body, ctype, _ = get(img_url)
            if not (ctype.startswith("image/") or ctype == "application/pdf"):
                raise RuntimeError(f"answer is {ctype}, not an image (no login or access control bypassed)")
            open(path, "wb").write(body)
            rec["mime"] = ctype
        rec["raw"], rec["bytes"] = path, os.path.getsize(path)
        rec["status"] = "downloaded"
    except Skip as e:
        rec["status"], rec["reason"] = "skipped", str(e)
    except Exception as e:
        rec["status"], rec["reason"] = "failed", str(e)[:200]
    return rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--phase", type=int, required=True)
    ap.add_argument("--work", default="/tmp/sub")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--retry-failed", action="store_true", help="drop earlier failed records (network or rate-limit answers) and try them once more")
    a = ap.parse_args()
    os.makedirs(os.path.join(a.work, "raw"), exist_ok=True)
    out = os.path.join(a.work, f"fetch-phase{a.phase}.jsonl")
    rows = [r for r in csv.DictReader(open(SRC, encoding="utf-8")) if (r["snippet_only"] == "yes") == (a.phase == 2)]
    done = set()
    if os.path.exists(out):
        old = [json.loads(l) for l in open(out)]
        if a.retry_failed:
            old = [r for r in old if r["status"] != "failed"]
            with open(out, "w") as f:
                f.writelines(json.dumps(r) + "\n" for r in old)
        done = {r["show_id"] for r in old}
    rows = [r for r in rows if r["show_id"] not in done]
    if a.limit:
        rows = rows[:a.limit]
    groups = defaultdict(list)
    for r in rows:
        groups[host_of(r["source_url"])].append(r)
    lock = threading.Lock()
    counter = {"n": 0}

    def worker(rs):
        for r in rs:
            rec = process(r, a.work)
            with lock:
                open(out, "a").write(json.dumps(rec) + "\n")
                counter["n"] += 1
                if counter["n"] % 20 == 0:
                    print(counter["n"], "of", len(rows), flush=True)

    ts = [threading.Thread(target=worker, args=(rs,)) for rs in groups.values()]
    print(f"phase {a.phase}: {len(rows)} rows, {len(groups)} source hosts", flush=True)
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    print("done", flush=True)


if __name__ == "__main__":
    main()
