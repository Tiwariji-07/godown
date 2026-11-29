import { generateText, Output } from "ai";
import { z } from "zod";

/**
 * Optional: reads a bill photo with an AI model through the Vercel AI Gateway. It is off unless
 * BILL_READER=on and BILL_READER_MODEL (a gateway model name) are set. The result is only a draft:
 * the owner checks every line before saving.
 */
export const billReaderEnabled = () => process.env.BILL_READER === "on" && Boolean(process.env.BILL_READER_MODEL);

const billSchema = z.object({
  supplier: z.string().max(120).optional(),
  billNumber: z.string().max(40).optional(),
  lines: z
    .array(z.object({ name: z.string().max(120), quantity: z.number().min(0).max(100000), unit: z.string().max(30), unitPrice: z.number().min(0).max(10_000_000) }))
    .max(80),
});
export type ReadBill = z.infer<typeof billSchema>;

const PROMPT = [
  "This is a photo of a wholesale bill from India for a paan shop or kirana godown (pan masala, tobacco, cigarettes, supari, cold drinks).",
  "Read the supplier name, the bill number, and every item line.",
  "For each line give the item name as written, the quantity, the unit as written (box, strip, packet, carton, ladi, piece, crate, bottle), and the price for ONE unit in rupees.",
  "If the bill shows only a line total, divide it by the quantity. Do not invent lines. Leave out taxes, discounts and totals.",
].join(" ");

export async function readBill(image: Uint8Array, mediaType: string): Promise<ReadBill> {
  const { output } = await generateText({
    model: process.env.BILL_READER_MODEL!,
    output: Output.object({ schema: billSchema }),
    maxOutputTokens: 3000,
    abortSignal: AbortSignal.timeout(45_000),
    messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image", image, mediaType }] }],
  });
  return output;
}
