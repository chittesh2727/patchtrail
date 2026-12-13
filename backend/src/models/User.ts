import mongoose, { Document, Schema } from 'mongoose';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  encryptedGithubToken?: string;
  githubUsername?: string;
  preferences: {
    theme: 'dark' | 'light';
  };
  createdAt: Date;
}

const userSchema = new Schema<IUser>({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  encryptedGithubToken: { type: String, select: false },
  githubUsername: { type: String, trim: true },
  preferences: {
    theme: { type: String, enum: ['dark', 'light'], default: 'dark' },
  },
  createdAt: { type: Date, default: Date.now },
});

export const User = mongoose.model<IUser>('User', userSchema);
