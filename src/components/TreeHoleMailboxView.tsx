import { useState } from 'react'
import type { MoodEntry } from '../types'
import { useI18n } from '../lib/i18n'
import { AuthorInboxView } from './AuthorInboxView'
import { TreeHoleView } from './TreeHoleView'

type MailboxTab = 'drift' | 'author'

/** 第 4 个 Tab「树洞信箱」：顶部轻量导航，同页切换漂流瓶 / 给作者留言。 */
export function TreeHoleMailboxView({ entries }: { entries: MoodEntry[] }) {
  const { t } = useI18n()
  const [tab, setTab] = useState<MailboxTab>('drift')
  return (
    <>
      <div className="mailbox-atmosphere" aria-hidden="true">
        <img className="mailbox-landscape" src="./assets/mailbox-landscape.svg" alt="" />
        <img className="mailbox-plum" src="./assets/mailbox-plum.svg" alt="" />
      </div>
      <nav className="mailbox-top-nav" aria-label={t('树洞信箱导航')}>
        <button
          type="button"
          className={tab === 'drift' ? 'mailbox-tab is-active' : 'mailbox-tab'}
          aria-current={tab === 'drift' ? 'page' : undefined}
          onClick={() => setTab('drift')}
        >
          {t('树洞漂流瓶')}
        </button>
        <button
          type="button"
          className={tab === 'author' ? 'mailbox-tab is-active' : 'mailbox-tab'}
          aria-current={tab === 'author' ? 'page' : undefined}
          onClick={() => setTab('author')}
        >
          {t('给作者留言')}
        </button>
      </nav>
      {tab === 'drift' ? <TreeHoleView entries={entries} /> : <AuthorInboxView />}
    </>
  )
}
