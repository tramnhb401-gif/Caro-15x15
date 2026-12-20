import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiController } from './ai.controller';
import { AiModelRepository } from './ai-model.repository';
import { AiService } from './ai.service';
import { AiModel, AiModelSchema } from './schemas/ai-model.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: AiModel.name, schema: AiModelSchema }]),
  ],
  controllers: [AiController],
  providers: [AiService, AiModelRepository],
  exports: [AiService],
})
export class AiModule {}
