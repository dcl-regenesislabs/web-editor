import ReactEcs from '@dcl/sdk/react-ecs'
import { HudBoard } from '~runtime/hudKit'
import { addHudItem } from '~runtime/hudLayout'
import { formatScore, rowLabel, type BoardRow, type BoardSort } from './pure/board'

export function mountLeaderboardHud(position: 'left' | 'right', read: () => {
  title: string; rows: BoardRow[]; sort: BoardSort; empty: string
}): () => void {
  return addHudItem(position === 'left' ? 'left' : 'right', () => {
    const board = read()
    return <HudBoard id="leaderboard" title={board.title} kind={board.sort === 'asc' ? 'FASTEST TIMES' : 'HIGH SCORES'} empty={board.empty}
      rows={board.rows.map((entry) => ({ rank: entry.rank, name: rowLabel(entry), score: formatScore(entry.score, board.sort) }))} />
  }, { order: 20 })
}
