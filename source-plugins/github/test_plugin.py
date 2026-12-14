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
    elif args[:2] in (["pr", "view"], ["issue", "view"]):
        own = f"view-{args[2]}.json"
        emit(own if os.path.exists(os.path.join(fx, own)) else "view.json")
    elif args[:2] == ["pr", "diff"]:
        own = f"diff-{args[2]}.txt"
        emit(own if os.path.exists(os.path.join(fx, own)) else "diff.txt")
    elif args[:2] == ["api", "user"]:
        sys.stdout.write("me\\n")
    elif args[:2] == ["api", "graphql"]:
        query = next(a for a in args if a.startswith("query="))
        if "pullRequests" in query:
            emit("prs.json") if os.path.exists(os.path.join(fx, "prs.json")) else sys.stdout.write('{"data":{"repository":{"pullRequests":{"nodes":[]}}}}')
        else:
            emit("issuegraph.json")
    else:
        sys.exit("unexpected gh call: " + " ".join(args))
''')


def node(num, head, base="main", state="OPEN", draft=False, closes=(), body="", author="alice", updated="2026-12-01T00:00:00Z",
         review=None, checks=None):
    """A pull request as the GraphQL query returns it."""
    return {"number": num, "title": f"PR {num}", "url": f"https://github.com/o/a/pull/{num}", "state": state,
            "isDraft": draft, "headRefName": head, "baseRefName": base, "updatedAt": updated, "body": body,
            "author": {"login": author}, "reviewDecision": review,
            "commits": {"nodes": [{"commit": {"statusCheckRollup": {"state": checks} if checks else None}}]},
            "closingIssuesReferences": {"nodes": [{"number": n} for n in closes]}}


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
            f.write(FAKE_GH.replace("{python}", sys.executable))
        os.chmod(gh, os.stat(gh).st_mode | stat.S_IEXEC)

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, name, data):
        with open(os.path.join(self.fx, name), "w") as f:
            f.write(data if isinstance(data, str) else json.dumps(data))

    def run_source(self, cmd, stdin=None, config=None, ok=True):
        cfg = {"repo": "o/a", "events": "pr-review,pr-mine"} if config is None else config
        env = {"PATH": self.fx + ":/usr/bin:/bin", "HOME": self.fx, "FAKE_GH_DIR": self.fx,
               "DOCKET_SOURCE": "work", "DOCKET_CONFIG": json.dumps(cfg)}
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

    def prs(self, *nodes):
        self.write("prs.json", {"data": {"repository": {"pullRequests": {"nodes": list(nodes)}}}})

    def test_a_pr_that_closes_an_issue_is_part_of_the_issues_item(self):
        # The issue is assigned to me; two PRs close it, one linked by GitHub, one only in its text.
        self.write("issues.json", [pr("o/a", 7, "2026-12-01T00:00:00Z", path="issues")])
        self.prs(node(10, "fix-a", closes=[7], author="me", updated="2026-12-03T00:00:00Z", checks="FAILURE"),
                 node(11, "fix-b", body="Fixes #7", review="APPROVED", checks="SUCCESS", updated="2026-12-02T00:00:00Z"),
                 node(12, "other", updated="2026-12-04T00:00:00Z"))
        self.write("review.json", [pr("o/a", 11, "2026-12-02T00:00:00Z")])
        self.write("author.json", [])
        items = json.loads(self.run_source("list", config={"repo": "o/a", "events": "issue-assigned,pr-review"}))["items"]
        self.assertEqual([i["id"] for i in items], ["o/a#7"], "one item, not one per PR")
        it = items[0]
        self.assertEqual((it["title"], it["tags"]["kind"], it["tags"]["issue"]), ("PR 7", "issue", "7"))
        self.assertEqual(it["updatedAt"], "2026-12-03T00:00:00Z", "the latest of the issue and its PRs")
        prs = it["payload"]["prs"]
        self.assertEqual([p["number"] for p in prs], [10, 11])
        self.assertEqual((prs[0]["role"], prs[0]["checks"], prs[0]["branch"]), ("author", "failing", "fix-a"))
        self.assertEqual((prs[1]["role"], prs[1]["review"], prs[1]["checks"]), ("reviewer", "approved", "passing"))
        self.assertEqual((it["tags"]["pr"], it["tags"]["role"]), ("10", "author"))

    def test_a_pr_only_reached_through_review_brings_in_its_issue(self):
        self.prs(node(11, "fix-b", closes=[7]))
        self.write("review.json", [pr("o/a", 11, "2026-12-02T00:00:00Z")])
        self.write("author.json", [])
        self.write("issuegraph.json", {"data": {"repository": {"i7": {"number": 7, "title": "Crash on start", "url": "https://github.com/o/a/issues/7",
                                                                      "updatedAt": "2026-11-01T00:00:00Z", "author": {"login": "carol"}}}}})
        items = json.loads(self.run_source("list"))["items"]
        self.assertEqual([(i["id"], i["title"], i["tags"]["author"]) for i in items], [("o/a#7", "Crash on start", "carol")])
        self.assertIn("i7: issue(number: 7)", self.calls())

    def test_a_stack_is_one_item_in_order(self):
        # 20 ← 21 ← 22: only the bottom says what it closes; a merged PR with a reused branch name stays out.
        self.prs(node(22, "step-3", base="step-2", updated="2026-12-05T00:00:00Z", draft=True),
                 node(21, "step-2", base="step-1", updated="2026-12-04T00:00:00Z"),
                 node(20, "step-1", body="Closes #7", updated="2026-12-03T00:00:00Z"),
                 node(5, "step-1", state="MERGED", updated="2026-10-01T00:00:00Z"))
        self.write("review.json", [pr("o/a", 22, "2026-12-05T00:00:00Z")])
        self.write("author.json", [pr("o/a", 21, "2026-12-04T00:00:00Z")])
        self.write("issuegraph.json", {"data": {"repository": {"i7": {"number": 7, "title": "Big change", "url": "u", "updatedAt": "2026-11-01T00:00:00Z"}}}})
        items = json.loads(self.run_source("list"))["items"]
        self.assertEqual(len(items), 1)
        prs = items[0]["payload"]["prs"]
        self.assertEqual([(p["number"], p["base"], p["state"]) for p in prs], [(20, "main", "open"), (21, "step-1", "open"), (22, "step-2", "draft")])
        self.assertEqual(items[0]["tags"]["pr"], "20", "the bottom of the stack to start with")

    def test_a_stack_with_no_issue_is_named_by_its_bottom_pr(self):
        self.prs(node(31, "b", base="a"), node(30, "a"))
        self.write("review.json", [pr("o/a", 31, "2026-12-02T00:00:00Z")])
        self.write("author.json", [])
        items = json.loads(self.run_source("list"))["items"]
        self.assertEqual([(i["id"], i["tags"]["kind"], i["tags"]["pr"]) for i in items], [("o/a#30", "pr", "30")])
        self.assertEqual([p["number"] for p in items[0]["payload"]["prs"]], [30, 31])

    def test_bad_settings_fail(self):
        for cfg in [{"repo": "not a repo"}, {"repo": "o/a", "events": "pr-review,nope"}]:
            p = self.run_source("list", config=cfg, ok=False)
            self.assertNotEqual(p.returncode, 0)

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

    def item(self, prs=None, tags=None):
        return json.dumps({"id": "o/a#1", "title": "PR 1", "updatedAt": "x",
                           "tags": tags or {"repo": "o/a", "pr": "1", "kind": "pr"},
                           "payload": {"prs": prs if prs is not None else [{"number": 1}]}})

    def test_render(self):
        self.write("view.json", {"title": "Fix retry loop", "author": {"login": "alice"}, "headRefName": "fix", "baseRefName": "main",
                                 "body": "Retries forever.", "url": "https://x", "state": "OPEN",
                                 "comments": [{"author": {"login": "bob"}, "body": "LGTM?", "createdAt": "2026-12-01"}]})
        self.write("diff.txt", "diff --git a/src/a.rs b/src/a.rs\n--- a/src/a.rs\n+++ b/src/a.rs\n@@ -1 +1 @@\n-x\n+y\n")
        out = json.loads(self.run_source("render", self.item()))
        # The item step: the PR's conversation, no diff.
        for part in ["# Fix retry loop", "alice", "Retries forever.", "bob", "LGTM?"]:
            self.assertIn(part, out["doc"])
        self.assertNotIn("+y", out["doc"])
        # Each PR: its description, and its diff as is.
        pr1 = out["prs"]["1"]
        self.assertIn("`fix` → `main`", pr1["description"])
        self.assertNotIn("LGTM?", pr1["description"])
        self.assertEqual(pr1["diff"], "diff --git a/src/a.rs b/src/a.rs\n--- a/src/a.rs\n+++ b/src/a.rs\n@@ -1 +1 @@\n-x\n+y\n")

    def test_render_an_issue_with_its_prs(self):
        self.write("view.json", {"title": "Crash on start", "author": {"login": "carol"}, "body": "Trace", "url": "https://x/issues/7",
                                 "state": "OPEN", "labels": [], "comments": []})
        self.write("view-10.json", {"title": "Fix crash", "author": {"login": "me"}, "body": "Closes #7", "url": "https://x/pull/10", "comments": []})
        self.write("view-11.json", {"title": "Other fix", "author": {"login": "bob"}, "body": "Fixes #7", "url": "https://x/pull/11", "comments": []})
        self.write("diff-10.txt", "diff --git a/a b/a\n+ten\n")
        self.write("diff-11.txt", "diff --git a/b b/b\n+eleven\n")
        tags = {"repo": "o/a", "issue": "7", "kind": "issue", "pr": "10"}
        out = json.loads(self.run_source("render", self.item(prs=[{"number": 10}, {"number": 11}], tags=tags)))
        self.assertIn("# Crash on start", out["doc"])
        self.assertEqual(sorted(out["prs"]), ["10", "11"])
        self.assertIn("# Other fix", out["prs"]["11"]["description"])
        self.assertEqual(out["prs"]["10"]["diff"], "diff --git a/a b/a\n+ten\n")

    def test_big_diff_is_cut_with_note(self):
        self.write("view.json", {"title": "Big", "author": {"login": "a"}, "body": "", "url": "u", "state": "OPEN", "comments": []})
        line = "+" + "x" * 99 + "\n"
        self.write("diff.txt", "diff --git a/small.txt b/small.txt\n+ok\n" + "diff --git a/big.txt b/big.txt\n@@ -0,0 +1 @@\n" + line * 60000)
        raw = self.run_source("render", self.item())
        self.assertLess(len(raw.encode()), 5 * 1024 * 1024)
        pr1 = json.loads(raw)["prs"]["1"]
        self.assertIn("Diff cut", pr1["description"])
        self.assertIn("small.txt", pr1["diff"])
        self.assertNotIn("big.txt", pr1["diff"], "whole files only")

    def test_check(self):
        for state, want in [("OPEN", {"state": "open"}), ("MERGED", {"state": "closed", "reason": "merged"}), ("CLOSED", {"state": "closed"})]:
            self.write("view.json", {"state": state})
            self.assertEqual(json.loads(self.run_source("check", self.item())), want)


if __name__ == "__main__":
    unittest.main()
