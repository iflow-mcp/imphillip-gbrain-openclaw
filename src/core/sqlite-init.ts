// SQLite initialization module - using dynamic import for ESM compatibility
let Database: any;
let initPromise: Promise<any> | null = null;

export async function getDatabase(): Promise<any> {
  if (Database) return Database;
  
  if (initPromise) {
    await initPromise;
    return Database;
  }
  
  initPromise = (async () => {
    try {
      // Try Bun's native SQLite first
      const bunSqlite = await import("bun:sqlite");
      Database = bunSqlite.Database;
    } catch (e) {
      try {
        // Fall back to better-sqlite3 for Node.js
        const betterSqlite3 = await import("better-sqlite3");
        Database = betterSqlite3.default;
      } catch (e2) {
        throw new Error("Failed to load SQLite library. Please install either bun or better-sqlite3.");
      }
    }
    return Database;
  })();
  
  return initPromise;
}