import { Type, type Schema } from '@google/genai';
import { z } from 'zod';

const GeneratedFileZod = z.object({
  path: z
    .string()
    .min(1)
    .refine((p) => !p.startsWith('/') && !p.includes('..'), {
      message: 'File path must be relative without leading slash or ".." traversal.',
    }),
  content: z.string(),
});

const DependencyEntryZod = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
});

export const GeneratedProjectPayloadSchema = z.object({
  files: z.array(GeneratedFileZod).min(1),
  dependencies: z.array(DependencyEntryZod),
  entryFile: z.string().min(1),
  notes: z.string(),
});

export type GeneratedProjectPayload = z.infer<typeof GeneratedProjectPayloadSchema>;

export const RepairPatchPayloadSchema = z.object({
  patchedFiles: z.array(GeneratedFileZod).min(1),
  notes: z.string(),
});

export type RepairPatchPayload = z.infer<typeof RepairPatchPayloadSchema>;

export const GENERATED_PROJECT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Multi-file website codebase synthesized from a UI screenshot and DesignSpec.',
  properties: {
    files: {
      type: Type.ARRAY,
      description: 'Complete set of source files for the selected framework.',
      items: {
        type: Type.OBJECT,
        properties: {
          path: {
            type: Type.STRING,
            description: 'Relative POSIX file path (e.g. src/App.tsx, index.html, styles/main.css).',
          },
          content: {
            type: Type.STRING,
            description: 'Complete, valid file source code.',
          },
        },
        required: ['path', 'content'],
      },
    },
    dependencies: {
      type: Type.ARRAY,
      description: 'Only necessary npm dependencies (empty array for plain HTML/CSS/JS).',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          version: { type: Type.STRING },
        },
        required: ['name', 'version'],
      },
    },
    entryFile: {
      type: Type.STRING,
      description: 'Primary entry file path (e.g. src/App.tsx, index.html, app/page.tsx, src/App.vue).',
    },
    notes: {
      type: Type.STRING,
      description: 'Brief implementation notes describing layout fidelity, assets used, and toggles applied.',
    },
  },
  required: ['files', 'dependencies', 'entryFile', 'notes'],
};

export const REPAIR_PATCH_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Minimal targeted file patch fixing specific build or runtime errors.',
  properties: {
    patchedFiles: {
      type: Type.ARRAY,
      description: 'ONLY the modified or newly created files needed to fix the reported errors.',
      items: {
        type: Type.OBJECT,
        properties: {
          path: { type: Type.STRING },
          content: { type: Type.STRING },
        },
        required: ['path', 'content'],
      },
    },
    notes: {
      type: Type.STRING,
      description: 'Concise summary of the root cause and fix applied.',
    },
  },
  required: ['patchedFiles', 'notes'],
};
