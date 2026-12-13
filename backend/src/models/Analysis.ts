import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IModifiedFile {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  changes: number;
  previousPath?: string;
}

export interface IAffectedFile {
  path: string;
  impactType: 'direct' | 'transitive';
  depth: number;
  confidence: 'confirmed' | 'inferred';
  dependencyPath: string[];
  moduleRole: string;
  isTest: boolean;
}

export interface IDependencyEdge {
  source: string;
  target: string;
  kind: string;
  confidence: 'confirmed' | 'inferred';
  symbols: string[];
}

export interface IRelatedTest {
  path: string;
  relationType: 'confirmed-import' | 'naming-inferred';
  coversFile: string;
}

export interface IRiskFactor {
  name: string;
  weight: number;
  score: number;
  weightedContribution: number;
  status: 'measured' | 'heuristic' | 'unknown';
  detail: string;
}

export interface IAnalysis extends Document {
  repositoryId: Types.ObjectId;
  userId: Types.ObjectId;
  commitSha: string;
  baseBranch?: string;
  headBranch?: string;
  pullRequestNumber?: number;
  pullRequestTitle?: string;
  modifiedFiles: IModifiedFile[];
  affectedFiles: IAffectedFile[];
  dependencies: IDependencyEdge[];
  relatedTests: IRelatedTest[];
  riskScore: number;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  riskFactors: IRiskFactor[];
  isIncomplete: boolean;
  warnings: string[];
  analysisStatus: 'queued' | 'running' | 'completed' | 'partial' | 'failed';
  isDemo: boolean;
  createdAt: Date;
}

const analysisSchema = new Schema<IAnalysis>({
  repositoryId: { type: Schema.Types.ObjectId, ref: 'Repository', required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  commitSha: { type: String, required: true },
  baseBranch: { type: String },
  headBranch: { type: String },
  pullRequestNumber: { type: Number },
  pullRequestTitle: { type: String },
  modifiedFiles: [
    {
      path: String,
      status: { type: String, enum: ['added', 'modified', 'deleted', 'renamed'] },
      additions: Number,
      deletions: Number,
      changes: Number,
      previousPath: String,
    },
  ],
  affectedFiles: [
    {
      path: String,
      impactType: { type: String, enum: ['direct', 'transitive'] },
      depth: Number,
      confidence: { type: String, enum: ['confirmed', 'inferred'] },
      dependencyPath: [String],
      moduleRole: String,
      isTest: Boolean,
    },
  ],
  dependencies: [
    {
      source: String,
      target: String,
      kind: String,
      confidence: { type: String, enum: ['confirmed', 'inferred'] },
      symbols: [String],
    },
  ],
  relatedTests: [
    {
      path: String,
      relationType: { type: String, enum: ['confirmed-import', 'naming-inferred'] },
      coversFile: String,
    },
  ],
  riskScore: { type: Number, required: true, min: 0, max: 100 },
  severity: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], required: true },
  riskFactors: [
    {
      name: String,
      weight: Number,
      score: Number,
      weightedContribution: Number,
      status: { type: String, enum: ['measured', 'heuristic', 'unknown'] },
      detail: String,
    },
  ],
  isIncomplete: { type: Boolean, default: false },
  warnings: [{ type: String }],
  analysisStatus: {
    type: String,
    enum: ['queued', 'running', 'completed', 'partial', 'failed'],
    default: 'completed',
  },
  isDemo: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

export const Analysis = mongoose.model<IAnalysis>('Analysis', analysisSchema);
