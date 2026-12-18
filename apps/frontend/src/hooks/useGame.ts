import { useCallback, useEffect, useRef } from 'react';
import type { AiDifficulty, GameMode, Player } from '@caro/shared';
import { authService } from '../services/auth.service';
import { gameService } from '../services/game.service';
import { useAuthStore } from '../store/auth.store';
import { useGameStore } from '../store/game.store';
import { useHistory } from './useHistory';

// Server là nguồn sự thật duy nhất: mọi nước đi, AI, kết quả, lịch sử và Elo đều do backend xử lý.
export function useGame() {
  const matchId = useGameStore((state) => state.matchId);
  const board = useGameStore((state) => state.board);
  const moves = useGameStore((state) => state.moves);
  const currentTurn = useGameStore((state) => state.currentTurn);
  const humanPlayer = useGameStore((state) => state.humanPlayer);
  const mode = useGameStore((state) => state.mode);
  const difficulty = useGameStore((state) => state.difficulty);
  const isAiThinking = useGameStore((state) => state.isAiThinking);
  const result = useGameStore((state) => state.result);

  const initGame = useGameStore((state) => state.initGame);
  const setAiThinking = useGameStore((state) => state.setAiThinking);
  const syncFromServerMatch = useGameStore((state) => state.syncFromServerMatch);
  const resetBoard = useGameStore((state) => state.resetBoard);

  const { refreshHistory } = useHistory();

  // Tăng token mỗi khi reset/start game để vô hiệu hóa phản hồi cũ đang bay về
  const sessionRef = useRef(0);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
    };
  }, []);

  const createServerMatch = useCallback(
    (nextMode: GameMode, nextDifficulty: AiDifficulty, nextHumanPlayer: Player) => {
      const activeSession = sessionRef.current;
      setAiThinking(true);
      void gameService
        .createMatch({
          mode: nextMode,
          ...(nextMode === 'PVE' ? { difficulty: nextDifficulty } : {}),
          humanPlayer: nextHumanPlayer,
        })
        .then((serverMatch) => {
          if (sessionRef.current !== activeSession || !serverMatch) return;
          syncFromServerMatch(serverMatch);
        })
        .catch(() => undefined)
        .finally(() => {
          if (sessionRef.current === activeSession) setAiThinking(false);
        });
    },
    [setAiThinking, syncFromServerMatch],
  );

  const startNewGame = (
    nextMode: GameMode,
    nextDifficulty: AiDifficulty = 'medium',
    nextHumanPlayer: Player = 'X',
  ) => {
    sessionRef.current += 1;
    initGame(nextMode, nextDifficulty, nextHumanPlayer);
    createServerMatch(nextMode, nextDifficulty, nextHumanPlayer);
  };

  const resetGame = () => {
    sessionRef.current += 1;
    resetBoard();
    const { mode: m, difficulty: d, humanPlayer: h } = useGameStore.getState();
    createServerMatch(m, d, h);
  };

  const makeMove = async (index: number) => {
    if (
      !matchId ||
      board[index] !== null ||
      result.status !== 'PLAYING' ||
      isAiThinking ||
      (mode === 'PVE' && currentTurn !== humanPlayer)
    ) {
      return;
    }

    const activeSession = sessionRef.current;
    setAiThinking(true);
    try {
      const updated = await gameService.submitMatchMove(matchId, index);
      if (sessionRef.current !== activeSession) return;
      syncFromServerMatch(updated);
      if (updated.status !== 'PLAYING') {
        refreshHistory();
        // Elo do server tính, lấy lại hồ sơ thay vì tự cộng ở client
        void authService
          .fetchProfile()
          .then((profile) => {
            if (profile) useAuthStore.getState().setUser(profile);
          })
          .catch(() => undefined);
      }
    } catch {
      // Lỗi (mất mạng, xung đột 409...): đồng bộ lại trạng thái ván từ server
      const latest = await gameService.getMatch(matchId).catch(() => null);
      if (latest && sessionRef.current === activeSession) syncFromServerMatch(latest);
    } finally {
      if (sessionRef.current === activeSession) setAiThinking(false);
    }
  };

  return {
    matchId,
    board,
    moves,
    currentTurn,
    humanPlayer,
    mode,
    difficulty,
    isAiThinking,
    result,
    startNewGame,
    makeMove,
    resetGame,
  };
}
