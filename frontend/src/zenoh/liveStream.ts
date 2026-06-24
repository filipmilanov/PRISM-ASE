/** Utilities for routing Zenoh key expressions to ROS topic paths and deriving wildcard subscriptions. */

export function topicKeyForKeyExpr(topics: Record<string, string>, keyExpr: string): string | null {
  for (const rosPath of Object.keys(topics)) {
    const configured = topics[rosPath]
    if (!configured) continue
    if (configured === keyExpr || keyExpr.startsWith(`${configured}/`)) {
      return rosPath
    }
  }
  return null
}

export function wildcardForTopics(topics: Record<string, string>): string {
  const values = Object.values(topics).filter((value) => value.length > 0)
  const firstKeyExpr = values[0]
  if (!firstKeyExpr) {
    throw new Error('protocol contract does not define zenoh topics')
  }
  const topicPaths = values.map((value) => {
    const segments = value.split('/')
    if (segments.length < 3) {
      throw new Error(`cannot derive wildcard key expression from '${value}'`)
    }
    return segments.slice(0, -2)
  })
  const firstTopicPath = topicPaths[0]
  if (!firstTopicPath) {
    throw new Error(`cannot derive wildcard key expression from '${firstKeyExpr}'`)
  }
  const commonPath = [...firstTopicPath]
  while (
    commonPath.length > 0 &&
    topicPaths.some(
      (path) =>
        path.length < commonPath.length ||
        path.slice(0, commonPath.length).join('/') !== commonPath.join('/'),
    )
  ) {
    commonPath.pop()
  }
  if (commonPath.length === 0) {
    throw new Error(`cannot derive wildcard key expression from '${firstKeyExpr}'`)
  }
  return `${commonPath.join('/')}/**`
}
