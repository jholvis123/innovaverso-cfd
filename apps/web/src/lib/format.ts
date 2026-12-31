/** Los códigos se leen mejor en dos partes: `ABCD1234` → `ABCD-1234`. */
export const formatCode = (code: string): string => code.replace(/^(.{4})(.+)$/, '$1-$2');
