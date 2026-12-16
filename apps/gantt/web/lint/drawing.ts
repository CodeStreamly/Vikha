// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What `presentation/` may not do: draw an element, a style or markup of its own.
 *
 * @remarks
 * `presentation/` mounts the design system's components and passes them props (`.claude/rules/design.md`). It may
 * reach the DOM to find the root it mounts into, but every element is a design-system component handed to
 * `createElement` by name, and no style, class, inline CSS or raw markup is set from the page. The selectors feed
 * `no-restricted-syntax` in the `presentation/` block of `config.ts`.
 */

/** The message every selector shares, naming where the look comes from. */
const MESSAGE =
  'presentation/ only mounts design-system components: no element, style, class or markup of its own (.claude/rules/design.md).';

/** An element the page would make itself, a style it would set, or markup it would write. */
const SELECTORS = [
  "CallExpression[callee.property.name='createElement'][arguments.0.type=/^(?:Literal|TemplateLiteral)$/]",
  "CallExpression[callee.property.name=/^(?:createElement|createElementNS)$/][callee.object.name='document']",
  "CallExpression[callee.property.name=/^(?:createElement|createElementNS)$/][callee.object.property.name='document']",
  'MemberExpression[property.name=/^(?:style|className|classList|innerHTML|outerHTML|cssText|adoptedStyleSheets)$/]',
  'Property[key.name=/^(?:style|className|dangerouslySetInnerHTML)$/]',
  'CallExpression[callee.property.name=/^(?:insertAdjacentHTML|insertRule)$/]',
  "CallExpression[callee.property.name='setAttribute'][arguments.0.value=/^(?:style|class)$/]",
  "NewExpression[callee.name='CSSStyleSheet']",
  'JSXOpeningElement[name.name=/^[a-z]/]',
  'JSXAttribute[name.name=/^(?:style|className|dangerouslySetInnerHTML)$/]',
];

/** The restrictions of `presentation/`, in the shape `no-restricted-syntax` takes. */
export const DESIGN_SYSTEM_ONLY: readonly { selector: string; message: string }[] = SELECTORS.map((selector) => ({
  selector,
  message: MESSAGE,
}));
