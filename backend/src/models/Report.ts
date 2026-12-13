import mongoose, { Document, Schema, Types } from 'mongoose';
import { IRiskFactor } from './Analysis';

export interface IChecklistItem {
  id: string;
  label: string;
  category: 'testing' | 'architecture' | 'security' | 'verification';
  checked: boolean;
}

export interface IReport extends Document {
  analysisId: Types.ObjectId;
  repositoryId: Types.ObjectId;
  userId: Types.ObjectId;
  title: string;
  summary: string;
  riskFactors: IRiskFactor[];
  recommendations: string[];
  testChecklist: IChecklistItem[];
  aiExplanation: string;
  aiMode: 'gemini' | 'openai' | 'rule-based';
  createdAt: Date;
}

const reportSchema = new Schema<IReport>({
  analysisId: { type: Schema.Types.ObjectId, ref: 'Analysis', required: true, index: true },
  repositoryId: { type: Schema.Types.ObjectId, ref: 'Repository', required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true },
  summary: { type: String, required: true },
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
  recommendations: [{ type: String }],
  testChecklist: [
    {
      id: String,
      label: String,
      category: { type: String, enum: ['testing', 'architecture', 'security', 'verification'] },
      checked: { type: Boolean, default: false },
    },
  ],
  aiExplanation: { type: String, required: true },
  aiMode: { type: String, enum: ['gemini', 'openai', 'rule-based'], default: 'rule-based' },
  createdAt: { type: Date, default: Date.now },
});

export const Report = mongoose.model<IReport>('Report', reportSchema);
