import { SCRIPT_HASH } from "../core/student.ts";

/** What the page may load and run. The server sends it as a header, and the built page carries it too, for a host that sends no headers. */
export const POLICY = [
  "default-src 'none'",
  // "See it as the student" opens the finished page from memory, and a page opened that way keeps this policy as well as
  // its own. So its one script has to be allowed here too.
  `script-src 'self' 'sha256-${SCRIPT_HASH}'`,
  "style-src 'self' 'unsafe-inline'", // docx-preview and MathLive write their own style elements
  "img-src 'self' data: blob:", // pictures from inside the worksheet
  "font-src 'self' blob: data:", // fonts from inside the worksheet, and the typeface inside the finished page
  "connect-src 'self'", // the sample worksheet
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
