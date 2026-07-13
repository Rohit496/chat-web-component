/**
 * Pull complete component objects out of a half-written `render_ui` argument.
 *
 * The SDK hands us the raw `partial_json` deltas as the model types them, but
 * the parsed snapshot it offers alongside only fills in once the block closes —
 * useless for streaming. And a general "partial JSON" parser is the wrong tool
 * anyway: a component that is 90% parsed is a component with a truncated
 * name and half a props object, and rendering that is worse than rendering
 * nothing.
 *
 * So this does the narrow thing instead: scan the buffer for elements of the
 * `components` array whose braces have actually closed, and hand back only
 * those. An element that is still being written stays invisible until it isn't.
 *
 * The scanner is incremental — it resumes where it stopped — so a 40kB argument
 * costs one pass, not one pass per delta.
 */
export function createComponentScanner() {
  let buffer = '';
  let arrayStart = -1; // index just after the '[' of "components": [
  let cursor = -1; // where the next element begins
  const complete = [];

  return {
    /** Feed a delta; returns every complete component seen so far. */
    push(delta) {
      buffer += delta;

      if (arrayStart === -1) {
        const key = buffer.indexOf('"components"');
        if (key === -1) return complete;
        const bracket = buffer.indexOf('[', key);
        if (bracket === -1) return complete;
        arrayStart = bracket + 1;
        cursor = arrayStart;
      }

      let i = cursor;
      while (i < buffer.length) {
        // Skip whitespace and separators between elements.
        while (i < buffer.length && (buffer[i] === ',' || /\s/.test(buffer[i]))) i++;
        if (i >= buffer.length || buffer[i] === ']') break;
        if (buffer[i] !== '{') break; // Not an object — nothing we can use.

        const end = matchObject(buffer, i);
        if (end === -1) break; // Still being written; wait for more deltas.

        try {
          complete.push(JSON.parse(buffer.slice(i, end + 1)));
        } catch {
          // A closed object that will not parse means our scan is off. Stop
          // rather than guess; the final, whole payload still renders.
          return complete;
        }
        i = end + 1;
        cursor = i;
      }
      return complete;
    },
  };
}

/**
 * Index of the `}` closing the object that starts at `start`, or -1 if it has
 * not been written yet. Strings and their escapes are honoured, so a `}` inside
 * a title or a snippet does not end the object early.
 */
function matchObject(text, start) {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}
