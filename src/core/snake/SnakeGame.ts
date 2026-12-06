import type { SnakeCell, SnakeDirection, SnakeSpeed } from '../../shared/types'

export interface SnakeGameOptions {
  columns: number
  rows: number
  length: number
  maxLength: number
  speed: SnakeSpeed
  rng?: () => number
  food?: SnakeCell
  initial?: {
    head: SnakeCell
    body: SnakeCell[]
    direction: SnakeDirection
  }
}

export interface SnakeTickResult {
  event: 'move' | 'eat' | 'dead'
  previousHead: SnakeCell
  head: SnakeCell
  food: SnakeCell
  grew: boolean
  score: number
  speedMs: number
}

const DELTAS: Record<SnakeDirection, { col: number; row: number }> = {
  up: { col: 0, row: -1 },
  down: { col: 0, row: 1 },
  left: { col: -1, row: 0 },
  right: { col: 1, row: 0 }
}

const OPPOSITE: Record<SnakeDirection, SnakeDirection> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left'
}

function baseSpeed(speed: SnakeSpeed): number {
  if (speed === 'relaxed') return 190
  if (speed === 'hard') return 100
  return 140
}

function speedFloor(speed: SnakeSpeed): number {
  if (speed === 'relaxed') return 100
  if (speed === 'hard') return 55
  return 70
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function key(cell: SnakeCell): string {
  return `${cell.col},${cell.row}`
}

export class SnakeGame {
  readonly columns: number
  readonly rows: number
  readonly maxLength: number
  private readonly rng: () => number
  private readonly baseSpeedMs: number
  private readonly floorSpeedMs: number
  private head: SnakeCell
  private body: SnakeCell[]
  private food: SnakeCell
  private direction: SnakeDirection
  private queue: SnakeDirection[] = []
  private scoreValue = 0
  private speedMsValue: number
  private dead = false

  constructor(options: SnakeGameOptions) {
    this.columns = Math.max(6, options.columns)
    this.rows = Math.max(6, options.rows)
    this.maxLength = clamp(options.maxLength, 4, this.columns * this.rows - 1)
    const length = clamp(options.length, 4, this.maxLength)
    this.rng = options.rng ?? Math.random
    this.baseSpeedMs = baseSpeed(options.speed)
    this.floorSpeedMs = speedFloor(options.speed)

    const start = options.initial ?? this.buildStart(length)
    this.head = start.head
    this.body = start.body
    this.direction = start.direction
    this.speedMsValue = this.baseSpeedMs
    this.food = this.pickFood(options.food)
  }

  get cells(): SnakeCell[] {
    return [this.head, ...this.body]
  }

  get length(): number {
    return this.body.length + 1
  }

  get score(): number {
    return this.scoreValue
  }

  get speedMs(): number {
    return this.speedMsValue
  }

  get gameOver(): boolean {
    return this.dead
  }

  get currentDirection(): SnakeDirection {
    return this.direction
  }

  get foodCell(): SnakeCell {
    return this.food
  }

  turn(direction: SnakeDirection): void {
    if (this.dead) return
    const last = this.queue.length > 0 ? this.queue[this.queue.length - 1] : this.direction
    if (direction === last || direction === OPPOSITE[last]) return
    if (this.queue.length >= 3) this.queue.shift()
    this.queue.push(direction)
  }

  tick(): SnakeTickResult {
    const previousHead = { ...this.head }
    if (this.dead) {
      return {
        event: 'dead',
        previousHead,
        head: { ...this.head },
        food: { ...this.food },
        grew: false,
        score: this.scoreValue,
        speedMs: this.speedMsValue
      }
    }

    const nextDirection = this.queue.shift()
    if (nextDirection) this.direction = nextDirection
    const delta = DELTAS[this.direction]
    const next = {
      col: this.head.col + delta.col,
      row: this.head.row + delta.row
    }

    if (
      next.col < 0 ||
      next.col >= this.columns ||
      next.row < 0 ||
      next.row >= this.rows
    ) {
      this.dead = true
      return {
        event: 'dead',
        previousHead,
        head: previousHead,
        food: { ...this.food },
        grew: false,
        score: this.scoreValue,
        speedMs: this.speedMsValue
      }
    }

    const willEat = next.col === this.food.col && next.row === this.food.row
    const bodyToCheck = willEat ? this.body : this.body.slice(0, -1)
    if (bodyToCheck.some((cell) => cell.col === next.col && cell.row === next.row)) {
      this.dead = true
      return {
        event: 'dead',
        previousHead,
        head: previousHead,
        food: { ...this.food },
        grew: false,
        score: this.scoreValue,
        speedMs: this.speedMsValue
      }
    }

    this.body.unshift(previousHead)
    let grew = false
    if (willEat && this.length < this.maxLength) {
      grew = true
      this.scoreValue += 10
      this.speedMsValue = Math.max(
        this.floorSpeedMs,
        this.baseSpeedMs - Math.floor(this.scoreValue / 10) * 5
      )
    } else {
      this.body.pop()
      if (willEat) {
        this.scoreValue += 10
        this.speedMsValue = Math.max(
          this.floorSpeedMs,
          this.baseSpeedMs - Math.floor(this.scoreValue / 10) * 5
        )
      }
    }
    this.head = next

    if (willEat) {
      this.food = this.pickFood()
    }

    return {
      event: willEat ? 'eat' : 'move',
      previousHead,
      head: { ...this.head },
      food: { ...this.food },
      grew,
      score: this.scoreValue,
      speedMs: this.speedMsValue
    }
  }

  private buildStart(length: number): {
    head: SnakeCell
    body: SnakeCell[]
    direction: SnakeDirection
  } {
    if (length + 1 <= this.columns) {
      const headCol = clamp(Math.floor(this.columns / 2), length - 1, this.columns - 2)
      const row = Math.floor(this.rows / 2)
      const head = { col: headCol, row }
      const body = Array.from({ length: length - 1 }, (_, index) => ({
        col: headCol - index - 1,
        row
      }))
      return { head, body, direction: 'right' }
    }

    if (length + 1 <= this.rows) {
      const headRow = clamp(Math.floor(this.rows / 2), length - 1, this.rows - 2)
      const col = Math.floor(this.columns / 2)
      const head = { col, row: headRow }
      const body = Array.from({ length: length - 1 }, (_, index) => ({
        col,
        row: headRow - index - 1
      }))
      return { head, body, direction: 'down' }
    }

    throw new Error('贪吃蛇长度超过当前游戏区域')
  }

  private pickFood(preferred?: SnakeCell): SnakeCell {
    const occupied = new Set(this.cells.map(key))
    if (
      preferred &&
      preferred.col >= 0 &&
      preferred.col < this.columns &&
      preferred.row >= 0 &&
      preferred.row < this.rows &&
      !occupied.has(key(preferred))
    ) {
      return preferred
    }
    const free: SnakeCell[] = []
    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.columns; col += 1) {
        const cell = { col, row }
        if (!occupied.has(key(cell))) free.push(cell)
      }
    }
    if (free.length === 0) return { col: -1, row: -1 }
    return free[Math.floor(this.rng() * free.length)] ?? free[0]
  }
}
