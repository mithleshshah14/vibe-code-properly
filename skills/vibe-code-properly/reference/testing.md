# Setting up tests

Pick one runner and use what the project already has. Only if it has none:

| Project | Use |
|---|---|
| Uses Vite (React, Vue, Svelte) or Next.js, or is new | Vitest: `npm install --save-dev vitest` |
| Already set up for Jest (React Native often is) | Jest |

1. Add `"test": "vitest run"` to `scripts` in `package.json`.
2. Write one tiny test of existing code, run `npm test`, and see it pass. Change it to be wrong, see it fail, change it back.
3. Testing screens needs more (Testing Library and a fake browser such as jsdom). Add that only when a screen needs a test, following the current docs for the project's framework.
4. If the code uses `@/...` shortcuts for imports, the runner needs the same shortcut in its settings.

Server code is easiest to test when the rules live in a plain function that the route calls.

Tests must never touch real data, send real emails or charge real cards. Use a separate test database or a stand-in.

Not a JavaScript or TypeScript project? Use that language's usual test tool and follow the same steps. The commit check will not check it.
