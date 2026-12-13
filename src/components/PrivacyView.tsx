import { XiaoWAvatar } from './XiaoWAvatar'
import { useI18n } from '../lib/i18n'

export function PrivacyView() {
  const { t } = useI18n()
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
          <h2>{t('心情记录保存在哪里')}</h2>
          <p>{t('心情记录只写入当前浏览器的本地存储（localStorage），不会自动上传到云端，也不会发送到任何服务器。')}</p>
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
          <h2>{t('数据会怎样丢失')}</h2>
          <p>{t('清除浏览器数据、更换设备或使用不同浏览器，都可能让心情记录与访客会话 ID 无法读取。心情记录没有云同步；作者信箱内容保存在部署服务端，清理浏览器数据不会删除已提交的信件。')}</p>
        </section>
        <section>
          <h2>{t('适用范围')}</h2>
          <p>{t('小W 面向 18 岁以上用户，提供日常记录与温和陪伴，不是心理医生，也不能替代专业心理治疗或紧急求助。')}</p>
        </section>
      </div>
    </div>
  )
}
