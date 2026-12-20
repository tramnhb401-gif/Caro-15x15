import { parentPort } from 'node:worker_threads';
import type { AiDifficulty, CellValue, Player } from '@caro/shared';
import { AiService } from './ai.service';

interface WorkerRequest {
  id: number;
  board: CellValue[];
  aiPlayer: Player;
  difficulty: AiDifficulty;
}

// Chạy trong worker thread: tính nước đi AI mà không chặn luồng chính của server.
const aiService = new AiService();

parentPort?.on('message', (req: WorkerRequest) => {
  try {
    const result = aiService.execute(req.board, req.aiPlayer, req.difficulty);
    parentPort?.postMessage({ id: req.id, result });
  } catch (error) {
    parentPort?.postMessage({
      id: req.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
