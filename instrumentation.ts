export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { bootstrap } = await import("./lib/bootstrap");
  let last: unknown;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      await bootstrap();
      return;
    } catch (error) {
      last = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!/database is locked|SQLITE_BUSY/i.test(message) || attempt === 7) {
        console.error("Overwatch startup could not open the database.");
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
    }
  }
  throw last;
}
