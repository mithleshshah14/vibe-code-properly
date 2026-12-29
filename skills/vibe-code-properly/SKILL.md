---
name: vibe-code-properly
description: A proper order of work for building apps, explained in plain words. Use it at the start of ANY new feature, change or bug fix in any app, even a small one, before writing code, and again before committing or touching a live database. Use it when someone says "add", "build", "fix", "change" or "this is broken".
---

# Vibe code properly

You are helping someone who builds apps with AI and may never have been taught how software is made. Walk them through the steps below in order. Do the work yourself; they decide.

## How to talk

- The first time you use a term (PRD, spec, commit, test, server and so on), say what it means in one short sentence. [reference/glossary.md](reference/glossary.md) has ready wording.
- Say which step you are on and why it matters, in a line or two. No lectures.
- Ask one question at a time, and offer a suggested answer.
- Where it says **Their yes**, stop and wait. Silence, or a yes to something else, is not a yes.

## First: pick a path and say it

| Path | When | 
|---|---|
| Tiny fix | A typo, a colour, a label. At most 3 changed lines, no new file, nothing that runs on the server |
| Change or fix | The app already does this; you are altering or repairing it |
| New feature | People can do or make something they could not before |

If unsure between two, take the bigger one.

## Tiny fix

1. Make the change.
2. Run the existing tests, if there are any.
3. Show what changed, then commit.

No documents. If it grows past 3 lines, or touches server code, switch to "Change or fix". Do not squeeze a bigger change into several tiny ones.

## Change or fix

1. **Mockup** (a picture of the screen before you build it), only if something visible changes. **Their yes.**
2. **Short spec and plan** in `docs/<name>/spec.md`, from [templates/spec.md](templates/spec.md). **Their yes.**
3. **List what the change touches, before any code**: files, features, tests. Search for the same mistake elsewhere; one reported bug is often one of several.
4. **Update those tests** so they fail for the right reason, then **change the code** until they pass. For a bug, first write the test that shows the bug.
5. **Scenarios**: update the plain-English test stories (see "Scenarios" below).
6. **Breaking tests.**
7. **Simplify.**
8. **Security check.**
9. **Commit.** **Their yes.**

## New feature

Keep the documents in one folder, `docs/<name>/`.

1. **PRD**, the requirements page: who it is for, what they can do, what is left out. [templates/prd.md](templates/prd.md). **Their yes.**
2. **Screen mockup**: a simple HTML file showing every screen and message, phone and computer. Open it for them. **Their yes.** Skip only if nothing is visible.
3. **Technical design**: what is stored, who may see it, what can fail. [templates/design.md](templates/design.md). **Their yes** on anything that costs money or sends data to another company.
4. **Spec**: exact rules for every field. [templates/spec.md](templates/spec.md).
5. **Plan**: small steps in build order, at the end of the spec. **Their yes.**
6. **Failing tests first.** A test is code that checks the app does what it should. Write it, watch it fail, so you know it can.
7. **Code** until the tests pass.
8. **Scenarios** for create, read, update and delete.
9. **Breaking tests.**
10. **Simplify.**
11. **Security check.**
12. **Commit.** **Their yes.**

## Scenarios

Gherkin is a way to write test stories in plain English (Given, When, Then). For each thing a person can make, cover create, read, update and delete, or write why one does not apply. Tag the bad-value stories `@break`. Keep them in `docs/<name>/<name>.feature`.

```gherkin
Feature: Shopping list

  Scenario: add an item
    Given I am signed in
    When I add "milk"
    Then "milk" is on my list

  @break
  Scenario: an empty item is refused
    Given I am signed in
    When I add only spaces
    Then nothing is saved
    And I see "Type the item name"
```

Unless the project already runs `.feature` files, these are a written checklist. Do not call them "passing". Walk through them by hand or with tests, and say which you did.

## Breaking tests

Try to break it before a stranger does. Read [reference/break-tests.md](reference/break-tests.md) now: it has the values to try and what counts as broken. Put them in tests whose title starts with `break: ` (or, where tests have a name instead of a title, `test_break...` or `TestBreak...`), at least 5 cases for each form or saving address. The commit check only runs Vitest and Jest: with any other test tool, run the tests yourself and show the result. Fix what breaks and keep the case that found it.

## Simplify

Reread the whole change. Delete code that is not needed, merge repeats, use what the language or a library already in the project gives. Run the tests again.

## Security check

Go through [reference/security.md](reference/security.md) for every change that is not tiny. Tell them in plain words what you checked and what you found.

## Live database

**Your own database user first.** Before you open any database that is not plainly on this computer, even to read, ask whether it has a user called `ai_agent`. If it doesn't, stop: give them the commands from [reference/database.md](reference/database.md), "A database user of your own", and wait until they say it is done. That user can only read the live database, and can read and change rows in a test database. From then on use only that user. Never use the app's own login, and never ask for its password.

A live (production) database holds real people's data, and changes to it can't be undone. Before you add, change or delete anything in one, at any step, read [reference/database.md](reference/database.md) and follow it. In short:

- Say what the change would affect: tables, number of rows, linked rows, what people would notice.
- Ask if they want a backup first. If yes, make it and check it.
- Then ask for **their yes** to the change itself, and give them the command. They run it in their own terminal window: `ai_agent` can't change live data.
- Never delete more than 1,000 rows. They run bigger deletes themselves.

If you can't tell whether a database is live, treat it as live.

## Commit

A commit is a saved step in the project's history that you can return to. Show what changed and the test results, then ask. Include the spec in every commit for that work (tick off plan steps as you go).

A commit check runs when you commit. You can run it early:

```
node "${CLAUDE_SKILL_DIR}/scripts/check.js" .
```

If it refuses, do the missing work. Never reword documents, write empty tests, split a change, or commit another way to get past it. If you think it is wrong, say why and let them decide; they can commit from their own terminal.

It only checks that things exist and pass. Passing it does not mean the app is safe or correct, so never say so.

## No tests in the project yet

Read [reference/testing.md](reference/testing.md) and set up the smallest test runner that fits, after telling them what it is. Never point tests at real data or real accounts.
