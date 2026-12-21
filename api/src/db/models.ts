import mongoose, { Schema, Document, Types, Model } from 'mongoose';

export type UserRole = 'fan' | 'admin';

export interface IUser extends Document {
  _id: Types.ObjectId;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  createdAt: Date;
}

const UserSchema = new Schema<IUser>({
  email: { type: String, required: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  role: { type: String, enum: ['fan', 'admin'], default: 'fan', required: true },
  createdAt: { type: Date, default: Date.now },
});
UserSchema.index({ email: 1 }, { unique: true });

export interface ICounter {
  _id: string;
  seq: number;
}

const CounterSchema = new Schema<ICounter>({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});

export interface IMatch {
  _id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversLimit: number;
  status: 'live' | 'completed';
  currentInnings: number;
  loopNumber: number;
  targetRuns: number | null;
  lastSeq: number;
  createdAt: Date;
}

const MatchSchema = new Schema<IMatch>({
  _id: { type: String, required: true },
  title: { type: String, required: true },
  teamA: { type: String, required: true },
  teamB: { type: String, required: true },
  oversLimit: { type: Number, required: true, default: 20 },
  status: { type: String, enum: ['live', 'completed'], default: 'live', required: true },
  currentInnings: { type: Number, required: true, default: 1 },
  loopNumber: { type: Number, required: true, default: 1 },
  targetRuns: { type: Number, default: null },
  lastSeq: { type: Number, required: true, default: 0 },
  createdAt: { type: Date, default: Date.now },
});

export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';

export interface IBall {
  _id: Types.ObjectId;
  matchId: string;
  seq: number;
  loopNumber: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  runsBat: number;
  extras: number;
  extraType: ExtraType;
  wicket: boolean;
  wicketType: string | null;
  batter: string;
  bowler: string;
  nonStriker: string;
  commentary: string | null;
  createdAt: Date;
}

const BallSchema = new Schema<IBall>({
  matchId: { type: String, required: true },
  seq: { type: Number, required: true },
  loopNumber: { type: Number, required: true, default: 1 },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  ballInOver: { type: Number, required: true },
  legal: { type: Boolean, required: true },
  runsBat: { type: Number, required: true, default: 0 },
  extras: { type: Number, required: true, default: 0 },
  extraType: {
    type: String,
    enum: ['none', 'wide', 'noball', 'bye', 'legbye'],
    default: 'none',
    required: true,
  },
  wicket: { type: Boolean, required: true, default: false },
  wicketType: { type: String, default: null },
  batter: { type: String, required: true },
  bowler: { type: String, required: true },
  nonStriker: { type: String, required: true },
  commentary: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});
BallSchema.index({ matchId: 1, seq: 1 }, { unique: true });
BallSchema.index({ matchId: 1, loopNumber: 1, innings: 1, over: 1 });

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface IPrediction {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  matchId: string;
  innings: number;
  over: number;
  loopNumber: number;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
  scoredAt: Date | null;
  createdAt: Date;
}

const PredictionSchema = new Schema<IPrediction>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  matchId: { type: String, required: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  loopNumber: { type: Number, required: true, default: 1 },
  bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
  pointsAwarded: { type: Number, default: null },
  scoredAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});
PredictionSchema.index({ userId: 1, matchId: 1, innings: 1, over: 1 }, { unique: true });

export interface IMatchScore {
  _id: Types.ObjectId;
  matchId: string;
  userId: Types.ObjectId;
  userName: string;
  points: number;
  correctExact: number;
  correctAdjacent: number;
}

const MatchScoreSchema = new Schema<IMatchScore>({
  matchId: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  points: { type: Number, default: 0, required: true },
  correctExact: { type: Number, default: 0, required: true },
  correctAdjacent: { type: Number, default: 0, required: true },
});
MatchScoreSchema.index({ matchId: 1, userId: 1 }, { unique: true });
MatchScoreSchema.index({ matchId: 1, points: -1 });

export interface IChatMessage {
  _id: Types.ObjectId;
  matchId: string;
  userId: Types.ObjectId;
  userName: string;
  text: string;
  createdAt: Date;
}

const ChatMessageSchema = new Schema<IChatMessage>({
  matchId: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});
ChatMessageSchema.index({ matchId: 1, createdAt: 1 });

export interface IInningsSummary {
  _id: Types.ObjectId;
  matchId: string;
  loopNumber: number;
  innings: number;
  summaryText: string;
  highlights: string[];
  createdAt: Date;
}

const InningsSummarySchema = new Schema<IInningsSummary>({
  matchId: { type: String, required: true },
  loopNumber: { type: Number, required: true },
  innings: { type: Number, required: true },
  summaryText: { type: String, required: true },
  highlights: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now },
});
InningsSummarySchema.index({ matchId: 1, loopNumber: 1, innings: 1 }, { unique: true });

export interface IPushSubscription {
  _id: Types.ObjectId;
  userId: Types.ObjectId | null;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  createdAt: Date;
}

const PushSubscriptionSchema = new Schema<IPushSubscription>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  endpoint: { type: String, required: true, unique: true },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
  },
  createdAt: { type: Date, default: Date.now },
});

export const UserModel: Model<IUser> =
  (mongoose.models.User as Model<IUser>) || mongoose.model<IUser>('User', UserSchema);
export const CounterModel: Model<ICounter> =
  (mongoose.models.Counter as Model<ICounter>) ||
  mongoose.model<ICounter>('Counter', CounterSchema);
export const MatchModel: Model<IMatch> =
  (mongoose.models.Match as Model<IMatch>) || mongoose.model<IMatch>('Match', MatchSchema);
export const BallModel: Model<IBall> =
  (mongoose.models.Ball as Model<IBall>) || mongoose.model<IBall>('Ball', BallSchema);
export const PredictionModel: Model<IPrediction> =
  (mongoose.models.Prediction as Model<IPrediction>) ||
  mongoose.model<IPrediction>('Prediction', PredictionSchema);
export const MatchScoreModel: Model<IMatchScore> =
  (mongoose.models.MatchScore as Model<IMatchScore>) ||
  mongoose.model<IMatchScore>('MatchScore', MatchScoreSchema);
export const ChatMessageModel: Model<IChatMessage> =
  (mongoose.models.ChatMessage as Model<IChatMessage>) ||
  mongoose.model<IChatMessage>('ChatMessage', ChatMessageSchema);
export const InningsSummaryModel: Model<IInningsSummary> =
  (mongoose.models.InningsSummary as Model<IInningsSummary>) ||
  mongoose.model<IInningsSummary>('InningsSummary', InningsSummarySchema);
export const PushSubscriptionModel: Model<IPushSubscription> =
  (mongoose.models.PushSubscription as Model<IPushSubscription>) ||
  mongoose.model<IPushSubscription>('PushSubscription', PushSubscriptionSchema);

/**
 * Atomically allocates the next monotonically increasing sequence number for a match.
 */
export async function nextMatchSeq(matchId: string): Promise<number> {
  const doc = await CounterModel.findOneAndUpdate(
    { _id: matchId },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  ).lean<ICounter>();
  if (!doc) {
    throw new Error(`Failed to allocate sequence for match ${matchId}`);
  }
  return doc.seq;
}
