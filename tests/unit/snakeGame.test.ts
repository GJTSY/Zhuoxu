import { describe, expect, it } from 'vitest'
import { SnakeGame } from '../../src/core/snake/SnakeGame'

function game(food?: { col: number; row: number }): SnakeGame {
  return new SnakeGame({
    columns: 20,
    rows: 10,
    length: 4,
    maxLength: 8,
    speed: 'normal',
    rng: () => 0,
    food
  })
}

describe('SnakeGame', () => {
  it('starts with a horizontal snake and a valid food cell', () => {
    const snake = game()
    expect(snake.length).toBe(4)
    expect(snake.cells).toHaveLength(4)
    expect(snake.foodCell.col).toBeGreaterThanOrEqual(0)
    expect(snake.cells.some((cell) => cell.col === snake.foodCell.col && cell.row === snake.foodCell.row)).toBe(false)
  })

  it('moves forward and keeps the body attached', () => {
    const snake = game({ col: 0, row: 0 })
    const before = snake.cells.map((cell) => ({ ...cell }))
    const result = snake.tick()
    expect(result.event).toBe('move')
    expect(snake.cells[0]).toEqual({ col: before[0].col + 1, row: before[0].row })
    expect(snake.cells[1]).toEqual(before[0])
    expect(snake.length).toBe(4)
  })

  it('ignores a direct reverse turn', () => {
    const snake = game({ col: 0, row: 0 })
    snake.turn('left')
    const before = snake.cells[0]
    snake.tick()
    expect(snake.cells[0].col).toBe(before.col + 1)
  })

  it('grows and scores when eating', () => {
    const snake = game({ col: 11, row: 5 })
    // The default head is at column 10 / row 5 on a 20x10 grid.
    const result = snake.tick()
    expect(result.event).toBe('eat')
    expect(result.grew).toBe(true)
    expect(snake.length).toBe(5)
    expect(snake.score).toBe(10)
  })

  it('ends when hitting a wall', () => {
    const snake = game({ col: 0, row: 0 })
    let result = snake.tick()
    for (let i = 0; i < 30 && result.event !== 'dead'; i += 1) {
      result = snake.tick()
    }
    expect(result.event).toBe('dead')
    expect(snake.gameOver).toBe(true)
  })
})
