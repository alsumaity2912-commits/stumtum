// Runs an Edge Function file unchanged under Deno, on the port the tests choose.
const port = Number(Deno.env.get('FUNCTION_PORT'));
const serve = Deno.serve.bind(Deno);
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (handler: Deno.ServeHandler) =>
  serve({ port, hostname: '127.0.0.1', onListen: () => console.log('listening') }, handler);

await import('../../supabase/functions/food/index.ts');
