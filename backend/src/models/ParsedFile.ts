import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IImportReference {
  specifier: string;
  resolvedPath: string | null;
  kind: 'es-import' | 're-export' | 'commonjs-require' | 'dynamic-import';
  confidence: 'confirmed' | 'inferred' | 'external' | 'unresolved';
  importedSymbols: string[];
  line: number;
}

export interface IParsedFile extends Document {
  repositoryId: Types.ObjectId;
  path: string;
  name: string;
  extension: string;
  language: string;
  size: number;
  linesOfCode: number;
  moduleRole:
    | 'controller'
    | 'service'
    | 'route'
    | 'model'
    | 'middleware'
    | 'auth'
    | 'component'
    | 'hook'
    | 'utility'
    | 'config'
    | 'test'
    | 'entrypoint'
    | 'module';
  complexity: number;
  isTest: boolean;
  exports: string[];
  imports: IImportReference[];
  content: string;
  createdAt: Date;
}

const parsedFileSchema = new Schema<IParsedFile>({
  repositoryId: { type: Schema.Types.ObjectId, ref: 'Repository', required: true, index: true },
  path: { type: String, required: true },
  name: { type: String, required: true },
  extension: { type: String, default: '' },
  language: { type: String, default: 'Unknown' },
  size: { type: Number, default: 0 },
  linesOfCode: { type: Number, default: 0 },
  moduleRole: { type: String, default: 'module' },
  complexity: { type: Number, default: 1 },
  isTest: { type: Boolean, default: false },
  exports: [{ type: String }],
  imports: [
    {
      specifier: String,
      resolvedPath: { type: String, default: null },
      kind: String,
      confidence: { type: String, enum: ['confirmed', 'inferred', 'external', 'unresolved'] },
      importedSymbols: [String],
      line: Number,
    },
  ],
  content: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

parsedFileSchema.index({ repositoryId: 1, path: 1 }, { unique: true });

export const ParsedFile = mongoose.model<IParsedFile>('ParsedFile', parsedFileSchema);
