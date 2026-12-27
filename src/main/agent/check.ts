/* The inputs of an action, held against its JSON Schema. The same schema goes to the AI app as it is, so what is
   checked here is what the app was told. Only the keywords below are used; a test makes sure no schema uses another,
   which would look like a limit and be none. An input that is too big is refused, never cut. */

export interface Schema {
  type: 'object' | 'array' | 'string' | 'integer' | 'boolean';
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: false;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  enum?: string[];
  minimum?: number;
  maximum?: number;
}
export const KEYWORDS = ['type', 'description', 'properties', 'required', 'additionalProperties', 'items', 'minItems', 'maxItems', 'minLength', 'maxLength', 'pattern', 'enum', 'minimum', 'maximum']; // prettier-ignore

const many = (n: number) => n.toLocaleString('en-IN');
/** Counted as JSON Schema counts, by code points; only counted where the quick count is over. */
const longer = (s: string, most: number) => s.length > most && [...s].length > most;

/** Null: the value is as the schema says. Else what is wrong, in words for the app. */
export function wrong(value: unknown, schema: Schema, at = 'The input'): string | null {
  switch (schema.type) {
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return `${at} must be an object.`;
      const own = value as Record<string, unknown>;
      const known = schema.properties ?? {};
      for (const name of schema.required ?? []) if (own[name] === undefined) return `"${name}" is missing.`;
      for (const [name, part] of Object.entries(own)) {
        if (!Object.hasOwn(known, name)) return `There is no input "${name.slice(0, 40)}".`;
        if (part === undefined) continue;
        const why = wrong(part, known[name]!, `"${name}"`);
        if (why) return why;
      }
      return null;
    }
    case 'array': {
      if (!Array.isArray(value)) return `${at} must be a list.`;
      if (value.length < (schema.minItems ?? 0)) return `${at} must hold at least ${schema.minItems}.`;
      if (value.length > (schema.maxItems ?? Infinity)) return `${at} holds ${many(value.length)}; at most ${many(schema.maxItems!)} are taken.`; // prettier-ignore
      for (const [i, part] of value.entries()) {
        const why = wrong(part, schema.items!, `${at} number ${i + 1}`);
        if (why) return why;
      }
      return null;
    }
    case 'string': {
      if (typeof value !== 'string') return `${at} must be words.`;
      if (schema.maxLength !== undefined && longer(value, schema.maxLength)) return `${at} is too long: at most ${many(schema.maxLength)} letters are taken.`; // prettier-ignore
      if (value.length < (schema.minLength ?? 0)) return `${at} is empty.`;
      if (schema.enum && !schema.enum.includes(value)) return `${at} can be: ${schema.enum.join(', ')}.`;
      if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))
        return `${at} is not written as it should be.`;
      return null;
    }
    case 'integer': {
      if (!Number.isSafeInteger(value)) return `${at} must be a whole number.`;
      const n = value as number;
      if (n < (schema.minimum ?? -Infinity) || n > (schema.maximum ?? Infinity)) return `${at} must be from ${schema.minimum} to ${schema.maximum}.`; // prettier-ignore
      return null;
    }
    case 'boolean':
      return typeof value === 'boolean' ? null : `${at} must be true or false.`;
  }
}
