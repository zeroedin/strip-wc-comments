---
"strip-wc-comments": minor
---

Initial release. CLI tool to strip JSDoc, inline, HTML, and sourcemap comments from distributed web component JS files.

Before:

```js
/** @summary My button */
let MyButton = class MyButton extends LitElement {
    render() {
        // default slot
        return html `<!--
          summary: Button text
        --><slot></slot>`;
    }
};
//# sourceMappingURL=my-button.js.map
```

After:

```js
let MyButton = class MyButton extends LitElement {
    render() {
        return html `<slot></slot>`;
    }
};
```

```bash
npx strip-wc-comments ./node_modules/@my-lib/elements/
```
