import "jsr:@supabase/functions-js/edge-runtime.d.ts";
Deno.serve(async (req: Request) => {
  const headers = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "https://sexsi-tournament.github.io" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  return Response.json({ success: true, message: "Legacy cleanup has already been completed." }, { status: 410, headers });
});