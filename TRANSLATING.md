# Translating git-sea

git-sea is in English and Italian. Translations into other languages are welcome as pull requests.
You need a GitHub account and a text editor. You do not need to know Rust or React.

## How texts work

- Every text of the interface is in `src/lib/i18n/`, one file per language: `en.ts`, `it.ts`, and so on.
- `en.ts` is the reference. Every other file has the same keys, in the same groups.
- A text that a language leaves out shows in English. You can send a partial translation and finish it later.
- Some texts are functions, because they contain values. Keep the parameters and translate only the words:

  ```ts
  // en.ts
  commits: (n: number) => `${n} commits`,
  // de.ts
  commits: (n) => `${n} Commits`,
  ```

- Comments in `en.ts` explain where a text appears. Read them when a text is unclear.

## Add a new language

1. Check the [open pull requests](https://github.com/ehystiv/git-sea/pulls). If someone already translates your language, help them there.
2. Fork the repository and create a branch, for example `i18n-de`.
3. Create `src/lib/i18n/<code>.ts`. Use a lower-case [BCP 47](https://www.rfc-editor.org/info/bcp47) code: `de`, `fr`, `pt-br`, `zh-hans`. Start from this:

   ```ts
   import type { Translation } from "./translation";

   export const de: Translation = {
     settings: {
       title: "Einstellungen",
     },
   };
   ```

4. Copy groups from `en.ts` and translate them. Leave out any group you do not translate yet.
5. Add your language to `LANGUAGES` in `src/lib/i18n/languages.ts`:

   ```ts
   import { de } from "./de";
   // ...
   { code: "de", name: "Deutsch", intl: "de-DE", messages: de },
   ```

   - `name` is the language's name in the language itself.
   - `intl` is the locale for dates and numbers.

6. Check your work (see below).
7. Open a pull request with the **Translation** template: add `?template=translation.md` to the URL of the "Open a pull request" page.

## Update a language

1. Run `pnpm i18n:status`. It lists, for each language, the texts still in English.
2. Translate those texts in the language's file.
3. Open a pull request with the **Translation** template.

## Check your work

You need [Node.js](https://nodejs.org) 22 and [pnpm](https://pnpm.io) 10.

```sh
pnpm install
pnpm build            # fails if a key does not exist in en.ts, or has the wrong type
pnpm test             # the same checks, and the language list
pnpm i18n:status      # how much of each language is translated
```

The CI runs the same checks on every pull request.

To see your language in the app, run it as the README explains under "Getting started" (it needs
Rust), then choose the language in Settings. If you cannot run it, say so in the pull request: a
maintainer will send screenshots.

## Style

- Write as the operating system does in your language: same terms, same tone, same form of address.
- Keep Git terms that users know in English, such as commit, branch, merge, rebase, stash, when your language usually does. Otherwise use the term the Git documentation in your language uses.
- Keep the same punctuation at the end: `…` in a menu item means it opens a dialog.
- Do not translate keyboard shortcuts, file names, or command names such as `git fetch`.
- Keep texts short. Buttons and menu items have little space.

## What stays in English

The native menu bar and a few messages from the backend (CI and fetch) are written in Rust, in
`src-tauri/src/`. They are available in English and Italian only. In other languages they show in
English. If you want to translate them too, say so in the pull request.

## Review

The maintainers cannot read every language. A translation pull request is merged when:

- the CI checks pass, and
- the texts look complete and consistent, and
- for a new language, another speaker reviewed it, where possible.

If you speak a language that has a pull request open, a review is the most useful help you can give.

By sending a translation you agree to license it under the same terms as the project (MIT or Apache-2.0).
