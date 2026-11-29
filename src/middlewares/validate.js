import { validationResult } from 'express-validator';
import { AppError } from './errors.js';

// bcrypt solo usa los primeros 72 BYTES de la contraseña. Con tildes o emojis
// (2-4 bytes por carácter) una contraseña de menos de 72 caracteres podría
// superarlos y truncarse en silencio, así que validamos bytes y no caracteres.
export const BCRYPT_MAX_BYTES = 72;
export const fitsBcrypt = (value) => Buffer.byteLength(String(value), 'utf8') <= BCRYPT_MAX_BYTES;

// Ejecuta después de las reglas de express-validator
export function validate(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const details = result.array().map((e) => `${e.path}: ${e.msg}`);
    throw new AppError(400, 'Datos de entrada inválidos', details);
  }
  next();
}
