import { z } from 'zod';
import { FEATURE_KEYS } from '../../../config/features.js';

export const featureParams = z.object({ key: z.enum(FEATURE_KEYS) });
export const updateFeatureBody = z.strictObject({ isActive: z.boolean() });

export type FeatureParams = z.infer<typeof featureParams>;
export type UpdateFeatureInput = z.infer<typeof updateFeatureBody>;
