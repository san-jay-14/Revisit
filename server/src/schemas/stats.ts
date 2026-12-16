import { z } from "zod";

// These routes take no input; any query parameter is an error.
export const noQuerySchema = z.strictObject({});
