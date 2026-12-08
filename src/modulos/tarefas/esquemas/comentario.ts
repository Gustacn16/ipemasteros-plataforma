import { z } from "zod";
import { TAMANHO_MAXIMO_COMENTARIO } from "../regras/comentario";

const id = z.string().min(1);

const texto = z
  .string()
  .trim()
  .min(1, "Escreva o comentário")
  .max(TAMANHO_MAXIMO_COMENTARIO, `Use até ${TAMANHO_MAXIMO_COMENTARIO} caracteres`);

const mencionados = z.array(id).max(50).default([]);

export const esquemaNovoComentario = z.object({ tarefaId: id, texto, mencionados });
export const esquemaEditarComentario = z.object({ comentarioId: id, texto, mencionados });
