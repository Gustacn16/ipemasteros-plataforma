import type { Editor } from "@tiptap/react";
import {
  CodeIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  MinusIcon,
  QuoteIcon,
  TableIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react";

/** Blocos que a barra de ferramentas e o menu "/" inserem. */
export type Bloco = { id: string; titulo: string; dica: string; Icone: LucideIcon; executar: (e: Editor) => void; ativo?: (e: Editor) => boolean };

export const BLOCOS: Bloco[] = [
  { id: "texto", titulo: "Texto", dica: "Parágrafo comum", Icone: TypeIcon, executar: (e) => e.chain().focus().setParagraph().run() },
  {
    id: "h1",
    titulo: "Título 1",
    dica: "Título grande",
    Icone: Heading1Icon,
    executar: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(),
    ativo: (e) => e.isActive("heading", { level: 1 }),
  },
  {
    id: "h2",
    titulo: "Título 2",
    dica: "Título médio",
    Icone: Heading2Icon,
    executar: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
    ativo: (e) => e.isActive("heading", { level: 2 }),
  },
  {
    id: "h3",
    titulo: "Título 3",
    dica: "Título pequeno",
    Icone: Heading3Icon,
    executar: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
    ativo: (e) => e.isActive("heading", { level: 3 }),
  },
  {
    id: "lista",
    titulo: "Lista",
    dica: "Lista com marcadores",
    Icone: ListIcon,
    executar: (e) => e.chain().focus().toggleBulletList().run(),
    ativo: (e) => e.isActive("bulletList"),
  },
  {
    id: "numerada",
    titulo: "Lista numerada",
    dica: "1, 2, 3…",
    Icone: ListOrderedIcon,
    executar: (e) => e.chain().focus().toggleOrderedList().run(),
    ativo: (e) => e.isActive("orderedList"),
  },
  {
    id: "checklist",
    titulo: "Checklist",
    dica: "Itens com caixa de marcar",
    Icone: ListChecksIcon,
    executar: (e) => e.chain().focus().toggleTaskList().run(),
    ativo: (e) => e.isActive("taskList"),
  },
  {
    id: "citacao",
    titulo: "Citação",
    dica: "Destaque um trecho",
    Icone: QuoteIcon,
    executar: (e) => e.chain().focus().toggleBlockquote().run(),
    ativo: (e) => e.isActive("blockquote"),
  },
  {
    id: "codigo",
    titulo: "Código",
    dica: "Bloco de código",
    Icone: CodeIcon,
    executar: (e) => e.chain().focus().toggleCodeBlock().run(),
    ativo: (e) => e.isActive("codeBlock"),
  },
  { id: "divisoria", titulo: "Divisória", dica: "Linha separadora", Icone: MinusIcon, executar: (e) => e.chain().focus().setHorizontalRule().run() },
  {
    id: "tabela",
    titulo: "Tabela",
    dica: "Tabela 3 × 3",
    Icone: TableIcon,
    executar: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
];
