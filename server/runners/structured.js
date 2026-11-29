import { parse as parseYaml } from 'yaml';

const FENCED_BLOCK = /```(json|yaml|yml)?[ \t]*\r?\n([\s\S]*?)```/i;

export class StructuredOutputError extends Error {
  constructor(message) {
    super(`Invalid structured output: ${message}`);
    this.name = 'StructuredOutputError';
  }
}

function decode(text) {
  const fence = FENCED_BLOCK.exec(text);
  if (fence) {
    const [, language, body] = fence;
    if (!language || language.toLowerCase() === 'json') {
      try {
        return JSON.parse(body);
      } catch {
        throw new StructuredOutputError('malformed JSON in fenced block');
      }
    }
    try {
      return parseYaml(body);
    } catch (error) {
      throw new StructuredOutputError(`malformed YAML in fenced block: ${error.message}`);
    }
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new StructuredOutputError('expected a bare JSON object or a fenced ```json / ```yaml block');
  }
}

function matchesType(value, type) {
  switch (type) {
    case 'string':
      return typeof value === 'string';
    case 'boolean':
      return typeof value === 'boolean';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return Number.isInteger(value);
    default:
      return true;
  }
}

/**
 * Parse a bare JSON object or a fenced ```json / ```yaml block and validate it.
 * Supports only the minimal schema subset used by stage prompts: object `type`,
 * `properties` with primitive types, `required` and `enum`. Unknown keywords are
 * ignored; this is not a full JSON Schema validator.
 */
export function parseStructured(text, schema) {
  const value = decode(typeof text === 'string' ? text : '');
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new StructuredOutputError('expected a JSON object');
  }

  const rules = schema && typeof schema === 'object' && schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
  const required = schema && Array.isArray(schema.required) ? schema.required : [];
  for (const name of required) {
    if (!Object.hasOwn(value, name)) throw new StructuredOutputError(`missing required field "${name}"`);
  }
  for (const [name, rule] of Object.entries(rules)) {
    if (!Object.hasOwn(value, name) || !rule || typeof rule !== 'object') continue;
    if (typeof rule.type === 'string' && !matchesType(value[name], rule.type)) {
      throw new StructuredOutputError(`field "${name}" must be ${rule.type}`);
    }
    if (Array.isArray(rule.enum) && !rule.enum.some(allowed => allowed === value[name])) {
      throw new StructuredOutputError(`field "${name}" must be one of: ${rule.enum.join(', ')}`);
    }
  }
  return value;
}
