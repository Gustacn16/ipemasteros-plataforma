import { z } from "zod";

const id = z.string().min(1);

const titulo = z
  .string()
  .trim()
  .max(120, "Título longo demais")
  .transform((t) => t || "Sem título");

export const esquemaNovaPagina = z.object({ espacoId: id, paiId: id.optional() });

/** O conteúdo é conferido por validarConteudoPagina (regras/pagina.ts) no serviço. */
export const esquemaSalvarPagina = z.object({
  paginaId: id,
  versao: z.number().int().min(1),
  titulo,
  conteudo: z.unknown(),
});

export const esquemaMoverPagina = z.object({ paginaId: id, paiId: id.nullable() });

export const esquemaListaPainel = z.object({ paginaId: id, listaId: id.nullable() });
