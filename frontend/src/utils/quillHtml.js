// Quill 2's getSemanticHTML() (used by react-quill-new) writes every space
// as &nbsp;, which stops long lines from wrapping on the public pages, and
// writes blank lines as empty <p></p>, which have no height. This restores
// the HTML Quill 1 used to save, so pages look the same after editing.

const NBSP_RUN = /(?:&nbsp;|\u00a0)+/g;
const BLOCK_START = /(?:<(?:p|li|h[1-6]|blockquote|pre|td|th|div)(?:\s[^>]*)?>|<br\s*\/?>)$/i;

const countNbsp = (run) => (run.match(/&nbsp;|\u00a0/g) || []).length;

export const cleanQuillHtml = (html) =>
  String(html ?? '')
    .replace(NBSP_RUN, (run, offset, whole) => {
      const count = countNbsp(run);

      // Spaces at the start of a line stay non-breaking, or they would
      // disappear.
      if (offset === 0 || BLOCK_START.test(whole.slice(0, offset))) {
        return '&nbsp;'.repeat(count);
      }

      // Elsewhere n spaces become n-1 non-breaking spaces and one normal
      // space: all of them stay visible and the line can still wrap.
      return '&nbsp;'.repeat(count - 1) + ' ';
    })
    // Blank lines, with or without an alignment class, keep their height.
    .replace(/<(p|h[1-6])(\s[^>]*)?><\/\1>/gi, (match, tag, attrs = '') =>
      `<${tag}${attrs}><br></${tag}>`);

export default cleanQuillHtml;
