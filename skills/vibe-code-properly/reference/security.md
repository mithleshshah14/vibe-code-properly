# Security check

The basics that are easy to miss. Check each one for the code you changed, and say "does not apply" when it does not.

1. **Keys stay secret.** A key or password lets a program use a service in your name. It never goes in the code, in git (the project's history), or in anything the browser downloads. Put it in an environment variable (a setting kept outside the code) and list that file in `.gitignore`. Some tools send variables with certain prefixes to the browser (`NEXT_PUBLIC_`, `VITE_`, `PUBLIC_`); never use those for secrets. A key that was ever committed or shown is leaked: replace it.
2. **The server checks who is asking, on every request.** Hiding a button protects nothing: anyone can call the address behind it directly.
3. **People only see and change their own data.** For every read, update and delete, check the item belongs to the person asking, not only that they are signed in. Test it: as one person, ask for another person's item.
4. **The server checks every value again.** Checks in the browser are a convenience and can be skipped.
5. **Public forms have limits.** Sign up, sign in, contact and "send me an email" forms need a limit on tries per person and per address, or a script will hammer them.
6. **Uploads have limits.** Size, type (look at the content, not just the name), number of files. Never use the uploaded name as a file path.
7. **No secrets in logs.** Logs are the notes the app writes while it runs. No passwords, keys, sign-in tokens or personal data in them.
8. **Database queries use parameters**, never text glued together from what a person typed. The same for shell commands.
9. **What people typed is shown as text**, not as HTML.
10. **Error messages say what to do**, without showing code, file paths or database details.

If the app takes payments or holds health, children's or identity data, tell them it needs a review by someone who does security.
