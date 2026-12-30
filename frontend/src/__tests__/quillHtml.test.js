import { cleanQuillHtml } from '../utils/quillHtml';

describe('cleanQuillHtml', () => {
  it('turns non-breaking spaces back into normal spaces', () => {
    expect(
      cleanQuillHtml('<p>Welcome&nbsp;to&nbsp;GreenDye</p>')
    ).toBe('<p>Welcome to GreenDye</p>');

    expect(
      cleanQuillHtml('<p>a\u00a0b</p>')
    ).toBe('<p>a b</p>');
  });

  it('keeps blank lines visible', () => {
    expect(
      cleanQuillHtml('<p>One</p><p></p><h3>Two</h3>')
    ).toBe('<p>One</p><p><br></p><h3>Two</h3>');
  });

  it('leaves lists, links and other markup alone', () => {
    const html =
      '<ul><li><strong>Label:</strong> item</li></ul>'
      + '<ol><li>one</li></ol>'
      + '<p><a href="https://greendye.org" target="_blank">site</a></p>';

    expect(cleanQuillHtml(html)).toBe(html);
  });

  it('handles empty values', () => {
    expect(cleanQuillHtml(undefined)).toBe('');
    expect(cleanQuillHtml(null)).toBe('');
    expect(cleanQuillHtml('')).toBe('');
  });
});
