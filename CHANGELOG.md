# strip-wc-comments

## 0.1.1

### Patch Changes

- [#2](https://github.com/zeroedin/strip-wc-comments/pull/2) [`91b7c7f`](https://github.com/zeroedin/strip-wc-comments/commit/91b7c7fbe02bb45612720a0641a23caeaa0196ff) Thanks [@zeroedin](https://github.com/zeroedin)! - Replaced hand-rolled comment scanner with acorn tokenizer. Fixes false positives where `//` inside regex literals, multi-line template literals, and block comments was incorrectly treated as an inline comment.

## 0.1.0

### Minor Changes

- [`9b51e4c`](https://github.com/zeroedin/strip-wc-comments/commit/9b51e4c03f34477695b3f450a7d70e34c076a2dc) Thanks [@zeroedin](https://github.com/zeroedin)! - Initial release. CLI tool to strip JSDoc, inline, HTML, and sourcemap comments from distributed web component JS files.

  Before:

  ```js
  /** @summary My button */
  let MyButton = class MyButton extends LitElement {
    render() {
      // default slot
      return html`<!--
            summary: Button text
          --><slot
        ></slot>`;
    }
  };
  //# sourceMappingURL=my-button.js.map
  ```

  After:

  ```js
  let MyButton = class MyButton extends LitElement {
    render() {
      return html`<slot></slot>`;
    }
  };
  ```

  ```bash
  npx strip-wc-comments ./node_modules/@my-lib/elements/
  ```
