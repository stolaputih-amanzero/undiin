import { z } from "zod";

const localDateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const eventFormSchema = z.object({
  title: z.string().trim().min(2, "Nama acara minimal 2 karakter.").max(200),
  location: z
    .string()
    .trim()
    .max(255, "Tempat acara maksimal 255 karakter.")
    .transform((value) => value || null)
    .optional(),
  description: z
    .string()
    .trim()
    .max(2000, "Deskripsi maksimal 2.000 karakter.")
    .transform((value) => value || null),
  eventAt: z
    .string()
    .refine(
      (value) => value === "" || localDateTimePattern.test(value),
      "Tanggal dan waktu tidak valid.",
    )
    .transform((value) => (value ? new Date(`${value}:00+07:00`) : null))
    .refine(
      (value) => value === null || Number.isFinite(value.getTime()),
      "Tanggal dan waktu tidak valid.",
    ),
  allowRepeatWinner: z
    .enum(["true", "false"])
    .transform((value) => value === "true"),
});

export type EventFormValues = z.output<typeof eventFormSchema>;
export type EventFormState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export function readEventForm(formData: FormData) {
  return eventFormSchema.safeParse({
    title: formData.get("title"),
    location: formData.get("location") ?? "",
    description: formData.get("description") ?? "",
    eventAt: formData.get("eventAt") ?? "",
    allowRepeatWinner: formData.get("allowRepeatWinner") ?? "false",
  });
}
