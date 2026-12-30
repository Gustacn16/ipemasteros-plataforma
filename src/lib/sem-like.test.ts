import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// No MySQL da Hostinger, `contains`, `startsWith` e `endsWith` do Prisma viram LIKE com
// parâmetro e derrubam a tela com "Illegal mix of collations" (1267). Busque por igualdade
// ou filtre no código com `nomeBusca`.
it("nenhum serviço usa o LIKE do Prisma", () => {
  const usos = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((a) => /\.tsx?$/.test(a) && !a.includes(".test.") && !a.startsWith(join("generated", "")))
    .filter((a) => /\b(contains|startsWith|endsWith)\s*:/.test(readFileSync(join("src", a), "utf8")));
  expect(usos).toEqual([]);
});
