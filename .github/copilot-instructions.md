# Coding guidelines

These rules apply to every code edit in this repository.

## Code quality

- Keep the code readable and efficient.
- If both cannot be achieved, prioritize readability over efficiency.
- Never change functional logic or features unless explicitly asked.

## Commenting rules

- Write all comments in English.
- Every function or method starts with a comment of at most 2 lines that says what it does and, if applicable, how.
- Add inline comments of at most 1 line at non-obvious steps within functions or elsewhere.
- Every file and class starts with a comment of at most 5 lines that describes its purpose.
- Keep existing comments accurate when changing the code they describe.

## Chat

### File links

- The workspace path contains spaces (`VS Code Repositories`), so always wrap every file or folder link target in angle brackets, e.g. `[index.css](<C:/VS Code Repositories/Datenbereinigung 3.0/src/index.css>)`. This applies to every link in every response.
- Use forward slashes in link targets, and never leave a target with spaces unwrapped.

### Changelog

- At the end of every response to a prompt, add "Veränderte Dateien : " followed by a short comma-separated list of all files that were changed in that response.
- Each entry in the list should link to the respective file.
- Include only the files that were actually modified, not the ones that were read or referenced.
