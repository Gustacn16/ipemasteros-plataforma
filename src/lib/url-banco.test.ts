import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { urlDoDriver } from "./url-banco";

describe("urlDoDriver", () => {
  it("troca o esquema e liga a collation das tabelas, sem mexer no resto", () => {
    expect(urlDoDriver("mysql://u:s%40a@h:3306/b")).toBe("mariadb://u:s%40a@h:3306/b?collation=UTF8MB4_UNICODE_CI");
    expect(urlDoDriver("mysql://u:s@h/b?connectionLimit=5")).toBe("mariadb://u:s@h/b?connectionLimit=5&collation=UTF8MB4_UNICODE_CI");
  });
  it("respeita collation ou charset já escolhidos na variável", () => {
    expect(urlDoDriver("mysql://u:s@h/b?collation=UTF8MB4_BIN")).toBe("mariadb://u:s@h/b?collation=UTF8MB4_BIN");
    expect(urlDoDriver("mysql://u:s@h/b?a=1&charset=utf8mb4")).toBe("mariadb://u:s@h/b?a=1&charset=utf8mb4");
  });
  it("é a collation de todas as tabelas criadas pelas migrations", () => {
    const usadas = new Set<string>();
    for (const pasta of readdirSync("prisma/migrations", { withFileTypes: true })) {
      if (!pasta.isDirectory()) continue;
      const sql = readFileSync(`prisma/migrations/${pasta.name}/migration.sql`, "utf8");
      for (const [, c] of sql.matchAll(/COLLATE[ =]+(\w+)/gi)) usadas.add(c!.toUpperCase());
    }
    expect([...usadas]).toEqual(["UTF8MB4_UNICODE_CI"]);
  });
});
