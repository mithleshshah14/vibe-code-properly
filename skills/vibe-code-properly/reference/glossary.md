# Words to explain the first time

| Term | Say |
|---|---|
| PRD | A short page saying who the feature is for and what they can do with it. |
| Mockup | A picture of the screen, made before building, so changes are cheap. |
| Technical design | How it will work behind the screen: what is stored, who may see it, what can fail. |
| Spec | The exact rules, for example "name: required, at most 80 characters". |
| Plan | The building steps, small and in order. |
| Test | Code that checks your app does what it should, so you don't have to click through it every time. |
| Test runner | The tool that runs the tests. Vitest and Jest are two. |
| Failing test first | Write the check before the code, so you know the check can catch a problem. |
| Breaking test | A test that tries to break the app with strange or hostile input. |
| Gherkin, scenario | A test story in plain English: Given, When, Then. |
| Commit | A saved step in your project's history that you can go back to. |
| Git | The tool that keeps that history. |
| Branch | A side copy of the history, so unfinished work does not mix with working code. |
| Server, browser | The server runs on a computer you control. The browser is on the visitor's side, and they can change anything there. |
| Route, saving address | An address your app answers, for example the one a form sends to. |
| Hook | A small script Claude Code runs by itself at a set moment. Here: before a commit or a database command. |
| Live (production) database | Where the app keeps real people's data. A test database is a separate copy for trying things. |
| Backup | A copy of the data, so a mistake can be put right. |
| Database user | A login for the database, with its own list of what it may do. Claude gets one of its own, `ai_agent`, that can only read the live database. |
| Migration | A file that changes how the database is built, for example a new column. |
| Environment variable | A setting kept outside the code, used for keys and passwords. |
| Deploy | Put the new version where people can use it. |
