// Uso: DATABASE_URL=... node scripts/apply-sql.mjs <ficheiro.sql>
// Executa o SQL statement a statement (sem `;` dentro de strings), imprimindo cada um.
import fs from "node:fs";
import { neon } from "@neondatabase/serverless";

const file = process.argv[2];
if (!file) {
  console.error("Uso: node scripts/apply-sql.mjs <ficheiro.sql>");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL não definido no ambiente.");
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const statements = fs
  .readFileSync(file, "utf8")
  .split("\n")
  .filter(line => !line.trim().startsWith("--"))
  .join("\n")
  .split(";")
  .map(s => s.trim())
  .filter(Boolean);

for (const statement of statements) {
  console.log(`> ${statement}\n`);
  await sql.query(statement);
}
console.log(`OK: ${statements.length} statements executados.`);
