"""Tests for the GitHub PR source. Run: python3 -m unittest test_source.py"""
import json
import os
import stat
import subprocess
import sys
import tempfile
import textwrap
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "source.py")

FAKE_GH = textwrap.dedent('''\
    #!{python}
    import json, os, sys
    fx = os.environ["FAKE_GH_DIR"]
    args = sys.argv[1:]
    with open(os.path.join(fx, "calls.log"), "a") as f:
        f.write(" ".join(args) + "\\n")
    def emit(name):
        sys.stdout.write(open(os.path.join(fx, name)).read())
    if args[:2] == ["search", "prs"]:
        emit("review.json" if any(a.startswith("--review-requested") for a in args) else "author.json")
    elif args[:2] == ["pr", "view"]:
        emit("view.json")
    elif args[:2] == ["pr", "diff"]:
        emit("diff.txt")
    else:
        sys.exit("unexpected gh call: " + " ".join(args))
''')


def pr(repo, num, updated):
    return {"number": num, "title": f"PR {num}", "updatedAt": updated,
            "url": f"https://github.com/{repo}/pull/{num}",
            "repository": {"nameWithOwner": repo}, "author": {"login": "alice"}}


class SourceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.fx = self.tmp.name
        gh = os.path.join(self.fx, "gh")
        with open(gh, "w") as f:
            f.write(FAKE_GH.format(python=sys.executable))
        os.chmod(gh, os.stat(gh).st_mode | stat.S_IEXEC)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, data):
        with open(os.path.join(self.fx, name), "w") as f:
            f.write(data if isinstance(data, str) else json.dumps(data))

    def run_source(self, cmd, stdin=None):
        env = {"PATH": self.fx + ":/usr/bin:/bin", "HOME": self.fx, "FAKE_GH_DIR": self.fx}
        p = subprocess.run([sys.executable, SOURCE, cmd], input=stdin, capture_output=True, text=True, env=env)
        self.assertEqual(p.returncode, 0, p.stderr)
        return p.stdout

    def test_list_merges_without_duplicates(self):
        self.write("review.json", [pr("o/a", 1, "2026-12-01T00:00:00Z"), pr("o/b", 2, "2026-12-02T00:00:00Z")])
        self.write("author.json", [pr("o/b", 2, "2026-12-02T00:00:00Z"), pr("o/c", 3, "2026-12-03T00:00:00Z")])
        items = json.loads(self.run_source("list"))["items"]
        self.assertEqual(sorted(i["id"] for i in items), ["o/a#1", "o/b#2", "o/c#3"])
        b = next(i for i in items if i["id"] == "o/b#2")
        self.assertEqual(b["tags"]["repo"], "o/b")
        self.assertEqual(b["tags"]["pr"], "2")
        self.assertEqual(b["tags"]["url"], "https://github.com/o/b/pull/2")
        calls = open(os.path.join(self.fx, "calls.log")).read()
        self.assertIn("--review-requested=@me", calls)
        self.assertIn("--author=@me", calls)
        self.assertIn("--state=open", calls)

    def item(self):
        return json.dumps({"id": "o/a#1", "title": "PR 1", "updatedAt": "x",
                           "tags": {"repo": "o/a", "pr": "1"}, "payload": {}})

    def test_render(self):
        self.write("view.json", {"title": "Fix retry loop", "author": {"login": "alice"},
                                 "body": "Retries forever.", "url": "https://x", "state": "OPEN",
                                 "comments": [{"author": {"login": "bob"}, "body": "LGTM?", "createdAt": "2026-12-01"}]})
        self.write("diff.txt", "diff --git a/src/a.rs b/src/a.rs\n--- a/src/a.rs\n+++ b/src/a.rs\n@@ -1 +1 @@\n-x\n+y\n"
                               "diff --git a/README.md b/README.md\n@@ -1 +1 @@\n-```\n+~~~\n")
        doc = self.run_source("render", self.item())
        for part in ["# Fix retry loop", "alice", "Retries forever.", "bob", "LGTM?", "## src/a.rs", "```diff\n", "+y", "## README.md"]:
            self.assertIn(part, doc)
        self.assertLess(doc.index("LGTM?"), doc.index("## src/a.rs"))
        self.assertIn("````diff", doc)  # fence longer than any backtick run inside

    def test_big_diff_is_cut_with_note(self):
        self.write("view.json", {"title": "Big", "author": {"login": "a"}, "body": "", "url": "u", "state": "OPEN", "comments": []})
        line = "+" + "x" * 99 + "\n"
        self.write("diff.txt", "diff --git a/big.txt b/big.txt\n@@ -0,0 +1 @@\n" + line * 60000)
        doc = self.run_source("render", self.item())
        self.assertLess(len(doc.encode()), 5 * 1024 * 1024)
        self.assertIn("Diff cut", doc)

    def test_check(self):
        for state, want in [("OPEN", "open"), ("MERGED", "closed"), ("CLOSED", "closed")]:
            self.write("view.json", {"state": state})
            self.assertEqual(json.loads(self.run_source("check", self.item())), {"state": want})


if __name__ == "__main__":
    unittest.main()
