import { z } from 'zod';

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const toSkipTake = ({ page, limit }: z.infer<typeof pageQuerySchema>) => ({
  skip: (page - 1) * limit,
  take: limit,
});
