// Validação partilhada pelo browser (mensagens imediatas) e pelo servidor (fonte de verdade).
import { z } from "zod";
import { DATE_KINDS, DUE_TYPES, OBLIGATION_PARTIES, PAYMENT_DIRECTIONS, ROLES, VISIBILITIES } from "./constants";

const REQUIRED = "campo obrigatório";
const required = (msg = REQUIRED) => z.string().trim().min(1, msg);

const isValidIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const isoDate = z.string().refine(isValidIso, "data inválida");
/** Data obrigatória: vazio → "campo obrigatório"; formato errado → "data inválida". */
const requiredDate = (msg = REQUIRED) => z.string().min(1, msg).pipe(isoDate);
/** Data opcional: "" → null. */
const optionalDate = z
  .string()
  .optional()
  .refine((v) => !v || isValidIso(v), "data inválida")
  .transform((v) => (v ? v : null));

/** Número obrigatório vindo de um campo de texto. */
const requiredNumber = (emptyMsg: string) =>
  z.union([z.string(), z.number()]).superRefine((v, ctx) => {
    if (v === "" || v === null) ctx.addIssue({ code: "custom", message: emptyMsg });
    else if (Number.isNaN(Number(v))) ctx.addIssue({ code: "custom", message: "número inválido" });
  }).transform((v) => Number(v));

/** Texto opcional: "" → null. */
const optionalText = (max: number) =>
  z.string().trim().max(max, "demasiado longo").optional().transform((v) => (v ? v : null));

/** Inteiro opcional vindo de um campo de texto: "" → null. */
const optionalInt = (min: number, max: number, msg: string) =>
  z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v === undefined || v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= min && v <= max), msg);

// ---------- Prazo (pagamentos e obrigações) ----------

const dueFields = {
  dueType: z.enum(DUE_TYPES, { errorMap: () => ({ message: "escolha o prazo" }) }),
  date: z.string().optional().default(""),
  offsetDays: z.union([z.string(), z.number()]).optional().default(""),
};

function refineDue(d: { dueType: string; date: string; offsetDays: string | number }, ctx: z.RefinementCtx) {
  if (d.dueType === "DATA") {
    if (!d.date) ctx.addIssue({ code: "custom", path: ["date"], message: "indique a data" });
    else if (!isValidIso(d.date)) ctx.addIssue({ code: "custom", path: ["date"], message: "data inválida" });
  }
  if (d.dueType === "APOS_ASSINATURA" || d.dueType === "APOS_TERMINO") {
    const n = Number(d.offsetDays);
    if (d.offsetDays === "") ctx.addIssue({ code: "custom", path: ["offsetDays"], message: "indique o número de dias" });
    else if (!Number.isInteger(n) || n < 0 || n > 3650) {
      ctx.addIssue({ code: "custom", path: ["offsetDays"], message: "entre 0 e 3650 dias" });
    }
  }
}

// ---------- Pagamentos ----------

const paymentBase = {
  direction: z.enum(PAYMENT_DIRECTIONS, { errorMap: () => ({ message: "escolha quem paga" }) }),
  ...dueFields,
};

export const paymentSchema = z
  .discriminatedUnion(
    "mode",
    [
      z.object({
        ...paymentBase,
        mode: z.literal("VALOR"),
        amount: requiredNumber("indique o valor").pipe(
          z.number().positive("deve ser maior que 0").max(1_000_000_000, "valor demasiado elevado"),
        ),
      }),
      z.object({
        ...paymentBase,
        mode: z.literal("PERCENTAGEM"),
        percentage: requiredNumber("indique a percentagem").pipe(
          z.number().gt(0, "deve ser maior que 0").max(100, "não pode ser superior a 100"),
        ),
        percentageBase: required("indique sobre o que incide a percentagem"),
      }),
    ],
    { errorMap: () => ({ message: "escolha Valor ou Percentagem" }) },
  )
  .superRefine(refineDue);

// ---------- Obrigações ----------

export const obligationSchema = z
  .object({
    description: required("descreva a obrigação").pipe(z.string().max(2000, "demasiado longa")),
    party: z.enum(OBLIGATION_PARTIES, { errorMap: () => ({ message: "escolha quem cumpre" }) }),
    ...dueFields,
  })
  .superRefine(refineDue);

// ---------- Outras datas e documentos ----------

export const contractDateSchema = z
  .object({
    kind: z.enum(DATE_KINDS, { errorMap: () => ({ message: "escolha o tipo de data" }) }),
    label: z.string().trim().max(120, "demasiado longo").optional().default(""),
    date: requiredDate("indique a data"),
    note: z.string().trim().max(1000, "demasiado longa").optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (d.kind === "OUTRA" && !d.label) {
      ctx.addIssue({ code: "custom", path: ["label"], message: "indique o nome da data" });
    }
  });

const isHttpUrl = (v: string) => {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
};

export const documentSchema = z.object({
  name: required("indique o nome do documento").pipe(z.string().max(120, "demasiado longo")),
  url: z
    .string()
    .trim()
    .min(1, "cole o link do documento")
    .max(2000, "link demasiado longo")
    .refine(isHttpUrl, "link inválido (deve começar por https://)"),
});

// ---------- Contrato ----------

