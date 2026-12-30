// Quill 2's getSemanticHTML() (used by react-quill-new) writes every space
// as &nbsp;, which stops long lines from wrapping on the public pages, and
// writes blank lines as empty <p></p>, which have no height. This restores
// the HTML Quill 1 used to save, so pages look the same after editing.
export const cleanQuillHtml = (html) =>
  String(html ?? '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/<p><\/p>/g, '<p><br></p>');

export default cleanQuillHtml;
