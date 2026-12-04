// Minimal types for the Workers-only module the contact Worker imports. Kept
// local so the project doesn't need @cloudflare/workers-types (which would
// clash with the DOM lib the Astro side compiles against).
declare module 'cloudflare:email' {
  export class EmailMessage {
    constructor(from: string, to: string, raw: string | ReadableStream);
    readonly from: string;
    readonly to: string;
  }
}
