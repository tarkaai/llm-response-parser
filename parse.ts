/**
 * Smart LLM Response Parser
 * 
 * Extracted from boundaryml's jsonish functionality to intelligently parse
 * LLM responses that may contain JSON in various formats:
 * - Standard JSON
 * - JSON within markdown code blocks
 * - Multiple JSON objects
 * - Malformed JSON with common fixes
 * - Partial/incomplete JSON
 */

export interface ParseOptions {
  /** Allow parsing JSON from markdown code blocks */
  allowMarkdownJson?: boolean;
  /** Allow finding multiple JSON objects in the text */
  allowMultipleJson?: boolean;
  /** Allow applying fixes to malformed JSON */
  allowFixes?: boolean;
  /** Allow returning the raw string if no JSON is found */
  allowAsString?: boolean;
  /** Whether the response is complete (affects partial parsing) */
  isComplete?: boolean;
  /** Maximum recursion depth to prevent circular references */
  maxDepth?: number;
}

export interface ParseResult {
  /** The parsed value(s) */
  value: any;
  /** Whether the parsing was successful */
  success: boolean;
  /** Any parsing errors encountered */
  errors: string[];
  /** The parsing strategy used */
  strategy: 'json' | 'markdown' | 'multiple' | 'fixed' | 'string' | 'failed';
  /** Original input string */
  original: string;
}

const DEFAULT_OPTIONS: Required<ParseOptions> = {
  allowMarkdownJson: true,
  allowMultipleJson: true,
  allowFixes: true,
  allowAsString: true,
  isComplete: false,
  maxDepth: 100,
};

/**
 * Smart parser for LLM responses that may contain JSON in various formats
 */
