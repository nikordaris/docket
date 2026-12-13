# Contributing to Docket

Thanks for helping. Issues and pull requests are welcome.

## How contributions are licensed

Docket is published under the [PolyForm Shield License 1.0.0](LICENSE): anyone can use it, at home or at
work, but not to build or sell a product that competes with it. To keep that possible (and to let the
maintainer offer other licenses later, for example to a company that wants different terms), contributions
come in under a broader license than the one Docket goes out under:

**By submitting a contribution, you license it to the maintainer (Nick Harris) and to every recipient of
Docket under the [Apache License, Version 2.0](https://www.apache.org/licenses/LICENSE-2.0), and you agree
the maintainer may distribute it as part of Docket under any license, including the PolyForm Shield License
and commercial licenses.** You keep the copyright in your work.

You also certify the [Developer Certificate of Origin 1.1](https://developercertificate.org/): you wrote the
contribution or otherwise have the right to submit it under these terms. Sign off each commit to say so:

```bash
git commit -s   # adds "Signed-off-by: Your Name <you@example.com>"
```

Don't submit code you copied from elsewhere unless its license is compatible with the above (MIT, BSD,
Apache-2.0 and similar are fine; GPL-family code is not), and say where it came from in the PR.

## Before you open a PR

See the [README](README.md) for dev setup. Run `npm test` and `(cd src-tauri && cargo test --lib)`. If you
add or upgrade a dependency, run `npm run notices` and commit the updated `THIRD_PARTY_NOTICES.md`.
