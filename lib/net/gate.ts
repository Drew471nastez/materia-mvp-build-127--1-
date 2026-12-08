/**
 * At most `size` of the tasks handed to one gate run at a time; the rest
 * wait their turn, first come first served. A task that throws lets the next
 * one in, the same as one that answers.
 *
 * Used where the cheap path and the expensive path share one call: a theme's
 * file groups are asked of the data cache all at once (a hit is a small
 * read), and only the groups the cache does not have go to the database, a
 * few at a time (lib/website-builder/site-releases-server.ts releaseFiles).
 */
export type Gate = <T>(task: () => Promise<T>) => Promise<T>

export function createGate(size: number): Gate {
  const most = Math.max(1, Math.floor(size))
  let running = 0
  const waiting: (() => void)[] = []
  const next = () => {
    running--
    const go = waiting.shift()
    if (go) go()
  }
  return <T,>(task: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const start = () => {
        running++
        let p: Promise<T>
        try {
          p = Promise.resolve(task())
        } catch (e) {
          p = Promise.reject(e)
        }
        p.then(resolve, reject).finally(next)
      }
      if (running < most) start()
      else waiting.push(start)
    })
}