export function parseLLMResponse(
  input: string,
  options: ParseOptions = {}
): ParseResult {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const errors: string[] = [];
  
  // Try parsing strategies in order of preference
  const strategies: Array<{
    name: ParseResult['strategy'];
    fn: () => any | null;
  }> = [
    {
      name: 'json',
      fn: () => tryParseJSON(input)
    },
    {
      name: 'markdown',
      fn: () => opts.allowMarkdownJson ? tryParseMarkdownJSON(input, opts) : null
    },
    {
      name: 'multiple',
      fn: () => opts.allowMultipleJson ? tryParseMultipleJSON(input, opts) : null
    },
    {
      name: 'fixed',
      fn: () => opts.allowFixes ? tryParseWithFixes(input, opts) : null
    },
    {
      name: 'string',
      fn: () => opts.allowAsString ? input : null
    }
  ];

  for (const strategy of strategies) {
    try {
      const result = strategy.fn();
      if (result !== null) {
        return {
          value: result,
          success: true,
          errors,
          strategy: strategy.name,
          original: input
        };
      }
    } catch (error) {
      errors.push(`${strategy.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return {
    value: null,
    success: false,
    errors,
    strategy: 'failed',
    original: input
  };
}

/**
 * Try to parse as standard JSON
 */
function tryParseJSON(input: string): any | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

/**
 * Try to extract and parse JSON from markdown code blocks
 */
function tryParseMarkdownJSON(input: string, options: Required<ParseOptions>): any | null {
  const codeBlockRegex = /```(?:json|javascript|js)?\s*\n([\s\S]*?)```/gi;
  const matches = Array.from(input.matchAll(codeBlockRegex));
  
  if (matches.length === 0) return null;
  
  // If single code block, return its content
  if (matches.length === 1) {
    const content = matches[0][1].trim();
    const parsed = tryParseJSON(content);
    if (parsed !== null) return parsed;
  }
  
  // If multiple code blocks, try to parse each and return the first valid one
  for (const match of matches) {
    const content = match[1].trim();
    const parsed = tryParseJSON(content);
    if (parsed !== null) return parsed;
  }
  
  // If no valid JSON found in code blocks, try parsing the entire content
  const allContent = matches.map(m => m[1].trim()).join('\n');
  return tryParseJSON(allContent);
}

/**
 * Try to find and parse multiple JSON objects in the text
 */
function tryParseMultipleJSON(input: string, options: Required<ParseOptions>): any | null {
  const jsonObjects: any[] = [];
  const stack: string[] = [];
  let jsonStart = -1;
  
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    
    if (char === '{' || char === '[') {
      if (stack.length === 0) {
        jsonStart = i;
      }
      stack.push(char);
    } else if (char === '}' || char === ']') {
      const expectedOpen = char === '}' ? '{' : '[';
      if (stack.length > 0 && stack[stack.length - 1] === expectedOpen) {
        stack.pop();
        
        if (stack.length === 0 && jsonStart !== -1) {
          const jsonStr = input.slice(jsonStart, i + 1);
          try {
            const parsed = JSON.parse(jsonStr);
            jsonObjects.push(parsed);
          } catch {
            // Ignore invalid JSON objects
          }
          jsonStart = -1;
        }
      }
    }
  }
  
  if (jsonObjects.length === 0) return null;
  if (jsonObjects.length === 1) return jsonObjects[0];
  
  // Return array of all found objects
  return jsonObjects;
}

/**
 * Try to parse with common JSON fixes applied
 */
function tryParseWithFixes(input: string, options: Required<ParseOptions>): any | null {
  let fixed = input;
  
  // Apply common fixes
  fixed = applyJSONFixes(fixed);
  
  // Try to parse the fixed version
  const parsed = tryParseJSON(fixed);
  if (parsed !== null) return parsed;
  
  // If still fails, try to extract partial JSON
  return tryExtractPartialJSON(fixed, options);
}

/**
 * Apply common JSON fixes
 */
function applyJSONFixes(input: string): string {
  let fixed = input;
  
  // Fix unquoted property names
  fixed = fixed.replace(/([{,]\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:/g, '$1"$2":');
  
  // Fix single quotes to double quotes
  fixed = fixed.replace(/'/g, '"');
  
  // Fix trailing commas
  fixed = fixed.replace(/,(\s*[}\]])/g, '$1');
  
  // Fix missing quotes around string values
  fixed = fixed.replace(/:\s*([a-zA-Z][a-zA-Z0-9_]*)\s*([,}])/g, ':"$1"$2');
  
  // Fix boolean and null values
  fixed = fixed.replace(/:\s*true\s*([,}])/g, ':true$1');
  fixed = fixed.replace(/:\s*false\s*([,}])/g, ':false$1');
  fixed = fixed.replace(/:\s*null\s*([,}])/g, ':null$1');
  
  return fixed;
}

/**
 * Try to extract partial JSON by completing common patterns
 */
function tryExtractPartialJSON(input: string, options: Required<ParseOptions>): any | null {
  const trimmed = input.trim();
  
  // If it looks like an incomplete object, try to complete it
  if (trimmed.startsWith('{') && !trimmed.endsWith('}')) {
    const completed = trimmed + '}';
    const parsed = tryParseJSON(completed);
    if (parsed !== null) return parsed;
  }
  
  // If it looks like an incomplete array, try to complete it
  if (trimmed.startsWith('[') && !trimmed.endsWith(']')) {
    const completed = trimmed + ']';
    const parsed = tryParseJSON(completed);
    if (parsed !== null) return parsed;
  }
  
  // If it's just a single value, try to wrap it in an object
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    const wrapped = `{"value": ${trimmed}}`;
    const parsed = tryParseJSON(wrapped);
    if (parsed !== null) return parsed;
  }
  
  return null;
}

/**
 * Convenience function for parsing with common defaults
 */
export function parseJSONResponse(input: string): ParseResult {
  return parseLLMResponse(input, {
    allowMarkdownJson: true,
    allowMultipleJson: true,
    allowFixes: true,
    allowAsString: false,
    isComplete: false
  });
}

/**
 * Parse function that returns only the value (throws on failure)
 */
export function parseJSONResponseStrict(input: string): any {
  const result = parseLLMResponse(input, {
    allowMarkdownJson: true,
    allowMultipleJson: true,
    allowFixes: true,
    allowAsString: false,
    isComplete: false
  });
  
  if (!result.success) {
    throw new Error(`Failed to parse JSON response: ${result.errors.join(', ')}`);
  }
  
  return result.value;
}
