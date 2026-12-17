// Legacy clients cannot request metered model scans. The editor now
// runs the full draft checker locally, including sections past 4000 chars.
import { corsHeaders } from "../_shared/security-utils.ts";
Deno.serve(req => req.method === "OPTIONS"
  ? new Response(null, { headers: corsHeaders })
  : Response.json({ error: "Metered scans retired. Use the local draft checker." },
    { status: 410, headers: corsHeaders }));
