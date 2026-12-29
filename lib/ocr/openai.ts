/**
 * Reads a document with OpenAI and returns the fields a schema asks for.
 * Server only. Used for travel claims, and it works for any other document with its own schema.
 */

import { z } from 'zod';

// shortcut: the only model our OpenAI project allows today, at 1 to 3 cents per document.
// Switch to a smaller one if the monthly limit runs out.
const MODEL = 'gpt-5.5';

type ResponseBody = {
  status?: string;
  output?: { content?: { type: string; text?: string }[] }[];
  error?: { code?: string | null } | null;
};

/**
 * @returns the fields, or null when the document itself can't be read
 * @throws Error when OpenAI can't be used now. Its name is a short code that is safe to log.
 */
export async function readDocument<T extends z.ZodObject>({
  file,
  schema,
  instructions,
}: {
  file: File;
  schema: T;
  instructions: string;
}): Promise<z.infer<T> | null> {
  const fail = (code: string) => Object.assign(new Error('OpenAI request failed'), { name: code });

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw fail('NO_OPENAI_API_KEY');

  const data = Buffer.from(await file.arrayBuffer()).toString('base64');
  const dataUrl = `data:${file.type};base64,${data}`;

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      // These documents hold personal details, so OpenAI shouldn't save the request
      store: false,
      reasoning: { effort: 'low' },
      max_output_tokens: 6000,
      instructions,
      input: [
        {
          role: 'user',
          content: [
            file.type === 'application/pdf'
              ? // A fixed name, because file names often include the traveler's name
                { type: 'input_file', filename: 'document.pdf', file_data: dataUrl, detail: 'high' }
              : { type: 'input_image', image_url: dataUrl, detail: 'high' },
          ],
        },
      ],
      text: {
        format: {
          type: 'json_schema',
          name: 'document',
          strict: true,
          schema: z.toJSONSchema(schema),
        },
      },
    }),
    signal: AbortSignal.timeout(50_000),
  });

  const body = (await response.json().catch(() => ({}))) as ResponseBody;
  if (!response.ok) {
    // Their error messages can quote the request, so keep only the code
    const code = `OPENAI_${response.status}_${body.error?.code ?? 'unknown'}`;
    // 400 is also what a damaged or mislabeled file gets
    if (response.status !== 400) throw fail(code);
    console.error('[OpenAI] Document refused:', code);
    return null;
  }

  // A refusal or a cut-off answer has no complete output text
  const text = body.output
    ?.flatMap((item) => item.content ?? [])
    .find((part) => part.type === 'output_text')?.text;
  if (body.status !== 'completed' || !text) return null;

  return schema.safeParse(JSON.parse(text)).data ?? null;
}
