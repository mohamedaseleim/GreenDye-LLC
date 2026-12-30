import { cleanQuillHtml } from '../utils/quillHtml';

describe('cleanQuillHtml', () => {
  it('turns single non-breaking spaces back into normal spaces', () => {
    expect(
      cleanQuillHtml('<p>Welcome&nbsp;to&nbsp;GreenDye</p>')
    ).toBe('<p>Welcome to GreenDye</p>');

    expect(
      cleanQuillHtml('<p><strong>Label:</strong>&nbsp;item</p>')
    ).toBe('<p><strong>Label:</strong> item</p>');

    expect(
      cleanQuillHtml('<p>a\u00a0b</p>')
    ).toBe('<p>a b</p>');
  });

  it('keeps every space of a run visible while allowing a line break', () => {
    expect(
      cleanQuillHtml('<p>a&nbsp;&nbsp;&nbsp;b</p>')
    ).toBe('<p>a&nbsp;&nbsp; b</p>');
  });

  it('keeps spaces at the start of a line', () => {
    expect(
      cleanQuillHtml('<p>&nbsp;&nbsp;indented</p><li>&nbsp;x</li>')
    ).toBe('<p>&nbsp;&nbsp;indented</p><li>&nbsp;x</li>');
  });

  it('keeps blank lines visible, also when they are aligned', () => {
    expect(
      cleanQuillHtml('<p>One</p><p></p><h3>Two</h3>')
    ).toBe('<p>One</p><p><br></p><h3>Two</h3>');

    expect(
      cleanQuillHtml('<p class="ql-align-center"></p>')
    ).toBe('<p class="ql-align-center"><br></p>');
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
