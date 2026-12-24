import { z } from 'zod';
import { formatISODate, parseISODate } from './calc.js';

export function parseId(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export function parseBody(schema, req, res) {
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message || 'Dados inválidos.';
    res.status(400).json({ error: message });
    return null;
  }
  return parsed.data;
}

export function isValidISODate(value) {
  try {
    parseISODate(value);
    return true;
  } catch {
    return false;
  }
}

export function todayLocalISO() {
  return formatISODate(new Date());
}

export const trimmedString = (fallback = '') =>
  z.preprocess((v) => (v === null || v === undefined ? fallback : String(v).trim()), z.string());

export const optionalText = (max = 2000) =>
  z.preprocess(
    (v) => (v === null || v === undefined ? '' : String(v).trim()),
    z.string().max(max, `Texto muito longo (máximo de ${max} caracteres).`),
  );

export const optionalNumber = (min, max, label) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z
      .number({ message: `${label} inválido.` })
      .min(min, `${label} deve ser no mínimo ${min}.`)
      .max(max, `${label} deve ser no máximo ${max}.`)
      .nullable(),
  );

export const optionalDate = z
  .preprocess(
    (v) => (v === null || v === undefined || v === '' ? '' : String(v)),
    z
      .string()
      .refine((v) => v === '' || isValidISODate(v), 'Data inválida. Use o formato AAAA-MM-DD.'),
  )
  .transform((v) => (v === '' ? null : v));

export const requiredDate = z.preprocess(
  (v) => (v === null || v === undefined ? '' : String(v)),
  z.string().refine(isValidISODate, 'Informe uma data válida.'),
);

export const ISODate = z.string().refine(isValidISODate, 'Data inválida. Use o formato AAAA-MM-DD.');
