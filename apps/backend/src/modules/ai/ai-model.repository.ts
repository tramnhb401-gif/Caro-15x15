import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiModel } from './schemas/ai-model.schema';

export interface AiModelRecord {
  version: string;
  algorithm: string;
  weightsPath: string;
  benchmarkElo: number;
  isActive: boolean;
}

export interface IAiModelRepository {
  upsertActiveModel(model: Omit<AiModelRecord, 'isActive'>): Promise<AiModelRecord>;
  findAll(): Promise<AiModelRecord[]>;
}

@Injectable()
export class AiModelRepository implements IAiModelRepository {
  constructor(
    @InjectModel(AiModel.name) private readonly aiModelModel: Model<AiModel>,
  ) {}

  async upsertActiveModel(
    model: Omit<AiModelRecord, 'isActive'>,
  ): Promise<AiModelRecord> {
    await this.aiModelModel
      .updateMany({ version: { $ne: model.version } }, { $set: { isActive: false } })
      .exec();
    const doc = await this.aiModelModel
      .findOneAndUpdate(
        { version: model.version },
        { $set: { ...model, isActive: true } },
        { upsert: true, new: true },
      )
      .lean()
      .exec();
    return {
      version: doc.version,
      algorithm: doc.algorithm,
      weightsPath: doc.weightsPath,
      benchmarkElo: doc.benchmarkElo,
      isActive: doc.isActive,
    };
  }

  async findAll(): Promise<AiModelRecord[]> {
    const rows = await this.aiModelModel
      .find()
      .sort({ isActive: -1, updatedAt: -1 })
      .lean()
      .exec();
    return rows.map((row) => ({
      version: row.version,
      algorithm: row.algorithm,
      weightsPath: row.weightsPath,
      benchmarkElo: row.benchmarkElo,
      isActive: row.isActive,
    }));
  }
}
