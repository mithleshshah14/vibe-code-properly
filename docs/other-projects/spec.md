# Commit check for projects without a package.json

Type: change
Mockup: none, only text in the terminal changes

**What is wrong today:** without a `package.json` at the top of the project, the commit check looks at nothing. Python, Flutter, Go, Java and similar projects can skip every step.

## Rules

1. A project with a `package.json` at the top works exactly as before.
2. Without one, the check looks at changed code in the common languages: Python, Dart, Kotlin, Java, Swift, Go, Rust, Ruby, PHP, C#, and JavaScript files.
3. It asks for the same documents, with the same free passes: documents only, deleted files, tiny fixes, the first commit, merges.
4. A changed screen is recognised in Flutter, SwiftUI and Jetpack Compose, and in `.jsx`, `.tsx`, `.vue` and `.svelte` files.
5. A form or an address that saves data is recognised in Flutter, SwiftUI, Flask, FastAPI, Django, Spring, Laravel and plain PHP.
6. It asks for at least one breaking test in the same change: a test whose title starts `break: `, or whose name starts `test_break` or `TestBreak`.
7. It does not run those tests, because each language has its own way. It says so, so nobody takes a pass for "the tests are green".

## What it touches

`check.js`, its tests, and the README (the commit check and Limits). The database check and the installer stay as they are.

## Create, read, update, delete

Does not apply: the check only reads the project and stores nothing.

## Breaking tests

A test file without a breaking test, a breaking test in a file that is not a test, an old breaking test that was not changed, an old spec, unreadable or empty files, folder names that only look like tests.

## Implementation plan

- [x] Failing tests
- [x] Code
- [x] README
- [x] All tests, and a try on real projects
