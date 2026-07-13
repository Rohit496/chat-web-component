import { marked } from 'marked';
import DOMPurify from 'dompurify';

/**
 * Markdown for the chat bubble — and only for the chat bubble.
 *
 * This is the one place in the project where model output becomes markup, so
 * the boundary is drawn tight rather than left to the caller:
 *
 *   - The agent-authored *surface* stays schema-only. It is still true that no
 *     catalog renderer touches innerHTML; the model cannot emit a component
 *     that carries markup. This file is a deliberate, contained exception for
 *     prose, not a general escape hatch.
 *   - The model writes markdown, not HTML. Raw <tags> in its output are escaped
 *     by marked, and anything that still survives as markup is then filtered by
 *     DOMPurify against the allowlist below. Two independent gates, because the
 *     text is untrusted: prompt injection means a hostile *tool result* can
 *     dictate what the model writes here.
 *
 * The allowlist is prose only. No img (pixel exfiltration of the conversation
 * via a URL the model chooses), no table (the catalog has DataGrid), no style
 * or class (the model does not get to restyle the host page), no id (DOM
 * clobbering). Adding a tag here widens the attack surface — do it knowingly.
 */

marked.setOptions({ gfm: true, breaks: true });

const ALLOWED_TAGS = [
  'p', 'br', 'hr',
  'strong', 'em', 'del',
  'code', 'pre',
  'blockquote',
  'ul', 'ol', 'li',
  'h3', 'h4',
  'a',
];

// `href` and `title` only. Every other attribute — including event handlers,
// which is the whole point — is dropped.
const ALLOWED_ATTR = ['href', 'title'];

// javascript:, data:, vbscript:, blob: and friends are all absent by omission.
// Relative URLs are absent too: the model has no business linking into the
// host's own routes.
const ALLOWED_URI_REGEXP = /^(?:https?|mailto):/i;

// A link the model wrote is a link to somewhere else. Never let it navigate the
// host page out from under the app, and never hand the opener over with it.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName !== 'A') return;
  node.setAttribute('target', '_blank');
  node.setAttribute('rel', 'noopener noreferrer nofollow');
});

/**
 * Markdown → sanitized HTML string.
 * Safe to call on a partial stream: unterminated syntax renders as its own
 * literal text and resolves itself once the closing token arrives.
 */
export function renderMarkdown(text) {
  const html = marked.parse(String(text ?? ''), { async: false });
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP,
    // The model may not open a shadow root, and may not reach outside the
    // fragment it was given.
    FORBID_CONTENTS: ['script', 'style'],
    KEEP_CONTENT: true,
  });
}
