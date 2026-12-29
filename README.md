# vibe-code-properly

Build apps with AI the way good developers do: plan it, design it, build it, try to break it, then ship it.

This is for people who build with AI ("vibe code") and were never taught how software gets made. It works with [Claude Code](https://code.claude.com/docs).

## What you get

- **A skill**, which is a set of instructions Claude Code reads when the job calls for it. It walks you through the steps in order, explains each new word the first time, and stops to ask for your yes before the big moves.
- **A commit check.** A commit is a saved step in your project's history. The check is a hook (a small script Claude Code runs by itself) that refuses Claude's commit when the steps were skipped.
- **A database user for Claude only.** Claude asks you to create a user called `ai_agent` that can read your live database but not change it. Commands that open a database as anyone else are refused.
- **A database check.** Before Claude changes a database that may be live, you get a box to allow or refuse it. Deletes of more than 1,000 rows are refused.
- **Short templates** for the documents, a list of values to break your app with, and a basic security list.

## The order of work

| Building something new | Changing or fixing something |
|---|---|
| Requirements page, screen picture (mockup), technical design, exact rules (spec), plan | Mockup if the screen changes, short spec and plan |
| Tests that fail first, then code | List what the change touches, update those tests, then code |
| Test stories in plain English | Update the test stories |
| Try to break it, simplify, security check, commit | Try to break it, simplify, security check, commit |

A test is code that checks your app does what it should. A typo or a colour takes a short path: change it, run the tests, commit.

## Install

You need Claude Code, [Node.js](https://nodejs.org) and [git](https://git-scm.com). Pick **one** of the two ways, not both.

**As a plugin** (an add-on for Claude Code). Type these inside Claude Code, one at a time:

```
/plugin marketplace add mithleshshah14/vibe-code-properly
/plugin install vibe-code-properly@vibe-code-properly
```

**Or copy it into your account.** In a terminal (the window where you type commands):

```
git clone https://github.com/mithleshshah14/vibe-code-properly.git
cd vibe-code-properly
node install.js
node install.js --yes
```

The first `node install.js` only shows what would change. `--yes` does it. It adds the skill to your `.claude/skills` folder and one entry (for both checks) to `.claude/settings.json` (Claude Code's settings file), keeping your other settings. It saves a backup of that file first.

Then start a new Claude Code session, open your project and say what you want to build.

You install it once per computer, not once per project. It then works in every project you open with Claude Code.

## Uninstall

Plugin: type `/plugin uninstall vibe-code-properly@vibe-code-properly` inside Claude Code.

Copied: in the cloned folder, run `node install.js --uninstall`, then `node install.js --uninstall --yes`. It removes only what it added. Files you changed are kept.

## What a session looks like

A made-up example, shortened:

> **You:** Add a contact form.
>
> **Claude:** This is a new feature: visitors can do something they couldn't before. First a PRD, a short page saying who it is for and what they can do. One question: should each message come to your email, or show on a page only you can open? I suggest the page, it is simpler.
>
> **You:** The page.
>
> **Claude:** Here is the PRD. Is this what you want?
>
> *(mockup, design, spec, tests, code)*
>
> **Claude:** Now I try to break it. A message of 100,000 characters was saved in full. I added a limit and kept that test.

## The commit check

It runs when Claude Code is about to run `git commit`. It looks at the files changed since your last commit.

**It lets the commit through** when only documents, styles, settings files or tests changed, when code was only deleted, when the fix is tiny (at most 3 changed lines, no new file, nothing that saves data on the server), and for a project's first commit or a merge (joining two lines of history).

**Otherwise it asks for:**

- a spec under `docs/`, changed in this commit (or earlier on the same side branch), with a line `Type: change` or `Type: new feature` and a plan;
- for a new feature, the requirements page and technical design beside it;
- if a screen file changed, a `Mockup:` line in the spec;
- if a form, or an address that saves data, changed: a "Create, read, update, delete" section and a test story tagged `@break`;
- breaking tests (tests that attack your app with bad input, with titles starting `break: `) that import the changed code. It runs them with Vitest or Jest, two common test tools. Each changed form or saving address needs at least 5 passing cases.

A refusal looks like this:

```
vibe-code-properly: this commit is not ready yet.
- No spec (a short page saying exactly what will change). Add or update docs/<name>/spec.md with a line "Type: change" or "Type: new feature".
- No scenario tagged @break. Add one to a .feature file (plain-English test story), for example docs/<name>/<name>.feature.
- No breaking test uses the changed code. Write a test whose title starts "break: " and that imports, for example, app/api/notes/route.js
Claude: follow the vibe-code-properly skill and do the missing work. Do not work around this check.
You (the person): to commit anyway, run "git commit" yourself in your own terminal window. The check only watches Claude.
```

With neither Vitest nor Jest listed in `package.json` (the file that describes a Node.js project), it still asks for the documents, says the tests were not checked, and tells you how to switch that on.

**Python, Flutter, Go, Java and other projects** (no `package.json` at the top): it asks for the same documents, and for at least one breaking test in the same change. That is a test whose title starts `break: `, or whose name starts `test_break` or `TestBreak`. It does not run those tests, and says so.

### Skipping it once

Run `git commit` yourself, in your own terminal window. The check only watches the commands Claude runs, so yours go through. There is no switch for Claude to skip it.

## Claude's own database user

Most apps have one database login, and it can change and delete everything. If Claude uses that one, a single wrong command can cost you your data.

So before Claude opens a database for the first time, it asks if there is a user called `ai_agent`. If not, it stops, gives you the commands to create it, and waits:

| Database | What `ai_agent` can do |
|---|---|
| Live | Read, nothing else |
| Test | Read, add, change and delete rows |

You run the commands and make up the password. Put it in your settings file, not in the chat. After that Claude uses only this user. When something has to change in the live database, Claude gives you the command and you run it.

The check refuses a command that opens Postgres, MySQL, MariaDB, MongoDB or SQL Server when it can't see that the user is `ai_agent`, even if it only reads. Databases on your own computer (`localhost`, an SQLite file) are left alone. The commands to create the user are in [reference/database.md](skills/vibe-code-properly/reference/database.md).

What Claude reads is sent to the company that runs it. Leave out tables you don't want it to read; the guide shows how.

## The database check

A live (production) database holds your real users' data, and there is no undo button. The skill tells Claude to do this before it changes one:

1. Say what the change would affect: which tables, how many rows, what your users would notice.
2. Ask if you want a backup (a copy of the data). If you say yes, make it and check that it works.
3. Ask for your yes to the change itself, then give you the command to run.

A second hook step backs this up:

| Claude wants to | What happens |
|---|---|
| Open a database that is not on your computer as another user than `ai_agent` | Refused, also for reading |
| Read data as `ai_agent` | Nothing, it goes through |
| Change a database plainly on your computer (`localhost`, an SQLite file) | Nothing, it goes through |
| Add, change or delete data, or change tables, anywhere else | You get a box to allow or refuse it |
| Delete without showing it is 1,000 rows or fewer, empty or remove a table, reset the database | Refused. You can run it yourself in your own terminal window |

If Claude Code is set not to ask you anything (`bypassPermissions` or `dontAsk`), changes are refused instead of asked.

It can't tell a live database from a test one on the internet, so it asks for both.

## Limits

Please read these. The checks are a guard rail, not a guarantee. Keep automatic backups switched on at your database provider either way.

- It can see that documents and tests exist and pass. It cannot tell whether they are any good.
- "A form or saving address" is found by reading the text: HTML form fields, Next.js route handlers, server actions and `pages/api`, Express-style `app.post(...)`, SvelteKit and Remix actions, Nest `@Post()`, tRPC `.mutation()`. Other styles are not recognised.
- In projects without a `package.json` it knows Flutter, SwiftUI, Jetpack Compose, Flask, FastAPI, Django, Spring, Laravel and plain PHP, reads Python, Dart, Kotlin, Java, Swift, Go, Rust, Ruby, PHP, C# and JavaScript files, and never runs the tests. It can't see whether the breaking test uses the changed code.
- An address that only reads data (`GET`) does not count as a saving address, so it has no minimum number of bad values. Database files, config, `.html` and `.astro` files are not checked. The mockup is only asked for `.jsx`, `.tsx`, `.vue` and `.svelte` files.
- In a project with a `package.json`, a test counts only if it imports the code, directly or through other files. A test that calls a running server over the network does not count. Import shortcuts other than `@/`, `~/`, `$lib/` and `src/` are not followed.
- A tiny change can still be a serious one, for example removing one permission line outside a server file. Deleting a whole file is not checked.
- It looks at all uncommitted changes, even ones you are not committing.
- It reads `package.json` at the top of the project only, so a project with several apps in subfolders needs its test tool listed there. With a `package.json` there, files in other languages are not checked.
- A commit made some other way (a script, a git alias, another tool) is not seen.
- Running the check runs your project's tests on your computer, as `npm test` does. Don't use it on a project you don't trust, and keep tests away from real data.
- The hook has a time limit of a little over 3 minutes. Tests that take longer than 2.5 minutes make it refuse.
- It is not a security audit.

For the two database checks:

- It reads the text of the command, and SQL files given to it. It can't see what a script, your app or a migration file does. There, Claude only has the skill's instructions to go by.
- It can't see which login a script, your app, a migration tool or a connected database tool (MCP) uses, or what a script on another computer does. The real wall is what `ai_agent` is allowed to do in the database, so give it no more than the guide says.
- It knows the common tools: `psql`, `mysql`, `sqlite3`, `mongosh`, `redis-cli`, `sqlcmd`, Prisma, Drizzle, Supabase, Knex, Sequelize, TypeORM, Rails, Django, Laravel and a few more, and database tools connected to Claude (MCP). It does not know every tool.
- The number of rows does not include rows in other tables that are deleted with them. Claude is told to count those too.
- It asks more often than needed. A backup is offered by Claude, the check can't see whether one was made.
- A live database reached through `localhost` (a tunnel) looks like one on your computer.

To run the check by hand: `node skills/vibe-code-properly/scripts/check.js path/to/your/project`, from the cloned folder.

## Optional: ponytail

[ponytail](https://github.com/DietrichGebert/ponytail) by DietrichGebert is a separate, MIT-licensed skill that pushes Claude to write less code. It can help with the "simplify" step. You don't need it, and it is not part of this project.

## Licence

Source available: [MIT with the Commons Clause](LICENSE). In plain words:

- You can use it and change it for free, also while building apps that you sell.
- You may not sell this skill itself, or a service whose value comes mostly from it, without a paid licence. To ask for one, open an issue in this repository.

The LICENSE file is what counts.

## Credit

Made by Mithlesh Shah.
