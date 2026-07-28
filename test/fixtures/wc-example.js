var _WcExample_logger;
import { LitElement, html } from 'lit';
import { customElement } from 'lit/decorators/custom-element.js';
import { property } from 'lit/decorators/property.js';
/**
 * An example web component for testing comment stripping.
 *
 * @summary Example element for tests
 *
 * @alias example
 *
 */
let WcExample = class WcExample extends LitElement {
    constructor() {
        super(...arguments);
        /** The variant style of the element. */
        this.variant = 'primary';
        /** Whether the element is disabled. */
        this.disabled = false;
    }
    render() {
        const slot = html `<!--
          summary: Default slot
          description: |
            The main content area. Slot any inline content
            or block-level elements here.
    --><slot></slot>`;
        const header = html `<!--
          summary: Header slot
          description: |
            Optional header content displayed above the main slot.
    -->
    <slot name="header"></slot>`;
        // container element for layout
        return html `
      <!-- wrapper for styling -->
      <div id="container"
           part="container">
        ${header}
        ${slot}
      </div>`;
    }
    rewritePath(path) {
        if (typeof path === "string" && /^\.\.?\//.test(path)) {
            return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
                return tsx ? ".jsx" : ".js";
            });
        }
        return path;
    }
    /* legacy method — kept for backwards compat */
    getUrl() {
        return `https://example.com`;
    }
    getStyles() {
        return css `
      :host {
        /* fallback color */
        color: var(--my-color, #333);
        // this line inside css template should stay
        display: block;
      }
    `;
    }
    firstUpdated() {
        // workaround for lit-ssr bugs
        if (typeof window !== 'undefined') {
            this.removeAttribute('defer-hydration');
        }
        // TODO: remove in next major version
        const el = this.shadowRoot?.querySelector('slot');
    }
};
WcExample = __decorate([
    customElement('wc-example')
], WcExample);
export { WcExample };
//# sourceMappingURL=wc-example.js.map
