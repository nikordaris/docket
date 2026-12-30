"""Tests for the GitHub source plugin. Run: python3 -m unittest test_plugin.py"""
import json
import os
import stat
import subprocess
import sys
import tempfile
import textwrap
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "plugin.py")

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
        if any(a.startswith("--review-requested") for a in args):
            emit("review.json")
        elif any(a.startswith("--author") for a in args):
            emit("author.json")
        else:
            emit("allprs.json")
    elif args[:2] == ["search", "issues"]:
        emit("issues.json")
    elif args[:2] == ["api", "-X"] and "search/issues" in args:
        q = next(a[2:] for a in args if a.startswith("q="))
        if os.path.exists(os.path.join(fx, "api.fail")):
            emit("api.fail")
            sys.stderr.write("gh: Validation Failed (HTTP 422)\\n")
            sys.exit(1)
        emit("api-pr.json" if " is:pr" in q else "api-issue.json")
    elif args[:2] in (["pr", "view"], ["issue", "view"]):
        emit("view.json")
    elif args[:2] == ["pr", "diff"]:
        emit("diff.txt")
    else:
        sys.exit("unexpected gh call: " + " ".join(args))
''')


def api_hit(repo, num, updated, path="issues"):
    """One result of the search API, which uses its own field names."""
    return {"number": num, "title": f"Hit {num}", "updated_at": updated,
            "html_url": f"https://github.com/{repo}/{path}/{num}", "user": {"login": "erin"}}


def pr(repo, num, updated, path="pull"):
    return {"number": num, "title": f"PR {num}", "updatedAt": updated,
            "url": f"https://github.com/{repo}/{path}/{num}",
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

    def run_source(self, cmd, stdin=None, config=None, ok=True, env=None):
        cfg = {"repo": "o/a", "events": "pr-review,pr-mine"} if config is None else config
        env = {"PATH": self.fx + ":/usr/bin:/bin", "HOME": self.fx, "FAKE_GH_DIR": self.fx,
               "DOCKET_NAME": "work", "DOCKET_CONFIG": json.dumps(cfg), **(env or {})}
        p = subprocess.run([sys.executable, SOURCE, cmd], input=stdin, capture_output=True, text=True, env=env)
        if ok:
            self.assertEqual(p.returncode, 0, p.stderr)
            return p.stdout
        return p

    def calls(self):
        with open(os.path.join(self.fx, "calls.log")) as f:
            return f.read()

    def test_list_merges_without_duplicates(self):
        self.write("review.json", [pr("o/a", 1, "2026-12-01T00:00:00Z"), pr("o/a", 2, "2026-12-02T00:00:00Z")])
        self.write("author.json", [pr("o/a", 2, "2026-12-02T00:00:00Z"), pr("o/a", 3, "2026-12-03T00:00:00Z")])
        items = json.loads(self.run_source("list"))["items"]
        self.assertEqual(sorted(i["id"] for i in items), ["o/a#1", "o/a#2", "o/a#3"])
        b = next(i for i in items if i["id"] == "o/a#2")
        self.assertEqual(b["tags"]["repo"], "o/a")
        self.assertEqual(b["tags"]["pr"], "2")
        self.assertEqual(b["tags"]["kind"], "pr")
        self.assertEqual(b["tags"]["url"], "https://github.com/o/a/pull/2")
        calls = self.calls()
        self.assertIn("--review-requested=@me", calls)
        self.assertIn("--author=@me", calls)
        self.assertIn("--state=open", calls)
        self.assertIn("--repo=o/a", calls)
        self.assertNotIn("search issues", calls)

    def test_list_issues_only(self):
        self.write("issues.json", [pr("o/a", 7, "2026-12-04T00:00:00Z", path="issues")])
        items = json.loads(self.run_source("list", config={"repo": "o/a", "events": "issue-assigned"}))["items"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["tags"]["issue"], "7")
        self.assertEqual(items[0]["tags"]["kind"], "issue")
        self.assertNotIn("pr", items[0]["tags"])
        self.assertIn("search issues --repo=o/a --state=open --assignee=@me", self.calls())

    def test_bad_settings_fail(self):
        for cfg in [{"repo": "not a repo"}, {"repo": "o/a", "events": "pr-review,nope"}]:
            p = self.run_source("list", config=cfg, ok=False)
            self.assertNotEqual(p.returncode, 0)

    def search_qs(self):
        return [l.split("q=", 1)[1].split(" -f per_page")[0] for l in self.calls().splitlines() if "search/issues" in l]

    def test_queries_sync_with_repo_kind_and_open_added(self):
        self.write("api-issue.json", {"items": [api_hit("o/a", 5, "2026-12-05T00:00:00Z")]})
        self.write("api-pr.json", {"items": [api_hit("o/a", 6, "2026-12-06T00:00:00Z", path="pull")]})
        cfg = {"repo": "o/a", "events": "", "issueQuery": " label:bug -label:wontfix ", "prQuery": "draft:false is:merged"}
        items = json.loads(self.run_source("list", config=cfg))["items"]
        by = {i["id"]: i for i in items}
        self.assertEqual(sorted(by), ["o/a#5", "o/a#6"])
        self.assertEqual(by["o/a#5"]["tags"], {"repo": "o/a", "issue": "5", "kind": "issue",
                                               "url": "https://github.com/o/a/issues/5", "author": "erin"})
        self.assertEqual(by["o/a#6"]["tags"]["pr"], "6")
        self.assertEqual(by["o/a#6"]["updatedAt"], "2026-12-06T00:00:00Z")
        # A query with its own state qualifier gets no is:open.
        self.assertEqual(self.search_qs(), ["label:bug -label:wontfix repo:o/a is:issue is:open",
                                            "draft:false is:merged repo:o/a is:pr"])
        self.assertIn("per_page=100", self.calls())
        self.assertNotIn("search prs", self.calls())  # empty events: no presets

    def test_presets_and_queries_merge_by_id(self):
        self.write("review.json", [pr("o/a", 1, "2026-12-01T00:00:00Z")])
        self.write("author.json", [])
        self.write("api-pr.json", {"items": [api_hit("o/a", 1, "2026-12-01T00:00:00Z", path="pull"),
                                             api_hit("o/a", 2, "2026-12-02T00:00:00Z", path="pull")]})
        cfg = {"repo": "o/a", "events": "pr-review,pr-mine", "prQuery": "label:x"}
        items = json.loads(self.run_source("list", config=cfg))["items"]
        self.assertEqual(sorted(i["id"] for i in items), ["o/a#1", "o/a#2"])

    def test_missing_events_means_the_old_default(self):
        self.write("review.json", [pr("o/a", 1, "2026-12-01T00:00:00Z")])
        self.write("author.json", [])
        items = json.loads(self.run_source("list", config={"repo": "o/a"}))["items"]
        self.assertEqual([i["id"] for i in items], ["o/a#1"])
        self.assertIn("--review-requested=@me", self.calls())
        self.assertIn("--author=@me", self.calls())

    def test_nothing_to_list_is_an_error(self):
        p = self.run_source("list", config={"repo": "o/a", "events": "", "issueQuery": "  "}, ok=False)
        self.assertNotEqual(p.returncode, 0)
        self.assertIn("pick a preset or enter an issue or pull request query", p.stderr)

    def test_rejected_query_fails_with_githubs_message(self):
        self.write("api.fail", {"message": "Validation Failed", "errors": [
            {"message": "More than five AND / OR / NOT operators were used.", "code": "invalid"}]})
        p = self.run_source("list", config={"repo": "o/a", "events": "", "issueQuery": "a OR b"}, ok=False)
        self.assertNotEqual(p.returncode, 0)
        self.assertEqual(p.stderr.strip(), "issue query: More than five AND / OR / NOT operators were used.")

    def test_preview_fetches_fewer(self):
        self.write("review.json", [])
        self.write("author.json", [])
        self.write("api-issue.json", {"items": []})
        cfg = {"repo": "o/a", "events": "pr-review,pr-mine", "issueQuery": "label:bug"}
        self.run_source("list", config=cfg, env={"DOCKET_PREVIEW": "5"})
        self.assertIn("--limit=5", self.calls())
        self.assertIn("per_page=5", self.calls())
        self.assertNotIn("100", self.calls())

    def test_render_and_check_issue(self):
        self.write("view.json", {"title": "Crash on start", "author": {"login": "carol"}, "body": "Stack trace…",
                                 "url": "https://x/issues/7", "state": "OPEN", "labels": [{"name": "bug"}],
                                 "comments": [{"author": {"login": "dan"}, "body": "Same here", "createdAt": "2026-12-02"}]})
        issue = json.dumps({"id": "o/a#7", "title": "Crash", "updatedAt": "x",
                            "tags": {"repo": "o/a", "issue": "7", "kind": "issue"}, "payload": {}})
        doc = self.run_source("render", issue)
        for part in ["# Crash on start", "(issue)", "carol", "labels: bug", "Same here"]:
            self.assertIn(part, doc)
        self.assertIn("issue view 7 -R o/a", self.calls())
        self.write("view.json", {"state": "CLOSED"})
        self.assertEqual(json.loads(self.run_source("check", issue)), {"state": "closed"})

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
