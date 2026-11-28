export const END_STAGE = 'end';

const CLAUSE = /^\s*([A-Za-z_][A-Za-z0-9_.]*)\s*(==|!=)\s*(.+?)\s*$/;
const BARE_VALUE = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const QUOTED_VALUE = /^(['"])(.*)\1$/;

/** Parse a rule literal without evaluating code from config. */
function parseValue(text, condition) {
  const value = text.trim();
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  const quoted = QUOTED_VALUE.exec(value);
  if (quoted) return quoted[2];
  if (!BARE_VALUE.test(value)) {
    throw new Error(`invalid rule at condition ${condition}: "${value}"`);
  }
  return value;
}

/**
 * Parse a transition condition into data.
 * Supported: `field == value`, `field != value`, `&&`, and `otherwise`.
 */
export function parseRule(expr) {
  if (typeof expr !== 'string') throw new TypeError('rule must be a string');
  const text = expr.trim();
  if (text.toLowerCase() === 'otherwise') return { kind: 'otherwise' };
  const conditions = text.split('&&').map((part, index) => {
    const match = CLAUSE.exec(part);
    if (!match) throw new Error(`invalid rule at condition ${index + 1}: "${part.trim()}"`);
    return {
      field: match[1],
      op: match[2],
      value: parseValue(match[3], index + 1),
    };
  });
  return { kind: 'match', conditions };
}
