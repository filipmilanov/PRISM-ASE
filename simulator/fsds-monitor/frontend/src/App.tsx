import { useEffect, useMemo, useState } from 'react'
import { useZenohConnection } from './hooks/useZenohConnection'
import {
  subscribeAllTopics,
  type TopicName,
  type TopicState,
} from './lib/zenohTopics'
import { ParameterPanel } from './components/ParameterPanel'
import { SimControlPanel } from './components/SimControlPanel'

const ZENOH_ROUTER_URL = 'ws://localhost:10000'

const TOPICS: TopicName[] = [
  '/fsds/control_command',
  '/clock',
  '/fsds/testing_only/odom',
  '/fsds/prism/testing_only/extra_info',
  '/fsds/prism/status',
]

function formatAge(updatedAt: number | null): string {
  if (updatedAt === null) return 'waiting'
  const age = Math.max(0, Date.now() / 1000 - updatedAt)
  return `${age.toFixed(1)}s ago`
}

function TopicCard({ topic, state }: { topic: string; state?: TopicState }) {
  const payload = state?.payload ?? null
  return (
    <section className="topic-card">
      <header>
        <h2>{topic}</h2>
        <span className={state?.received ? 'status live' : 'status idle'}>
          {state?.received ? 'live' : 'waiting'}
        </span>
      </header>
      <div className="meta">Updated {formatAge(state?.updatedAt ?? null)}</div>
      <pre>{JSON.stringify(payload, null, 2)}</pre>
    </section>
  )
}

export function App() {
  const connection = useZenohConnection(ZENOH_ROUTER_URL)
  const [topicStates, setTopicStates] = useState<Record<string, TopicState>>({})
  const [activeTab, setActiveTab] = useState<'topics' | 'params' | 'control'>('topics')

  // Subscribe to all monitored topics via Zenoh
  useEffect(() => {
    if (!connection.session || connection.status !== 'connected') return
    let unsubscribe: (() => void) | null = null
    subscribeAllTopics(connection.session, (_topic, state) => {
      setTopicStates(prev => ({ ...prev, [state.topic]: state }))
    }).then(fn => { unsubscribe = fn }).catch(() => {})
    return () => { unsubscribe?.() }
  }, [connection.session, connection.status])

  // Periodic re-render for "Xs ago" timestamps
  useEffect(() => {
    const id = setInterval(() => {
      setTopicStates(prev => ({ ...prev }))
    }, 5000)
    return () => clearInterval(id)
  }, [])

  const title = useMemo(() => {
    const live = Object.values(topicStates).filter(s => s.received).length
    return `${live}/${TOPICS.length} topics received`
  }, [topicStates])

  return (
    <main>
      <header className="page-header">
        <div>
          <h1>FSDS Monitor</h1>
          <p>{title}</p>
        </div>
        <span className={connection.status === 'connected' ? 'connection connected' : 'connection disconnected'}>
          {connection.status === 'connected'
            ? 'Zenoh connected'
            : connection.status === 'connecting'
              ? 'Zenoh connecting...'
              : connection.status === 'error'
                ? `Zenoh error: ${connection.error ?? 'unknown'}`
                : 'Zenoh disconnected'}
        </span>
      </header>

      <nav className="tab-bar">
        <button
          className={`tab ${activeTab === 'topics' ? 'tab-active' : ''}`}
          onClick={() => setActiveTab('topics')}
        >
          Topics
        </button>
        <button
          className={`tab ${activeTab === 'params' ? 'tab-active' : ''}`}
          onClick={() => setActiveTab('params')}
        >
          Parameters
        </button>
        <button
          className={`tab ${activeTab === 'control' ? 'tab-active' : ''}`}
          onClick={() => setActiveTab('control')}
        >
          Sim Control
        </button>
      </nav>

      {activeTab === 'topics' && (
        <div className="grid">
          {TOPICS.map(topic => (
            <TopicCard key={topic} topic={topic} state={topicStates[topic]} />
          ))}
        </div>
      )}

      {activeTab === 'params' && (
        <ParameterPanel
          session={connection.session}
          connected={connection.status === 'connected'}
        />
      )}

      {activeTab === 'control' && (
        <SimControlPanel
          session={connection.session}
          connected={connection.status === 'connected'}
        />
      )}
    </main>
  )
}
