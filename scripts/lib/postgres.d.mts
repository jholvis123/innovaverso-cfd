export function adminUrl(database?: string): string;
export function startPostgres(): Promise<{ started: boolean }>;
export function stopPostgres(): Promise<void>;
export function prepareDatabase(urls?: { ownerUrl?: string; appUrl?: string }): Promise<void>;
export function dropDatabase(database: string, roles?: string[]): Promise<void>;
