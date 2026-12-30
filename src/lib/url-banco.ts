/**
 * Endereço do banco no formato do driver mariadb (o Prisma CLI usa mysql://).
 *
 * A conexão usa a mesma collation das tabelas. Sem isso ela fica com a padrão do servidor,
 * e o LIKE do Prisma (`contains`, `startsWith`, `endsWith`) falha na Hostinger com
 * "Illegal mix of collations" (1267).
 */
export function urlDoDriver(url: string): string {
  const doDriver = url.replace(/^mysql:\/\//, "mariadb://");
  if (/[?&](collation|charset)=/i.test(doDriver)) return doDriver;
  return `${doDriver}${doDriver.includes("?") ? "&" : "?"}collation=UTF8MB4_UNICODE_CI`;
}
