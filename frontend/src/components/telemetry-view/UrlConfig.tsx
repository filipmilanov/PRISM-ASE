type Props = {
  zenohUrl: string
  rerunEpochMs: number | null
  rerunEpochId: number
  rerunEpochRemainingMs: number | null
}

export function UrlConfig({ rerunEpochId, rerunEpochMs, rerunEpochRemainingMs, zenohUrl }: Props) {
  return (
    <section className="panel">
      <h2>Runtime</h2>
      <dl className="metric-list">
        <div>
          <dt>Router URL</dt>
          <dd className="wrap">{zenohUrl}</dd>
        </div>
        <div>
          <dt>Trace URL</dt>
          <dd className="wrap">?zenoh=ws://127.0.0.1:10000&amp;trace=1</dd>
        </div>
        <div>
          <dt>Rerun Epoch</dt>
          <dd className="wrap">{rerunEpochMs === null ? 'disabled' : `${rerunEpochMs} ms`}</dd>
        </div>
        <div>
          <dt>Current Epoch</dt>
          <dd className="wrap">{rerunEpochMs === null ? 'n/a' : `#${rerunEpochId}`}</dd>
        </div>
        <div>
          <dt>Next Rotate</dt>
          <dd className="wrap">
            {rerunEpochRemainingMs === null
              ? 'n/a'
              : `${Math.ceil(rerunEpochRemainingMs / 1000)} s`}
          </dd>
        </div>
      </dl>
    </section>
  )
}
