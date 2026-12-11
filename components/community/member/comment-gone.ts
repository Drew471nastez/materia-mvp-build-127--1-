/**
 * A COMMENT GOES, AND THE POST'S COUNT GOES DOWN BY ONE, ONCE (round 89).
 *
 * A comment leaves the screen two ways: the member's own Delete (or a
 * moderator's Remove) answered by the server, and the live "comment-change"
 * the server broadcasts to everyone with the post open, the member who
 * deleted it included. The count used to come down only on the broadcast,
 * and only while the comment was still in the list: a comment with no
 * replies is taken out of the list by the Delete itself, so the broadcast
 * found nothing and "3 comments" stayed over two. Now whichever comes first
 * counts it, and the other does not count it again.
 */
export function goneOnce(onCount: () => ((delta: number) => void) | undefined): (id: string) => boolean {
  const counted = new Set<string>()
  return (id: string) => {
    if (!id || counted.has(id)) return false
    counted.add(id)
    onCount()?.(-1)
    return true
  }
}
