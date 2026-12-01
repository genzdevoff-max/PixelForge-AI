import { GoogleGenAI } from '@google/genai';
import { getGeminiApiKey } from '../config.ts';

let cachedKey: string | null = null;
let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  if (cachedClient && cachedKey === apiKey) {
    return cachedClient;
  }

  cachedKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  return cachedClient;
}
