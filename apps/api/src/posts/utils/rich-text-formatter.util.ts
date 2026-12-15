/**
 * Converts QuillJS rich-text HTML into faithful social-media text while preserving:
 * - Paragraphs and blank lines
 * - Bullet lists (`• item`) and numbered lists (`1. item`)
 * - Clickable links (`label (url)` or `url`)
 * - Bold, Italic, Bold+Italic, Underline, and Strikethrough styling via Unicode mapping
 * - Exact ASCII preservation for #hashtags, @mentions, and http(s):// URLs
 */

const BOLD_UPPER_START = 0x1d5d4; // Mathematical Sans-Serif Bold A
const BOLD_LOWER_START = 0x1d5ee; // Mathematical Sans-Serif Bold a
const BOLD_DIGIT_START = 0x1d7ec; // Mathematical Sans-Serif Bold 0

const ITALIC_UPPER_START = 0x1d608; // Mathematical Sans-Serif Italic A
const ITALIC_LOWER_START = 0x1d622; // Mathematical Sans-Serif Italic a

const BOLD_ITALIC_UPPER_START = 0x1d63c; // Mathematical Sans-Serif Bold Italic A
const BOLD_ITALIC_LOWER_START = 0x1d656; // Mathematical Sans-Serif Bold Italic a

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function mapAlphaDigitChar(ch: string, bold: boolean, italic: boolean): string {
  const code = ch.charCodeAt(0);
  if (bold && italic) {
    if (code >= 65 && code <= 90)
      return String.fromCodePoint(BOLD_ITALIC_UPPER_START + (code - 65));
    if (code >= 97 && code <= 122)
      return String.fromCodePoint(BOLD_ITALIC_LOWER_START + (code - 97));
    if (code >= 48 && code <= 57) return String.fromCodePoint(BOLD_DIGIT_START + (code - 48));
    return ch;
  }
  if (bold) {
    if (code >= 65 && code <= 90) return String.fromCodePoint(BOLD_UPPER_START + (code - 65));
    if (code >= 97 && code <= 122) return String.fromCodePoint(BOLD_LOWER_START + (code - 97));
    if (code >= 48 && code <= 57) return String.fromCodePoint(BOLD_DIGIT_START + (code - 48));
    return ch;
  }
  if (italic) {
    if (code >= 65 && code <= 90) return String.fromCodePoint(ITALIC_UPPER_START + (code - 65));
    if (code >= 97 && code <= 122) return String.fromCodePoint(ITALIC_LOWER_START + (code - 97));
    return ch;
  }
  return ch;
}

function applyUnicodeStyling(
  text: string,
  style: { bold?: boolean; italic?: boolean; strike?: boolean; underline?: boolean },
): string {
  if (!style.bold && !style.italic && !style.strike && !style.underline) {
    return text;
  }

  // Split by whitespace while keeping delimiters so URLs, #hashtags, and @mentions stay ASCII
  return text
    .split(/(\s+)/)
    .map((segment) => {
      if (!segment || /^\s+$/.test(segment)) return segment;
      if (segment.startsWith('#') || segment.startsWith('@') || /^https?:\/\//i.test(segment)) {
        return segment;
      }

      let out = '';
      for (const ch of segment) {
        let mapped = mapAlphaDigitChar(ch, Boolean(style.bold), Boolean(style.italic));
        if (style.strike && !/\s/.test(mapped)) {
          mapped += '\u0336';
        }
        if (style.underline && !/\s/.test(mapped)) {
          mapped += '\u0332';
        }
        out += mapped;
      }
      return out;
    })
    .join('');
}

function formatInlineHtml(html: string): string {
  let out = html;

  // Replace <br> variants first
  out = out.replace(/<br\s*\/?>/gi, '\n');

  // Links: <a href="url">label</a>
  out = out.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => {
    const cleanHref = decodeHtmlEntities(String(href).trim());
    const cleanLabel = decodeHtmlEntities(
      String(inner)
        .replace(/<[^>]*>/g, '')
        .trim(),
    );
    if (!cleanLabel || cleanLabel === cleanHref || /^https?:\/\//i.test(cleanLabel)) {
      return cleanHref;
    }
    return `${cleanLabel} (${cleanHref})`;
  });

  // Handle nested bold + italic combinations first
  out = out.replace(
    /<(?:strong|b)>\s*<(?:em|i)>([\s\S]*?)<\/(?:em|i)>\s*<\/(?:strong|b)>/gi,
    (_m, inner) =>
      applyUnicodeStyling(formatInlineHtml(String(inner)), { bold: true, italic: true }),
  );
  out = out.replace(
    /<(?:em|i)>\s*<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>\s*<\/(?:em|i)>/gi,
    (_m, inner) =>
      applyUnicodeStyling(formatInlineHtml(String(inner)), { bold: true, italic: true }),
  );

  // Single inline formatting tags
  out = out.replace(/<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>/gi, (_m, inner) =>
    applyUnicodeStyling(formatInlineHtml(String(inner)), { bold: true }),
  );
  out = out.replace(/<(?:em|i)>([\s\S]*?)<\/(?:em|i)>/gi, (_m, inner) =>
    applyUnicodeStyling(formatInlineHtml(String(inner)), { italic: true }),
  );
  out = out.replace(/<(?:s|del|strike)>([\s\S]*?)<\/(?:s|del|strike)>/gi, (_m, inner) =>
    applyUnicodeStyling(formatInlineHtml(String(inner)), { strike: true }),
  );
  out = out.replace(/<u>([\s\S]*?)<\/u>/gi, (_m, inner) =>
    applyUnicodeStyling(formatInlineHtml(String(inner)), { underline: true }),
  );

  // Strip any remaining inline spans/tags and decode HTML entities
  out = out.replace(/<[^>]*>/g, '');
  return decodeHtmlEntities(out);
}

/**
 * Formats QuillJS HTML (or plain text) into clean, styled text ready for social platform APIs.
 */
export function formatQuillHtmlForSocial(rawContent: string): string {
  if (!rawContent) return '';

  // Plain-text fast path when no HTML tags are present
  if (!/<\/?[a-z][\s\S]*>/i.test(rawContent)) {
    return rawContent.trim();
  }

  let working = rawContent.replace(/\r\n/g, '\n');

  // Ordered lists (<ol><li>...</li></ol>)
  working = working.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_m, listBody) => {
    let counter = 0;
    const items = String(listBody).replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_lm, liInner) => {
      counter += 1;
      return `${counter}. ${formatInlineHtml(String(liInner)).trim()}\n`;
    });
    return `\n${items.replace(/<[^>]*>/g, '').trimEnd()}\n`;
  });

  // Unordered lists (<ul><li>...</li></ul>)
  working = working.replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_m, listBody) => {
    const items = String(listBody).replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_lm, liInner) => {
      return `• ${formatInlineHtml(String(liInner)).trim()}\n`;
    });
    return `\n${items.replace(/<[^>]*>/g, '').trimEnd()}\n`;
  });

  // Paragraph and heading blocks
  working = working.replace(
    /<(?:p|div|h[1-6]|blockquote)\b[^>]*>([\s\S]*?)<\/(?:p|div|h[1-6]|blockquote)>/gi,
    (_m, inner) => {
      const clean = formatInlineHtml(String(inner)).replace(/\n+$/g, '');
      return `${clean}\n`;
    },
  );

  // Format any remaining top-level inline fragments
  const formatted = formatInlineHtml(working);

  return formatted
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