export const contractSchema = z
  .object({
    type: required(),
    entity: required(),
    entityNif: optionalText(30),
    contactName: optionalText(120),
    contactEmail: optionalText(200).refine(
      (v) => v === null || z.string().email().safeParse(v).success,
      "email inválido",
    ),
    contactPhone: optionalText(40),
    signedDate: optionalDate,
    startDate: requiredDate(),
    endDate: requiredDate(),
    autoRenew: z.boolean().default(false),
    renewalMonths: optionalInt(1, 120, "entre 1 e 120 meses"),
    noticeDays: optionalInt(0, 3650, "entre 0 e 3650 dias"),
    responsibleId: z.string().optional().transform((v) => (v ? v : null)),
    scope: optionalText(5000),
    notes: optionalText(10000),
    documents: z.array(documentSchema).max(50).default([]),
    visibility: z.enum(VISIBILITIES, { errorMap: () => ({ message: "escolha a visibilidade" }) }),
    teamId: z.string().optional().transform((v) => (v ? v : null)),
    obligations: z.array(obligationSchema).min(1, "adicione pelo menos uma obrigação").max(200),
    payments: z.array(paymentSchema).max(200).default([]),
    dates: z.array(contractDateSchema).max(100).default([]),
  })
  .superRefine((d, ctx) => {
    if (isValidIso(d.startDate) && isValidIso(d.endDate) && d.endDate < d.startDate) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "não pode ser anterior à data de início" });
    }
    if (d.autoRenew && !d.renewalMonths) {
      ctx.addIssue({ code: "custom", path: ["renewalMonths"], message: "indique a duração de cada renovação" });
    }
    if (d.visibility === "RESTRITO" && !d.teamId) {
      ctx.addIssue({ code: "custom", path: ["teamId"], message: "obrigatória para contratos restritos" });
    }
    const usesSigning = [...d.payments, ...d.obligations].some((x) => x.dueType === "APOS_ASSINATURA");
    if (usesSigning && !d.signedDate) {
      ctx.addIssue({
        code: "custom",
        path: ["signedDate"],
        message: "obrigatória porque há prazos contados a partir da assinatura",
      });
    }
  });

export type ContractInput = z.infer<typeof contractSchema>;

// ---------- Equipas e utilizadores ----------

export const contractTypeSchema = z.object({
  name: required().pipe(z.string().max(80, "máximo 80 caracteres")),
});

export const teamSchema = z.object({
  name: required().pipe(z.string().max(60, "máximo 60 caracteres")),
  memberIds: z.array(z.string()).max(1000),
});

export const userSchema = z.object({
  name: required(),
  email: z.string().trim().toLowerCase().min(1, REQUIRED).email("email inválido"),
  password: z.string(),
  role: z.enum(ROLES),
  active: z.boolean(),
  teamIds: z.array(z.string()),
});

// ---------- Mensagens ----------

const FIELD_LABELS: Record<string, string> = {
  type: "Tipo",
  entity: "Entidade contratante",
  signedDate: "Data de assinatura",
  startDate: "Data de início",
  endDate: "Data de fim",
  scope: "Âmbito",
  notes: "Notas",
  entityNif: "NIF da entidade",
  contactName: "Pessoa de contacto",
  contactEmail: "Email de contacto",
  contactPhone: "Telefone de contacto",
  renewalMonths: "Renovação (meses)",
  noticeDays: "Aviso prévio (dias)",
  responsibleId: "Responsável",
  obligations: "Obrigações",
  visibility: "Visibilidade",
  teamId: "Equipa",
  name: "Nome",
  email: "Email",
  password: "Password",
  role: "Perfil",
  teamIds: "Equipas",
  memberIds: "Membros",
};

const LIST_LABELS: Record<string, { item: string; fields: Record<string, string> }> = {
  payments: {
    item: "Pagamento",
    fields: {
      direction: "De / Para", dueType: "Prazo", date: "Data", offsetDays: "Dias", mode: "Tipo",
      amount: "Valor", percentage: "Percentagem", percentageBase: "Percentagem de",
    },
  },
  obligations: {
    item: "Obrigação",
    fields: { description: "Descrição", party: "Quem cumpre", dueType: "Prazo", date: "Data", offsetDays: "Dias" },
  },
  dates: { item: "Data relevante", fields: { kind: "Tipo", label: "Nome", date: "Data", note: "Nota" } },
  documents: { item: "Documento", fields: { name: "Nome", url: "Link" } },
};

export type ValidationErrors = {
  /** Mensagens completas para o resumo no topo, ex.: "Pagamento 2 — Valor: indique o valor". */
  errors: string[];
  /** Mensagem por campo (chave = caminho, ex.: "payments.1.amount"), para mostrar junto do campo. */
  fieldErrors: Record<string, string>;
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function zodErrorDetails(error: z.ZodError): ValidationErrors {
  const errors: string[] = [];
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!(key in fieldErrors)) fieldErrors[key] = capitalize(issue.message);
    const [first, index, field] = issue.path;
    const list = LIST_LABELS[String(first)];
    let msg: string;
    if (list && typeof index === "number") {
      const label = list.fields[String(field)] ?? "";
      msg = `${list.item} ${index + 1}${label ? ` — ${label}` : ""}: ${issue.message}`;
    } else {
      const label = FIELD_LABELS[String(first)];
      msg = label ? `${label}: ${issue.message}` : issue.message;
    }
    if (!errors.includes(msg)) errors.push(msg);
  }
  return { errors, fieldErrors };
}

export function formatZodErrors(error: z.ZodError): string[] {
  return zodErrorDetails(error).errors;
}
