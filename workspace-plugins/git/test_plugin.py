"""Tests for the git workspace plugin. Run: python3 -m unittest test_plugin.py"""
import json
import os
import stat
import subprocess
import sys
import tempfile
import textwrap
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
PLUGIN = os.path.join(HERE, "plugin.py")

# `gh repo clone X dir` clones the local origin; `gh pr checkout` switches to `feature`, as the real one would.
FAKE_GH = textwrap.dedent('''\
    #!/bin/sh
    echo "$*" >> "$FAKE_DIR/gh.log"
    case "$1 $2" in
      "repo clone") exec git clone -q "$FAKE_DIR/origin" "$4" ;;
      "pr checkout") exec git checkout -q feature ;;
    esac
    exit 1
''')


def git(cwd, *args):
    subprocess.run(["git", "-C", cwd, "-c", "user.email=t@t", "-c", "user.name=t", *args],
                   check=True, capture_output=True)


class GitPluginTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.fx = os.path.realpath(self.tmp.name)
        origin = os.path.join(self.fx, "origin")
        os.makedirs(origin)
        git(origin, "init", "-q", "-b", "main")
        git(origin, "commit", "-q", "--allow-empty", "-m", "init")
        git(origin, "branch", "feature")
        gh = os.path.join(self.fx, "gh")
        with open(gh, "w") as f:
            f.write(FAKE_GH)
        os.chmod(gh, os.stat(gh).st_mode | stat.S_IEXEC)
        self.ws = os.path.join(self.fx, "ws")
        os.makedirs(self.ws)

    def tearDown(self):
        self.tmp.cleanup()

    def run_plugin(self, cmd, req, ok=True):
        env = {"PATH": self.fx + ":/usr/bin:/bin", "HOME": self.fx, "FAKE_DIR": self.fx}
        p = subprocess.run([sys.executable, PLUGIN, cmd], input=json.dumps(req), capture_output=True,
                           text=True, env=env, cwd=self.ws)
        if ok:
            self.assertEqual(p.returncode, 0, p.stderr)
        return p

    def gh_calls(self):
        try:
            with open(os.path.join(self.fx, "gh.log")) as f:
                return f.read().splitlines()
        except FileNotFoundError:
            return []

    def add(self, repo="o/n"):
        return self.run_plugin("add", {"workspace": "w", "name": "code", "config": {"repo": repo}})

    def prepare(self, slug="manual-0123456789ab", tags=None, repo="o/n", ok=True):
        req = {"workspace": "w", "name": "code", "config": {"repo": repo}, "itemDir": "/tmp/item",
               "item": {"slug": slug, "source": "manual", "id": "x", "title": "t", "tags": tags or {}, "payload": None}}
        return self.run_plugin("prepare", req, ok=ok)

    @staticmethod
    def dir(p):
        out = json.loads(p.stdout)
        assert len(out["dirs"]) == 1, out
        return out["dirs"][0]

    def branch(self, path):
        return subprocess.run(["git", "-C", path, "branch", "--show-current"], capture_output=True, text=True).stdout.strip()

    def test_add_clones_once(self):
        self.add()
        self.assertTrue(os.path.isdir(os.path.join(self.ws, "repo", ".git")))
        self.assertEqual(self.add().stdout.strip(), "already cloned")
        self.assertEqual(len(self.gh_calls()), 1)

    def test_add_with_url_uses_git(self):
        self.add(repo=os.path.join(self.fx, "origin"))
        self.assertTrue(os.path.isdir(os.path.join(self.ws, "repo", ".git")))
        self.assertEqual(self.gh_calls(), [])

    def test_prepare_without_pr_is_detached_and_reused(self):
        self.add()
        cwd = self.dir(self.prepare())
        self.assertEqual(cwd, os.path.join(self.ws, "worktrees", "manual-0123456789ab"))
        self.assertEqual(self.branch(cwd), "")
        with open(os.path.join(cwd, "scratch.txt"), "w") as f:
            f.write("keep me")
        again = self.dir(self.prepare())
        self.assertEqual(again, cwd)
        self.assertTrue(os.path.exists(os.path.join(cwd, "scratch.txt")))

    def test_prepare_checks_out_pr_when_repo_matches(self):
        self.add()
        # The workspace was set up from a URL; the item names the repo as owner/name.
        cwd = self.dir(self.prepare(tags={"repo": "o/n", "pr": "7"}, repo="https://github.com/O/N.git"))
        self.assertEqual(self.branch(cwd), "feature")
        ctx = json.loads(self.prepare(tags={"repo": "o/n", "pr": "7"}, repo="https://github.com/O/N.git").stdout)["context"]
        self.assertIn("on branch feature", ctx)
        self.assertIn("CLAUDE.md", ctx)
        self.assertIn("pr checkout 7", self.gh_calls()[-1])

    def test_prepare_ignores_pr_from_another_repo(self):
        self.add()
        cwd = self.dir(self.prepare(tags={"repo": "other/repo", "pr": "7"}))
        self.assertEqual(self.branch(cwd), "")
        self.assertFalse(any("pr checkout" in c for c in self.gh_calls()))

    def test_branch_in_use_is_clear_and_cleans_up(self):
        self.add()
        git(os.path.join(self.ws, "repo"), "checkout", "-q", "feature")
        p = self.prepare(tags={"repo": "o/n", "pr": "7"}, ok=False)
        self.assertNotEqual(p.returncode, 0)
        self.assertIn("already checked out", p.stderr)
        self.assertFalse(os.path.exists(os.path.join(self.ws, "worktrees", "manual-0123456789ab")))

    def release(self, slug="manual-0123456789ab", ok=True):
        req = {"workspace": "w", "name": "code", "config": {"repo": "o/n"}, "itemDir": "/tmp/item",
               "item": {"slug": slug, "source": "manual", "id": "x", "title": "t", "tags": {}, "payload": None}}
        return self.run_plugin("release", req, ok=ok)

    def test_release_removes_the_worktree_and_frees_the_branch(self):
        self.add()
        cwd = self.dir(self.prepare(tags={"repo": "o/n", "pr": "7"}))
        self.assertEqual(self.branch(cwd), "feature")
        with open(os.path.join(cwd, "scratch.txt"), "w") as f:
            f.write("uncommitted")
        self.assertEqual(self.release().stdout.strip(), "removed")
        self.assertFalse(os.path.exists(cwd))
        listed = subprocess.run(["git", "-C", os.path.join(self.ws, "repo"), "worktree", "list"],
                                capture_output=True, text=True).stdout
        self.assertNotIn("manual-0123456789ab", listed)
        # The branch is free: another item can check the same PR out.
        other = self.dir(self.prepare(slug="manual-abcdefabcdef", tags={"repo": "o/n", "pr": "7"}))
        self.assertEqual(self.branch(other), "feature")
        # Releasing again is fine.
        self.assertEqual(self.release().stdout.strip(), "no worktree")

    def test_bad_slug_is_refused(self):
        self.add()
        p = self.prepare(slug="../escape", ok=False)
        self.assertNotEqual(p.returncode, 0)


if __name__ == "__main__":
    unittest.main()
