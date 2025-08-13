# Smart LLM Response Parser

A TypeScript implementation of boundaryml's jsonish functionality for intelligently parsing LLM responses that may contain JSON in various formats.

## Overview

This library extracts the core parsing logic from boundaryml's `jsonish` module to provide a standalone, lightweight solution for parsing LLM responses. It handles common scenarios where LLMs return JSON in non-standard formats.

## Features

- **Standard JSON parsing** - Direct JSON.parse()
- **Markdown JSON extraction** - Finds JSON in ```json code blocks
- **Multiple JSON objects** - Finds all JSON objects/arrays in the text
- **JSON fixes** - Applies common fixes for malformed JSON
- **String fallback** - Returns raw string if no JSON found

## Usage

```typescript
import { parseLLMResponse, parseJSONResponse, parseJSONResponseStrict } from './parse';

// Basic usage
const result = parseLLMResponse('{"name": "John", "age": 30}');
// Returns: { value: {name: "John", age: 30}, success: true, strategy: "json" }

// Markdown JSON
const markdownResult = parseLLMResponse(`
Here's the data:
\`\`\`json
{"status": "success", "data": [1, 2, 3]}
\`\`\`
`);

// Malformed JSON with fixes
const fixedResult = parseLLMResponse('{name: "John", age: 30,}'); // Missing quotes, trailing comma

// Multiple JSON objects
const multiResult = parseLLMResponse('{"a": 1} {"b": 2} {"c": 3}');
// Returns array of all objects

// Convenience functions
const simple = parseJSONResponse(input); // Returns ParseResult
const strict = parseJSONResponseStrict(input); // Returns value or throws
```

## What It Handles

- **Standard JSON**: `{"key": "value"}`
- **Markdown blocks**: ```json {"key": "value"} ```
- **Multiple objects**: `{"a": 1} {"b": 2}`
- **Unquoted keys**: `{name: "John"}` → `{"name": "John"}`
- **Single quotes**: `{'key': 'value'}` → `{"key": "value"}`
- **Trailing commas**: `{"a": 1,}` → `{"a": 1}`
- **Partial JSON**: `{"name": "John"` → `{"name": "John"}`
- **Incomplete arrays**: `[1, 2, 3` → `[1, 2, 3]`

## Comparison with Original boundaryml jsonish

This implementation is a simplified version of boundaryml's sophisticated jsonish parser. Here are the key differences:

### Major Differences

#### 1. **Completion State Tracking**
**Original**: Tracks `CompletionState::Complete` vs `CompletionState::Incomplete` for every value
```rust
Value::String(String, CompletionState),
Value::Number(serde_json::Number, CompletionState),
Value::Object(Vec<(String, Value)>, CompletionState),
```

**This Version**: No completion state tracking - just returns the parsed value

#### 2. **Value Representation**
**Original**: Uses a complex enum with multiple value types:
```rust
enum Value {
    String(String, CompletionState),
    Number(serde_json::Number, CompletionState),
    Boolean(bool),
    Object(Vec<(String, Value)>, CompletionState),
    Array(Vec<Value>, CompletionState),
    Markdown(String, Box<Value>, CompletionState),
    FixedJson(Box<Value>, Vec<Fixes>),
    AnyOf(Vec<Value>, String),
}
```

**This Version**: Returns plain JavaScript objects/arrays/values

#### 3. **Multiple Parsing Strategies**
**Original**: Returns `AnyOf` with multiple possible interpretations:
```rust
// Returns: [item1, item2, ..., itemN, [item1, item2, ..., itemN], str]
Value::AnyOf(vec![v1, v2, v3], str.to_string())
```

**This Version**: Returns the first successful parse, not multiple alternatives

#### 4. **Fixes and Metadata**
**Original**: Tracks what fixes were applied:
```rust
enum Fixes {
    GreppedForJSON,
    InferredArray,
}
Value::FixedJson(Box<Value>, Vec<Fixes>)
```

**This Version**: Applies fixes silently without tracking what was fixed

#### 5. **Recursive Parsing**
**Original**: Has depth tracking and recursive parsing for nested structures
```rust
options.depth += 1;
if options.depth > 100 {
    return Err(anyhow::anyhow!("Depth limit reached. Likely a circular reference."));
}
```

**This Version**: No depth tracking or recursive parsing

#### 6. **Markdown Parsing Complexity**
**Original**: More sophisticated markdown parsing that:
- Handles multiple code blocks with different strategies
- Returns both individual items AND as a combined array
- Preserves original string as fallback

**This Version**: Simpler regex-based extraction that returns the first valid JSON found

#### 7. **Partial JSON Handling**
**Original**: Has sophisticated partial parsing that tracks completion state at every level:
```rust
// Can parse incomplete objects like: {"a": 11, "b": 22
// Tracks which fields are complete vs incomplete
```

**This Version**: Basic completion by adding missing brackets

#### 8. **Error Handling**
**Original**: Returns structured errors with detailed context about what failed
**This Version**: Simple try/catch with basic error messages

### What Was Simplified

1. **Removed completion state tracking** - The most complex part
2. **Removed AnyOf multiple interpretations** - Just return first success
3. **Simplified value representation** - Use native JS types
4. **Removed fixes metadata** - Apply fixes silently
5. **Simplified markdown parsing** - Basic regex instead of recursive parsing
6. **Removed depth tracking** - No circular reference protection
7. **Simplified partial parsing** - Basic bracket completion

### What Was Kept

1. **Multi-strategy parsing order**: JSON → Markdown → Multiple → Fixed → String
2. **Common JSON fixes**: Unquoted keys, single quotes, trailing commas
3. **Markdown code block extraction**: ```json blocks
4. **Multiple JSON object detection**: Finding all JSON in text
5. **Basic partial completion**: Adding missing brackets

## API Reference

### `parseLLMResponse(input, options)`

Main parsing function that tries multiple strategies in order.

**Parameters:**
- `input: string` - The LLM response to parse
- `options: ParseOptions` - Configuration options

**Returns:** `ParseResult` object with parsing results and metadata

### `parseJSONResponse(input)`

Convenience function with sensible defaults for JSON parsing.

**Returns:** `ParseResult` - Always attempts to parse as JSON (no string fallback)

### `parseJSONResponseStrict(input)`

Strict parsing that throws on failure.

**Returns:** Parsed value or throws Error

### `ParseOptions`

```typescript
interface ParseOptions {
  allowMarkdownJson?: boolean;    // Default: true
  allowMultipleJson?: boolean;    // Default: true
  allowFixes?: boolean;           // Default: true
  allowAsString?: boolean;        // Default: true
  isComplete?: boolean;           // Default: false
  maxDepth?: number;              // Default: 100
}
```

### `ParseResult`

```typescript
interface ParseResult {
  value: any;                     // The parsed value(s)
  success: boolean;               // Whether parsing succeeded
  errors: string[];               // Any errors encountered
  strategy: 'json' | 'markdown' | 'multiple' | 'fixed' | 'string' | 'failed';
  original: string;               // Original input string
}
```

## Summary

The original boundaryml jsonish implementation is much more sophisticated for handling edge cases, partial responses, and providing detailed metadata about the parsing process. This TypeScript version is a simplified, practical implementation focused on the core functionality of intelligently parsing LLM responses without the complexity of completion state tracking and multiple interpretation strategies.
