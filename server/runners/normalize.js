/**
 * Translation layer between CLI-specific metadata and the shared runner contract.
 * Pure functions only: no I/O, no CLI calls, no dependencies, no inferred prices.
 */

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function firstNumber(...values) {
  for (const value of values) {
    if (isNumber(value)) return value;
  }
  return undefined;
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null) return value;
  }
  return null;
}

function count(value) {
  return isNumber(value) ? value : 0;
}

function cost(value) {
  return isNumber(value) ? value : null;
}

/** Force any usage-like object into exactly the four canonical keys. */
function coerceUsage(candidate) {
  const usage = candidate && typeof candidate === 'object' ? candidate : {};
  return {
    inputTokens: count(usage.inputTokens),
    outputTokens: count(usage.outputTokens),
    cachedInputTokens: count(usage.cachedInputTokens),
    costUsd: cost(usage.costUsd),
  };
}

function splitLines(lines) {
  if (typeof lines === 'string') return lines.split('\n');
  if (!Array.isArray(lines)) return [];
  return lines;
}

/** Parse one JSONL line: { ok: true, value }, { blank: true } or { ok: false, raw }. */
function parseJsonLine(line) {
  if (typeof line !== 'string') {
    return line && typeof line === 'object' ? { ok: true, value: line } : { blank: true };
  }
  if (!line.trim()) return { blank: true };
  try {
    const value = JSON.parse(line);
    return value && typeof value === 'object' ? { ok: true, value } : { ok: false, raw: line };
  } catch {
    return { ok: false, raw: line };
  }
}

function extractClaude(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const usage = raw.usage && typeof raw.usage === 'object' ? raw.usage : raw;
  return {
    inputTokens: firstNumber(usage.input_tokens),
    outputTokens: firstNumber(usage.output_tokens),
    // cache_creation_input_tokens is a cache write, not a token read from cache.
    cachedInputTokens: firstNumber(usage.cache_read_input_tokens),
    costUsd: firstNumber(raw.total_cost_usd, raw.cost_usd, usage.total_cost_usd, usage.cost_usd),
  };
}

function findCodexUsage(raw) {
  if (typeof raw === 'string') {
    return findCodexUsage(
      splitLines(raw)
        .map(parseJsonLine)
        .filter(item => item.ok)
        .map(item => item.value),
    );
  }
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const usage = findCodexUsage(entry);
      if (usage) return usage;
    }
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  if (raw.usage && typeof raw.usage === 'object') return raw.usage;
  if (['input_tokens', 'output_tokens', 'cached_input_tokens', 'reasoning_output_tokens'].some(key => key in raw)) return raw;
  return null;
}

function extractCodex(raw) {
  const usage = findCodexUsage(raw);
  if (!usage) return {};
  return {
    inputTokens: firstNumber(usage.input_tokens),
    // reasoning_output_tokens breaks down output_tokens; adding both would double count.
    outputTokens: firstNumber(usage.output_tokens),
    cachedInputTokens: firstNumber(usage.cached_input_tokens),
    costUsd: firstNumber(usage.total_cost_usd, usage.cost_usd),
  };
}

// PROVISIONAL: this OpenCode `--format json` shape is a representative sample, not a verified or
// documented contract. Check the mapping against a real `opencode run --format json` output before
// relying on it; a release change may move or rename these token fields.
function extractOpencode(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const tokens = raw.tokens && typeof raw.tokens === 'object' ? raw.tokens : raw;
  return {
    inputTokens: firstNumber(tokens.input, raw.inputTokens),
    outputTokens: firstNumber(tokens.output, raw.outputTokens),
    cachedInputTokens: firstNumber(tokens.cache?.read, tokens.cacheRead, tokens.cachedInputTokens),
    costUsd: firstNumber(raw.cost, raw.costUsd, tokens.cost),
  };
}

const USAGE_EXTRACTORS = {
  opencode: extractOpencode,
  claude: extractClaude,
  codex: extractCodex,
};

const TIMESTAMP_KEYS = {
  claude: ['timestamp', 'ts'],
  codex: ['timestamp', 'ts'],
  opencode: ['timestamp', 'time'],
};

/** Map any supported CLI usage metadata to { inputTokens, outputTokens, cachedInputTokens, costUsd }. */
export function normalizeUsage(raw, source) {
  const extract = USAGE_EXTRACTORS[source];
  return coerceUsage(extract ? extract(raw) : null);
}

/**
 * Parse JSONL lines into { type, at, data } events. Malformed lines become
 * { type: 'warning', at: null, data: { message, line, raw } } so a caller can log them; nothing throws.
 */
export function normalizeEvents(lines, source = 'opencode') {
  const timeKeys = TIMESTAMP_KEYS[source] ?? [];
  const events = [];
  for (const [index, line] of splitLines(lines).entries()) {
    const parsed = parseJsonLine(line);
    if (parsed.blank) continue;
    if (!parsed.ok) {
      events.push({ type: 'warning', at: null, data: { message: 'malformed event line', line: index, raw: parsed.raw } });
      continue;
    }
    const value = parsed.value;
    const data = {};
    for (const [key, field] of Object.entries(value)) {
      if (key === 'type' || timeKeys.includes(key)) continue;
      data[key] = field;
    }
    events.push({
      type: typeof value.type === 'string' ? value.type : 'unknown',
      at: firstDefined(...timeKeys.map(key => value[key])),
      data,
    });
  }
  return events;
}

/** Build the shared result shape with safe defaults for every field. */
export function normalizeResult(partial = {}) {
  const result = partial && typeof partial === 'object' ? partial : {};
  return {
    text: typeof result.text === 'string' ? result.text : '',
    output: result.output ?? null,
    events: Array.isArray(result.events) ? result.events : [],
    usage: coerceUsage(result.usage),
    sessionId: firstDefined(result.sessionId, result.session_id),
    exitCode: isNumber(result.exitCode) ? result.exitCode : null,
    durationMs: count(result.durationMs),
  };
}
