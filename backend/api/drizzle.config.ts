import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` compara el esquema compilado con las migraciones y escribe el SQL que falte.
export default defineConfig({
  dialect: 'postgresql',
  schema: './dist/database/schema.js',
  out: './migrations',
  casing: 'snake_case',
});
