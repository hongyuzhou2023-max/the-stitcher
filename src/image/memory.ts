type Task<T> = () => Promise<T>

class DecodeQueue {
  private running = 0
  private concurrency: number
  private queue: Array<{
    task: Task<unknown>
    resolve: (v: unknown) => void
    reject: (e: unknown) => void
  }> = []

  constructor(concurrency: number) {
    this.concurrency = concurrency
  }

  setConcurrency(n: number) {
    this.concurrency = Math.max(1, n)
    this.pump()
  }

  run<T>(task: Task<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        task: task as Task<unknown>,
        resolve: resolve as (v: unknown) => void,
        reject,
      })
      this.pump()
    })
  }

  private pump() {
    while (this.running < this.concurrency && this.queue.length > 0) {
      const item = this.queue.shift()!
      this.running++
      item
        .task()
        .then(item.resolve, item.reject)
        .finally(() => {
          this.running--
          this.pump()
        })
    }
  }
}

// 导入、预览与原图导出共用同一队列，同一时间只展开一个文件。
export const decodeQueue = new DecodeQueue(1)

export function closeBitmap(bitmap: ImageBitmap | null | undefined) {
  if (bitmap && typeof bitmap.close === 'function') {
    try {
      bitmap.close()
    } catch {
      /* ignore */
    }
  }
}

export function revokeUrl(url: string | null | undefined) {
  if (url && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url)
    } catch {
      /* ignore */
    }
  }
}
