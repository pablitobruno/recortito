import type { Doc } from '../../shared/doc'

const LIMIT = 200

/** Deshacer por copias inmutables: cada paso guarda solo lo que cambió y comparte el resto. */
export class History {
  private past: Doc[] = []
  private future: Doc[] = []
  private key = ''
  private at = 0
  constructor(public doc: Doc) {}

  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }

  /**
   * `merge` une cambios seguidos del mismo tipo (mover un control deslizante,
   * repetir una flecha del teclado) en un solo paso.
   */
  commit(next: Doc, merge = '', now = performance.now()): void {
    if (next === this.doc) return
    const joins = merge !== '' && merge === this.key && now - this.at < 1000 && this.past.length > 0
    if (!joins) {
      this.past.push(this.doc)
      if (this.past.length > LIMIT) this.past.shift()
    }
    this.future = []
    this.doc = next
    this.key = merge
    this.at = now
  }

  undo(): boolean {
    const p = this.past.pop()
    if (!p) return false
    this.future.push(this.doc)
    this.doc = p
    this.key = ''
    return true
  }

  redo(): boolean {
    const f = this.future.pop()
    if (!f) return false
    this.past.push(this.doc)
    this.doc = f
    this.key = ''
    return true
  }

  /** Cambia el presente sin crear un paso. */
  amend(doc: Doc): void { this.doc = doc }
  /** Corta la unión con el cambio anterior. */
  seal(): void { this.key = '' }
}
