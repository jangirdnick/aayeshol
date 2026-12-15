import { describe, expect, it } from 'vitest';
import { formatQuillHtmlForSocial } from './rich-text-formatter.util.js';

describe('formatQuillHtmlForSocial', () => {
  it('preserves paragraphs, line breaks, and decodes entities', () => {
    const html = '<p>Hello &amp; welcome!</p><p><br></p><p>Line 2<br>Line 3</p>';
    const result = formatQuillHtmlForSocial(html);
    expect(result).toBe('Hello & welcome!\n\nLine 2\nLine 3');
  });

  it('formats unordered and ordered lists cleanly', () => {
    const html =
      '<p>Checklist:</p><ul><li>First item</li><li>Second item</li></ul><ol><li>Step one</li><li>Step two</li></ol>';
    const result = formatQuillHtmlForSocial(html);
    expect(result).toContain('Checklist:\n\n• First item\n• Second item');
    expect(result).toContain('1. Step one\n2. Step two');
  });

  it('converts bold/italic styling while keeping #hashtags, @mentions, and URLs in plain ASCII', () => {
    const html = '<p><strong>Launch</strong> <em>Update</em> #AI @aayeshol</p>';
    const result = formatQuillHtmlForSocial(html);
    // Bold "Launch" uses Unicode Mathematical Sans-Serif Bold, hashtags/mentions stay ASCII
    expect(result).not.toContain('<strong>');
    expect(result).toContain('#AI');
    expect(result).toContain('@aayeshol');
    expect(result).not.toMatch(/\bLaunch\b/);
  });

  it('formats links cleanly without duplicate URLs', () => {
    const html =
      '<p>Read <a href="https://aayeshol.com">our guide</a> or <a href="https://x.com">https://x.com</a></p>';
    const result = formatQuillHtmlForSocial(html);
    expect(result).toBe('Read our guide (https://aayeshol.com) or https://x.com');
  });
});
