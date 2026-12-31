'use client';

import './globals.css';

/** Última red: ni siquiera se pudo saber de qué organización es la página. */
export default function GlobalErrorPage() {
  return (
    <html lang="es" data-theme="dark">
      <body>
        <title>La página no respondió</title>
        <main className="wrap py-16">
          <h1 className="display text-[34px] leading-[1.1]">La página no respondió</h1>
          <p className="mt-3 text-lg text-muted">No perdiste nada. Vuelve a intentarlo en un momento.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 min-h-12 rounded-[10px] bg-fill px-5 font-semibold text-white"
          >
            Volver a intentar
          </button>
        </main>
      </body>
    </html>
  );
}
