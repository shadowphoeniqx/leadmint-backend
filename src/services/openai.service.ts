import OpenAI from 'openai';
import { env } from '../config/env.js';

export const openai = env.OPENAI_API_KEY ? new OpenAI({ apiKey: env.OPENAI_API_KEY }) : null;

export async function getJsonFromOpenAI<T>(system: string, user: string, fallback: T): Promise<T> {
  if (!openai) return fallback;

  const response = await openai.chat.completions.create({
    model: env.OPENAI_MODEL,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ]
  });

  const text = response.choices[0]?.message?.content;
  if (!text) return fallback;

  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export async function getTextFromOpenAI(system: string, user: string, fallback: string): Promise<string> {
  if (!openai) return fallback;

  const response = await openai.chat.completions.create({
    model: env.OPENAI_MODEL,
    temperature: 0.4,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ]
  });

  return response.choices[0]?.message?.content?.trim() || fallback;
}
