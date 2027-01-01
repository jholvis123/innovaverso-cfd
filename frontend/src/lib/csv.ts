/** Con `;` y la marca de UTF-8, una hoja de cálculo en español lo abre bien con doble clic. */
function toCsv(rows: string[][]): string {
  const cell = (text: string) => {
    // Un nombre que empieza como una fórmula se abre como texto.
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[;"\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}

/** Guarda una tabla en el equipo de quien la pide. */
export function downloadCsv(name: string, rows: string[][]): void {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
