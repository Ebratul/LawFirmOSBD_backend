import { db } from '../../config/database.js';
import type { UpdateMeInput } from './user.validation.js';

export function updateMe(userId: string, input: UpdateMeInput) {
  return db.user.update({
    where: { id: userId },
    data: input,
    select: { id: true, name: true, phone: true },
  });
}
