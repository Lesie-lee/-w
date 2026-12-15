import { useEffect, useState } from 'react'
import { Layout } from './components/Layout'
import { MoodView } from './components/MoodView'
import { HistoryView } from './components/HistoryView'
import { CompanionView } from './components/CompanionView'
import { TreeHoleMailboxView } from './components/TreeHoleMailboxView'
import { AuthorAdminView } from './components/AuthorAdminView'
import { PrivacyView } from './components/PrivacyView'
import { loadEntries, saveEntry } from './lib/storage'
import type { MoodEntry, Route, SaveResult } from './types'

const ROUTES: Route[] = ['mood', 'history', 'companion', 'voice', 'author', 'author-admin', 'privacy']

function routeFromHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '')
  return ROUTES.includes(raw as Route) ? (raw as Route) : 'mood'
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash)
  const [entries, setEntries] = useState<MoodEntry[]>(loadEntries)
  const [notice, setNotice] = useState<string | null>(null)
  // 历史页「聊聊这天」携带的日记上下文；复用 CompanionView 既有 initialText 通道。
  const [companionInitialText, setCompanionInitialText] = useState<string | null>(null)

  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = (next: Route) => {
    if (next !== 'history') setNotice(null)
    window.location.hash = `#/${next}`
    setRoute(next)
  }

  // 「聊聊这天」：把该条日记上下文交给 AI 陪伴页继续倾诉，不改对话接口/统计/轮询。
  const talkAbout = (text: string) => {
    setCompanionInitialText(text)
    navigate('companion')
  }

  const handleSave = (content: string, sticker?: string, blocks?: string[]): SaveResult => {
    try {
      const entry = saveEntry(content, new Date(), window.localStorage, sticker, blocks)
      setEntries((prev) => [...prev, entry])
      setNotice('保存成功，已记录今天的心情。')
      return { ok: true, message: '保存成功，已记录今天的心情。' }
    } catch (error) {
      const detail = error instanceof Error ? error.message : ''
      if (detail.startsWith('请先') || detail.startsWith('单次')) {
        return { ok: false, message: detail }
      }
      return { ok: false, message: '保存失败，浏览器存储空间可能不足。' }
    }
  }

  if (route === 'author-admin') return <AuthorAdminView />

  return (
    <Layout route={route} onNavigate={navigate}>
      {route === 'mood' && (
        <MoodView entries={entries} onSave={handleSave} onNavigate={navigate} />
      )}
      {route === 'history' && (
        <HistoryView
          entries={entries}
          onNavigate={navigate}
          onTalkAbout={talkAbout}
          notice={notice}
          onNoticeConsumed={() => setNotice(null)}
        />
      )}
      {(route === 'companion' || route === 'voice') && (
        <CompanionView
          entries={entries}
          onSaveMood={handleSave}
          initialText={companionInitialText}
          onInitialTextConsumed={() => setCompanionInitialText(null)}
          voiceActive={route === 'voice'}
          onVoiceEnter={() => navigate('voice')}
          onVoiceExit={() => navigate('companion')}
        />
      )}
      {route === 'author' && <TreeHoleMailboxView entries={entries} />}
      {route === 'privacy' && <PrivacyView />}
    </Layout>
  )
}
