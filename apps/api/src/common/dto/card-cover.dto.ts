import { z } from "zod";

export const cardCoverSchema = z
  .object({
    publicId: z.string(),
    contentType: z.string(),
    originalFilename: z.string(),
  })
  .nullable()
  .optional();
