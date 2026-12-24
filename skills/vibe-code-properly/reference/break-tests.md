# Breaking tests

A breaking test feeds the app something it did not expect and checks it copes.

First make a list with one row per field: form, field, who can reach it, the rule on the server. You are done when every row is tested, or has a reason it does not apply.

Test the server first, because it decides what gets saved. The server is the part of the app that runs on a computer you control, not in the visitor's browser. Then test the screen, on a computer and a phone width.

| Kind of field | Try at least |
|---|---|
| Any text | empty, only spaces, one over the limit, 100,000 characters, `<script>alert(1)</script>`, emoji, right-to-left text, invisible control characters, a number or a list instead of text |
| Email | made-up domain, more than 64 characters before the @, two @, no dot, spaces inside |
| Phone | `1561456`, letters, 30 digits, no country code |
| Web address | `javascript:alert(1)`, `http://localhost`, made-up domain, very long |
| Number, money | negative, zero, huge, many decimals, text |
| Date, time | impossible date, year 0001 and 9999, in the past, end before start |
| Choice | a value that is not in the list |
| File | empty, wrong type, wrong type renamed to look right, too big, very long name |
| Who and when | signed out, another person's item, no permission, pressed twice, already deleted |

It is broken if it crashes, saves wrong data, cuts text without saying so, shows a message that does not say what is wrong, puts the message next to the wrong field or leaves it there after a fix, or lets a long value push the page sideways where it is shown.

## Writing them

Title starts with `break: `, one case per value, and the test imports the code it attacks:

```js
import { it, expect } from 'vitest' // with Jest, delete this line
import { saveItem } from '../lib/items'

it.each(['', '   ', 'x'.repeat(100_000), 42, null])('break: item name %j', async (name) => {
  expect((await saveItem(name)).ok).toBe(false)
})
```

A test that only checks a good value is not a breaking test.
