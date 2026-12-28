/* Stands where the toolkit's checker of answers to questions would be (`validation/ajv-provider.js`). The server
   asks the app nothing, so it is never made use of, and the library it would bring is left out of the bundle
   (`scripts/ai.mjs`). */
export class AjvJsonSchemaValidator {
  getValidator(): never {
    throw new Error('Aven asks an app nothing');
  }
}
