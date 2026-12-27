#!/usr/bin/env python3
"""Rewrites the tracker block in README.md from git history and the GitHub API."""
import collections, datetime as dt, json, os, re, subprocess, urllib.request
from pathlib import Path

REPO = os.environ.get("GITHUB_REPOSITORY", "jalisa2106/unknown")
EVENT = os.environ.get("GITHUB_EVENT_NAME", "push")
HEARTBEAT = os.environ.get("HEARTBEAT", "true").lower() != "false"
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
START, END = "<!--TRACKER_START-->", "<!--TRACKER_END-->"
BOT = ("chore(tracker)", "chore(profile)")

def rows(limit=10):
    log = subprocess.check_output(
        ["git", "log", "--no-merges", "--format=%H%x1f%an%x1f%cs%x1f%s"], text=True)
    out = []
    for line in log.splitlines():
        sha, author, date, msg = line.split("\x1f", 3)
        if msg.startswith(BOT):
            continue
        clean = lambda s: s.replace("|", "\\|").replace("<", "&lt;").replace("@", "@\u200b")
        out.append(f"| [`{sha[:7]}`](https://github.com/{REPO}/commit/{sha}) "
                   f"| {clean(msg[:72])} | {clean(author)} | {date} |")
        if len(out) == limit:
            break
    return "\n".join(["| Commit | Message | Author | Date |", "|---|---|---|---|", *out])

def api(path):
    """Returns None on any failure (such as no release), so that section is skipped."""
    req = urllib.request.Request(f"https://api.github.com/repos/{REPO}{path}",
                                 headers={"User-Agent": "tracker"})
    if os.environ.get("GH_TOKEN"):
        req.add_header("Authorization", f"Bearer {os.environ['GH_TOKEN']}")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except (OSError, ValueError) as e:
        print(f"Skipped {path or 'repo info'}: {e}")
        return None

def summary():
    log = subprocess.check_output(
        ["git", "log", "--no-merges", "--format=%ae%x1f%an%x1f%s"], text=True)
    counts, names = collections.Counter(), {}
    for line in log.splitlines():
        email, author, msg = line.split("\x1f", 2)
        if msg.startswith(BOT) or "[bot]" in author:
            continue
        counts[email.lower()] += 1          # one person, even with two display names
        names.setdefault(email.lower(), author)
    people = " · ".join(f"{names[e].replace('@', '')} ({n})" for e, n in counts.most_common(5))
    out = [f"**Total commits:** {sum(counts.values())}", f"**Contributors:** {people}"]
    langs = api("/languages")
    if langs:
        total = sum(langs.values())
        top = sorted(langs.items(), key=lambda kv: -kv[1])[:5]
        out.append("**Languages:** " + " · ".join(f"{k} {100 * v / total:.1f}%" for k, v in top))
    home = (api("") or {}).get("homepage")
    if home:
        out.append(f"**Live demo:** {home}")
    release = api("/releases/latest")
    if release:
        out.append(f"**Latest release:** [{release['tag_name']}]({release['html_url']})")
    return "\n\n".join(out)

def main():
    readme = Path("README.md")
    text = readme.read_text(encoding="utf-8") if readme.exists() else f"# {REPO.split('/')[-1]}\n"
    body = f"### Project snapshot\n\n{summary()}\n\n### Latest commits\n\n{rows()}"
    # Nothing new and heartbeat off: leave the file alone
    if body in text and (EVENT == "push" or not HEARTBEAT):
        print("No change.")
        return
    now = dt.datetime.now(IST).strftime("%d %b %Y, %I:%M %p IST")
    block = f"{START}\n{body}\n\n<sub>Tracker last ran: {now}</sub>\n{END}"
    pattern = re.compile(f"{START}.*?{END}", re.S)
    if pattern.search(text):
        text = pattern.sub(lambda _: block, text)
    else:
        text = text.rstrip() + "\n\n" + block + "\n"
    readme.write_text(text, encoding="utf-8")

if __name__ == "__main__":
    main()
