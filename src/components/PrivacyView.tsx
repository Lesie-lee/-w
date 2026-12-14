import { useEffect, useState } from 'react'
import { XiaoWAvatar } from './XiaoWAvatar'
import { useI18n } from '../lib/i18n'
import { adoptDeviceUid, loadOrCreateDeviceUid } from '../lib/deviceIdentity'
import { syncOnce } from '../lib/cloudSync'
import type { SyncStatusDetail } from './CloudSyncHost'

export function PrivacyView() {
  const { t } = useI18n()
  const [deviceUid, setDeviceUid] = useState<string>('')
  const [recoveryInput, setRecoveryInput] = useState('')
  const [copied, setCopied] = useState(false)
  const [notice, setNotice] = useState('')
  const [status, setStatus] = useState<SyncStatusDetail | null>(null)

  useEffect(() => {
    setDeviceUid(loadOrCreateDeviceUid())
    const onStatus = (event: Event) => {
      setStatus((event as CustomEvent<SyncStatusDetail>).detail)
    }
    window.addEventListener('xiaow:sync-status', onStatus)
    return () => window.removeEventListener('xiaow:sync-status', onStatus)
  }, [])

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(deviceUid)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const restoreCode = async () => {
    const adopted = adoptDeviceUid(recoveryInput)
    if (!adopted) {
      setNotice(t('恢复码无效，请检查后重试'))
      return
    }
    setDeviceUid(adopted)
    setRecoveryInput('')
    setNotice(t('已切换设备身份，正在同步数据'))
    await syncOnce({ deviceUid: adopted })
  }

  const statusText = !status
    ? t('正在等待首次同步')
    : status.ok
      ? t('已同步')
      : t('离线中，恢复后会自动补传')

  return (
    <div className="view privacy-view">
      <header className="view-header privacy-header">
        <span className="page-buddy page-buddy--privacy" aria-hidden="true">
          <XiaoWAvatar size={64} mood="idle" variant="inline" />
        </span>
        <p className="eyebrow">{t('边界')}</p>
        <h1>{t('隐私说明')}</h1>
        <p className="intro-copy">{t('关于你的记录去了哪里，以及小W 目前不能做什么。')}</p>
      </header>

      <div className="privacy-sections">
        <section>
          <h2>{t('同步后的心情记录保存在哪里')}</h2>
          <p>{t('心情记录不会自动上传到云端供任何人查看；唯一的云端副本以随机匿名编号保存，只用于你换设备时找回，整个过程无需登录。')}</p>
        </section>
        <section>
          <h2>{t('AI 陪伴会发送什么')}</h2>
          <p>{t('只有你主动在陪伴页发送的消息会被提交到本机服务端，再由服务端转发至阿里云百炼。心情记录不会进入对话请求。服务端不会保存对话内容到数据库。')}</p>
        </section>
        <section>
          <h2>{t('作者信箱会保存什么')}</h2>
          <p>{t('只有你主动在「找作者聊聊吧」发送的文字及作者回复，会保存到本机服务端的本地 JSON 文件中，供作者人工查看。访客会话 ID 保存在当前浏览器，用来区分不同访客；请不要发送身份证号、住址等敏感信息。')}</p>
        </section>
        <section>
          <h2>{t('AI 陪伴的当前状态')}</h2>
          <p>{t('当服务端已配置模型密钥时，陪伴回复由真实模型生成，陪伴页会显示「已连接真实 AI」；未配置时自动保持 Mock 演示模式，回复为模拟生成，不代表真实的情绪理解能力。')}</p>
        </section>
        <section>
          <h2>{t('同步后数据会怎样丢失')}</h2>
          <p>{t('清除浏览器数据会移除本地记录；云端镜像会在网络恢复后自动补传。建议复制下方恢复码妥善保存，换设备时用它找回数据。')}</p>
        </section>
        <section>
          <h2>{t('适用范围')}</h2>
          <p>{t('小W 面向 18 岁以上用户，提供日常记录与温和陪伴，不是心理医生，也不能替代专业心理治疗或紧急求助。')}</p>
        </section>

        <section className="privacy-sync" aria-label={t('匿名同步与恢复码')}>
          <h2>{t('匿名同步与恢复码')}</h2>
          <p>{t('小W 为每台设备生成一个随机匿名编号，不用注册也能把心情记录同步到云端。这个编号就是你的恢复码。')}</p>
          <div className="privacy-sync__status" role="status">
            <span className="privacy-sync__dot" data-ok={status ? status.ok : false} aria-hidden="true" />
            <span>{t('同步状态')}：{statusText}</span>
          </div>
          <div className="privacy-sync__code">
            <span className="privacy-sync__code-label">{t('我的恢复码')}</span>
            <code aria-label={t('我的恢复码')}>{deviceUid || '—'}</code>
            <button type="button" onClick={() => { void copyCode() }}>{copied ? t('已复制') : t('复制')}</button>
          </div>
          <div className="privacy-sync__restore">
            <label htmlFor="xw-recovery-code">{t('在另一台设备恢复数据')}</label>
            <p className="privacy-sync__hint">{t('粘贴另一台设备的恢复码，即可取回同一份数据（会与本机数据合并，不会覆盖丢失）。')}</p>
            <div className="privacy-sync__restore-row">
              <input
                id="xw-recovery-code"
                type="text"
                value={recoveryInput}
                onChange={(event) => setRecoveryInput(event.target.value)}
                placeholder={t('输入恢复码')}
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="primary-btn" onClick={() => { void restoreCode() }}>{t('恢复')}</button>
            </div>
            {notice && <p className="privacy-sync__notice" role="status">{notice}</p>}
          </div>
        </section>
      </div>
    </div>
  )
}
