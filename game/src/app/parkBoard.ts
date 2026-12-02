/**
 * Park mode's leaderboard: the best park runs on this device, ten per park
 * and layout. Kept in localStorage like the bests; there is no online board.
 */
import type { Medal } from '../world/challenges'
import { readJson, writeJson, KEYS } from './storage'

/** Runs kept per park. */
export const BOARD_SIZE = 10

export interface BoardEntry {
  score: number
  /** When it was ridden, ms since 1970. */
  at: number
  gear: 'skis' | 'board'
  /** The best trick of the run. */
  best?: string
  medal?: Medal | null
}

/**
 * Add a run to a board, best first. A tie goes below the run that set it first.
 * `rank` is the new run's place from 1, or null when it did not make the board.
 */
export function addToBoard(board: readonly BoardEntry[], entry: BoardEntry, size = BOARD_SIZE): { board: BoardEntry[]; rank: number | null } {
  const at = board.findIndex((other) => entry.score > other.score)
  const index = at < 0 ? board.length : at
  const next = [...board.slice(0, index), entry, ...board.slice(index)].slice(0, size)
  return { board: next, rank: index < size ? index + 1 : null }
}

function valid(entry: unknown): entry is BoardEntry {
  const e = entry as BoardEntry
  return Boolean(e) && Number.isFinite(e.score) && Number.isFinite(e.at) && (e.gear === 'skis' || e.gear === 'board')
}

/** Every park's board, by challenge id (`park:Claim Jumper:claimJumper`). */
export function createParkBoards() {
  const boards: Record<string, BoardEntry[]> = readJson(KEYS.parkBoards, {})
  for (const [id, board] of Object.entries(boards)) boards[id] = Array.isArray(board) ? board.filter(valid).slice(0, BOARD_SIZE) : []
  return {
    get(id: string): readonly BoardEntry[] {
      return boards[id] ?? []
    },
    /** File a finished run; returns its place (null off the board) and the board after it. */
    record(id: string, entry: BoardEntry): { board: readonly BoardEntry[]; rank: number | null } {
      const result = addToBoard(boards[id] ?? [], entry)
      if (result.rank !== null) {
        boards[id] = result.board
        writeJson(KEYS.parkBoards, boards)
      }
      return result
    },
  }
}
