import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IFileTreeEntry {
  path: string;
  name: string;
  type: 'blob' | 'tree';
  size?: number;
  language?: string;
}

export interface ILanguageStat {
  language: string;
  files: number;
  percentage: number;
}

export interface IRepository extends Document {
  owner: string;
  name: string;
  fullName: string;
  githubUrl: string;
  defaultBranch: string;
  primaryLanguage: string;
  description?: string;
  stars: number;
  isPrivate: boolean;
  isDemo: boolean;
  analysisStatus: 'pending' | 'scanning' | 'completed' | 'partial' | 'failed';
  analysisWarnings: string[];
  lastAnalyzedAt?: Date;
  fileCount: number;
  scannedFileCount: number;
  edgeCount: number;
  languages: ILanguageStat[];
  fileTree: IFileTreeEntry[];
  connectedAt: Date;
  userId: Types.ObjectId;
}

const repositorySchema = new Schema<IRepository>({
  owner: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true },
  fullName: { type: String, required: true, trim: true },
  githubUrl: { type: String, required: true, trim: true },
  defaultBranch: { type: String, default: 'main' },
  primaryLanguage: { type: String, default: 'Unknown' },
  description: { type: String, default: '' },
  stars: { type: Number, default: 0 },
  isPrivate: { type: Boolean, default: false },
  isDemo: { type: Boolean, default: false },
  analysisStatus: {
    type: String,
    enum: ['pending', 'scanning', 'completed', 'partial', 'failed'],
    default: 'pending',
  },
  analysisWarnings: [{ type: String }],
  lastAnalyzedAt: { type: Date },
  fileCount: { type: Number, default: 0 },
  scannedFileCount: { type: Number, default: 0 },
  edgeCount: { type: Number, default: 0 },
  languages: [
    {
      language: String,
      files: Number,
      percentage: Number,
    },
  ],
  fileTree: [
    {
      path: String,
      name: String,
      type: { type: String, enum: ['blob', 'tree'] },
      size: Number,
      language: String,
    },
  ],
  connectedAt: { type: Date, default: Date.now },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
});

repositorySchema.index({ userId: 1, fullName: 1 });

export const Repository = mongoose.model<IRepository>('Repository', repositorySchema);
