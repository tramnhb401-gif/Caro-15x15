import { BadRequestException } from '@nestjs/common';
import { TOTAL_CELLS, type CellValue } from '@caro/shared';
import { AiService } from './ai.service';

describe('AiService', () => {
  const useCase = new AiService();

  it('rejects invalid board size or difficulty', () => {
    expect(() => useCase.execute([], 'O', 'hard')).toThrow(BadRequestException);
  });

  it('takes immediate winning move on hard difficulty', () => {
    const board: CellValue[] = Array<CellValue>(TOTAL_CELLS).fill(null);
    // O has 4 in a row at row 7, cols 5..8 -> must play col 9 (index 114) or col 4 (109)
    board[7 * 15 + 5] = 'O';
    board[7 * 15 + 6] = 'O';
    board[7 * 15 + 7] = 'O';
    board[7 * 15 + 8] = 'O';
    board[6 * 15 + 5] = 'X';
    board[6 * 15 + 6] = 'X';

    const res = useCase.execute(board, 'O', 'hard');
    expect([7 * 15 + 4, 7 * 15 + 9]).toContain(res.move_index);
  });

  it('blocks opponent immediate 5-in-a-row threat', () => {
    const board: CellValue[] = Array<CellValue>(TOTAL_CELLS).fill(null);
    // X has 4 in a row blocked on left at (7,4), must block (7,9)
    board[7 * 15 + 4] = 'O';
    board[7 * 15 + 5] = 'X';
    board[7 * 15 + 6] = 'X';
    board[7 * 15 + 7] = 'X';
    board[7 * 15 + 8] = 'X';

    const res = useCase.execute(board, 'O', 'hard');
    expect(res.move_index).toBe(7 * 15 + 9);
  });
});
