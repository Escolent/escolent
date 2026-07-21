import { describe, expect, it } from 'vitest';
import { render } from './render.js';

describe('render', () => {
  it('substitutes all filled placeholders', () => {
    const out = render('Hello {{name}}, welcome to {{school}}.', {
      name: 'Alice',
      school: 'Greenfield',
    });
    expect(out).toBe('Hello Alice, welcome to Greenfield.');
  });

  it('throws naming every unfilled placeholder, sorted', () => {
    expect(() => render('{{b}} and {{a}}', {})).toThrow(/unfilled placeholder\(s\): a, b/);
  });

  it('throws when only some placeholders are filled', () => {
    expect(() => render('{{name}} is in {{grade}}', { name: 'Alice' })).toThrow(/grade/);
  });

  it('does not spuriously re-scan a substituted value that itself contains a placeholder', () => {
    const out = render('{{a}}', { a: '{{b}}' });
    expect(out).toBe('{{b}}');
  });

  it('treats an empty string value as filled, not missing', () => {
    expect(render('[{{note}}]', { note: '' })).toBe('[]');
  });
});
