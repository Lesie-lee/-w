import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { MoodEntry } from '../types'
import { isNegativeMood } from './wellness'
import { isDueForRecall, type MemoryCapsule } from './memoryCapsule'
import { todayKey } from './date'

/**
 * 纯增量中英双语外挂（零后端 / 零接口 / 零轮询改动）。
 *
 * 设计原则：
 * 1. 字典以「现有中文原文」为 key；中文态 t(zh) 原样返回，逐字不变。
 * 2. 无 Provider 时（如既有单测直接渲染组件）默认 zh，t 为恒等函数，断言不受影响。
 * 3. 语言偏好仅写 localStorage，默认 'zh'；不触碰任何业务存储键。
 */

export type Lang = 'zh' | 'en'

export const LANG_KEY = 'xiaow.lang.v1'

export function loadLang(): Lang {
  try {
    return window.localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

function persistLang(lang: Lang): void {
  try {
    window.localStorage.setItem(LANG_KEY, lang)
  } catch {
    // 存储不可用时静默降级，不影响任何现有流程。
  }
}

/** 中文原文 → 地道英文。仅英文态查表；未命中的条目仍显示原文。 */
const EN: Record<string, string> = {
  /* ── Layout / 导航 ───────────────────────────────────── */
  '今日心情': 'Mood Today',
  '历史记录': 'History',
  'AI陪伴': 'AI Companion',
  '找作者聊聊吧': 'Write to the Author',
  '心情历史': 'Mood history',
  'AI 陪伴': 'AI companion',
  '写留言': 'Write a message',
  '开始聊天': 'Start chatting',
  '小W XiaoW': 'XiaoW',
  '心情记录与 AI 陪伴': 'Mood journal & AI companion',
  '隐私说明': 'Privacy',
  '主导航': 'Main navigation',
  'Letter': 'Letter',
  'Chat': 'Chat',

  /* ── WelcomeGate ─────────────────────────────────────── */
  '欢迎进入小W': 'Welcome to XiaoW',
  '你好，我是小W。今天过得怎么样？': 'Hi, I am XiaoW. How is your day going?',
  '开心也好，难过也好，这里始终有一个愿意倾听你的伙伴。': 'Happy or low, there is always someone here who wants to listen.',
  '进入小W': 'Enter XiaoW',
  '一个可以安心表达自己的地方': 'A safe place to be yourself',

  /* ── MoodView ────────────────────────────────────────── */
  '开心': 'Happy',
  '平静': 'Calm',
  '幸福': 'Joyful',
  '低落': 'Low',
  '焦虑': 'Anxious',
  '小确幸': 'Little Joys',
  '很平静': 'Very calm',
  '想抱抱': 'Need a hug',
  '有点低落': 'A bit low',
  '有点累': 'A bit tired',
  '周日': 'Sun',
  '周一': 'Mon',
  '周二': 'Tue',
  '周三': 'Wed',
  '周四': 'Thu',
  '周五': 'Fri',
  '周六': 'Sat',
  '今天，也要': 'Today, too,',
  '好好照顾自己。': 'take good care of yourself.',
  '今天的心情怎么样？': 'How is your mood today?',
  '选一个最接近你现在感受的表情吧': 'Pick the face that feels closest to you right now',
  '今日心情选择': "Choose today's mood",
  '写下今天的心情': 'Write about today',
  '有什么事情让你产生了这样的感受？': 'What made you feel this way?',
  '今天的心情': "Today's mood",
  '今天发生了什么？此刻有什么想法？…': 'What happened today? What is on your mind?…',
  '小W一直愿意听你说说 ♡': 'XiaoW is always here to listen ♡',
  '保存今天的心情': "Save today's mood",
  '保存今日心情': 'Save today’s mood',
  '保存成功，已记录今天的心情。': 'Saved — today’s mood has been recorded.',
  '保存失败，浏览器存储空间可能不足。': 'Could not save — your browser storage may be full.',
  '已帮你珍藏这份小确幸': 'This little joy has been tucked away for you',
  '轻量解压入口': 'Quick calm-down tools',
  '呼吸着陆': 'Grounding Breath',
  '近 7 天已记录 ': 'You logged ',
  ' 天心情，去历史页查看完整轨迹': ' days in the last 7 days — see your full journey in History',
  '今天的小收集 · ': "Today's little collection · ",
  '今天还没有记录。挑一个喜欢的表情，写下第一句话就好。': 'Nothing here yet. Pick a face and write your first line.',
  '疲惫': 'Weary',
  '委屈': 'Feeling wronged',
  '有期待': 'Hopeful',
  '快没电了': 'Running on empty',
  '有点放空': 'A little spaced out',
  '心里乱乱': 'All tangled up',
  '松松的': 'Relaxed',
  '要抱抱': 'Want a hug',
  '想被听见': 'Want to be heard',
  '想静静': 'Want some quiet',
  '想倾诉': 'Want to vent',
  '记一笔': 'Add a note',
  '有点焦虑': 'A bit anxious',

  /* ── HistoryView ─────────────────────────────────────── */
  '回顾每一天的心情，': 'Look back on each day,',
  '看见更完整的自己 ♥': 'and see a fuller you ♥',
  '管理隐私锁': 'Manage privacy lock',
  '开启隐私锁': 'Enable privacy lock',
  '隐私锁已开启': 'Privacy lock is on',
  '点击开启隐私锁': 'Tap to enable privacy lock',
  '已上锁': 'Locked',
  '近 7 天心情概览': 'Mood overview · last 7 days',
  '近 7 天情绪小结': 'Your week in feelings',
  '天有记录': 'days logged',
  '本周尚无记录': 'Nothing logged this week',
  '小W 想对你说：': 'XiaoW says: ',
  '保持这份晴朗，明天也要闪闪发光。': 'Keep this sunshine — may you sparkle again tomorrow.',
  '稳稳的节奏，也是一种力量。': 'A steady pace is its own kind of strength.',
  '被幸福填满的这几天，要好好收藏。': 'These joy-filled days are worth keeping close.',
  '眼里有光，心里有盼头。': 'Light in your eyes, something to look forward to.',
  '这几天辛苦了，允许自己慢慢来。': 'It has been a hard few days — give yourself permission to go slowly.',
  '紧绷的这几天，记得给呼吸一点空间。': 'Things have been tense — remember to give your breath some room.',
  '无论阴晴，你都认真在生活。小W 都看见了。': 'Through bright days and grey, you keep showing up. XiaoW sees that.',
  '这周还没有记录。写下一句当下的感受，小W 就能陪你看见情绪的变化。': 'No entries this week. Write how you feel right now, and XiaoW will help you notice the changes.',
  '写一句今天的心情': 'Write about today',
  '小W观察': "XiaoW's note",
  '小W观察：': "XiaoW's note: ",
  '心情概览': 'Mood overview',
  '记录天数': 'Days logged',
  '积极情绪': 'Positive days',
  '心情评分': 'Mood score',
  '连续好心情': 'Happy streak',
  '打印治愈小票': 'Print your cozy receipt',
  '心情月历': 'Mood calendar',
  '上个月': 'Previous month',
  '下个月': 'Next month',
  '查看全部记录': 'Show all entries',
  '回到今天': 'Back to today',
  '的心情手账': ' mood journal',
  ' · 手账': ' · Journal',
  ' 条': ' entries',
  '这一天还没有记录，要补记一句吗？': 'No entry for this day. Add a note now?',
  '去记录 ›': 'Write one ›',
  ' 的记录': "'s entries",
  '这里还空着，从今天开始写第一笔吧。': 'This page is empty. Start with today.',
  '去记录今天的心情': "Write today's mood",
  '条记录': ' entries',
  '今天': 'Today',
  '完整记录': 'Full entry',
  '关闭详情': 'Close details',
  '查看 ': 'View ',
  ' 的完整记录': "'s full entry",
  '记录今天的心情': "Log today's mood",

  /* ── CompanionView ───────────────────────────────────── */
  '嗨，今天过得怎么样？': 'Hi, how is your day going?',
  '今天有点累，想跟你说说……': 'I am a bit tired today and want to talk…',
  '求抱抱': 'Need a hug',
  '想求个抱抱，可以吗？': 'Could I have a hug?',
  '想吐槽': 'Need to vent',
  '想吐槽一下今天的事……': 'I need to vent about today…',
  '想分享一个小确幸：': 'I want to share a little joy:',
  '此刻的感受': 'what you feel right now',
  '小W 正在靠近': 'XiaoW is coming closer',
  '稍等一下，我们慢慢开始。小W 不是心理医生，不能替代专业心理治疗。': 'One moment — we will take it slowly. XiaoW is not a therapist and cannot replace professional care.',
  '小W 在这里': 'XiaoW is here',
  '慢慢说，我在听。小W 不是心理医生，不能替代专业心理治疗。': 'Take your time, I am listening. XiaoW is not a therapist and cannot replace professional care.',
  '想说什么都可以慢慢讲。小W 不是心理医生，不能替代专业心理治疗。': 'You can take your time with anything on your mind. XiaoW is not a therapist and cannot replace professional care.',
  '服务稍微歇一会儿，陪伴还在。小W 不是心理医生，不能替代专业心理治疗。': 'The service is taking a short break, but the company is still here. XiaoW is not a therapist and cannot replace professional care.',
  '小W 陪伴状态': "XiaoW's companion state",
  '对话记录': 'Conversation',
  '我': 'Me',
  '小W': 'XiaoW',
  '小W 记得你上次的心事': 'XiaoW remembers what you shared last time',
  '清除记忆': 'Clear memory',
  '再抱一次': 'Hug again',
  '小W 又抱紧了一点': 'XiaoW held on a little tighter',
  '取消收藏温暖瞬间': 'Unsave warm moment',
  '收藏温暖瞬间': 'Save warm moment',
  '已收藏': 'Saved',
  '收藏': 'Save',
  '收藏进今日心情': 'Save to today',
  '已收入 ♡': 'Saved ♡',
  '♡ 收藏进今日心情': '♡ Save to today',
  '已收入今日小收集 ♡': 'Added to today ♡',
  '模拟回复': 'Simulated reply',
  '已经聊了好一会儿啦。若不是紧急的事，今晚先让自己好好睡一觉，明天我还在。': 'We have talked for a while. Unless it is urgent, let yourself sleep tonight — I will still be here tomorrow.',
  '知道了': 'Got it',
  '小W正在为你整理温暖的回应…': 'XiaoW is putting together a warm reply…',
  '小W正在认真倾听…': 'XiaoW is listening closely…',
  '网络这会儿有点小状况，小W 先把话留在这里陪你。': 'The network is having a small moment — XiaoW will leave these words here to keep you company.',
  '这会儿网络有点小状况，小W 先把这句话放在这里陪你。': 'The network is having a small moment — XiaoW will leave this thought here to keep you company.',
  '再试一次': 'Try again',
  '收藏的温暖瞬间 · ': 'Saved warm moments · ',
  '还没有收藏。遇到想留住的话，点一下「收藏」。': 'Nothing saved yet. When a line stays with you, tap Save.',
  '移除收藏': 'Remove',
  '移除': 'Remove',
  '发个小表情': 'Send a sticker',
  '小表情面板': 'Sticker panel',
  '发送表情：': 'Send sticker: ',
  '叹口气': 'A sigh',
  '电量耗尽': 'Out of battery',
  '脑袋乱乱': 'Tangled thoughts',
  '躲进被窝': 'Under the covers',
  '谢谢你': 'Thank you',
  '想先叹口气……': 'I need to sigh first…',
  '电量耗尽了，想先歇一会儿。': 'I am out of battery and need a short rest.',
  '脑袋乱乱的，理不清……': 'My thoughts are tangled and I cannot sort them…',
  '想躲进被窝里……': 'I want to hide under the covers…',
  '谢谢你，小W。': 'Thank you, XiaoW.',
  '写下想说的话': 'Write what is on your mind',
  '此刻你在想什么？': 'What is on your mind?',
  '发送': 'Send',
  '对话模式': 'Conversation mode',
  '只想被抱抱': 'Just need a hug',
  '帮我理理头绪': 'Help me sort things out',
  '先接住情绪，不急着讲道理': 'Hold the feeling first, no rush to explain',
  '温和梳理，慢慢拆解': 'Gentle clarity, one small step at a time',

  /* ── BreathingCard / BreathingLanding ────────────────── */
  '和小W一起深呼吸': 'Breathe with XiaoW',
  '深呼吸引导': 'Breathing guide',
  '慢慢吸气': 'Breathe in slowly',
  '轻轻呼气': 'Breathe out gently',
  '轻轻屏息': 'Hold gently',
  '缓缓呼气': 'Breathe out softly',
  '让空气轻轻填满身体': 'Let the air gently fill your body',
  '停一停，不用着急': 'Pause — there is no hurry',
  '把紧绷慢慢送出去': 'Let the tension drift away',
  ' 次 · 跟着小W的节奏': ' · follow XiaoW’s rhythm',
  '收起': 'Collapse',
  '关闭呼吸着陆': 'Close grounding breath',
  '和小W一起，慢慢把节奏找回来': 'Find your rhythm again with XiaoW',
  ' 轮 · 跟着小W的节奏就好': ' / rounds · just follow XiaoW’s rhythm',
  '提前结束': 'Finish early',

  /* ── WorryShredder ───────────────────────────────────── */
  '烦恼粉碎机': 'Worry Shredder',
  '把不开心丢进来，让它随风散掉': 'Drop your worries here and let them drift away',
  '坏情绪已经随风散掉啦，抱抱你～': 'The heavy feeling has drifted away. Hugs to you~',
  '把烦恼交给风，你只管轻轻呼吸。小W一直都在 ♡': 'Give the worry to the wind and just breathe. XiaoW is always here ♡',
  '这件事已经变小了吧？你比想象中更有力量。': 'It feels smaller now, doesn’t it? You are stronger than you think.',
  '呼——都散掉啦。今天剩下的时间，对自己温柔一点。': 'Whoosh — all gone. Be gentle with yourself for the rest of today.',
  '再丢一件': 'Shred another',
  '返回': 'Back',
  '收起烦恼粉碎机': 'Close Worry Shredder',
  '写下一件想丢掉的烦心事，只属于此刻，小W 不会保存它。': 'Write one thing you want to let go of. It stays only in this moment — XiaoW will not save it.',
  '比如：今天被误会了，心里有点闷…': 'e.g. I was misunderstood today and feel a little heavy…',
  '想丢掉的烦心事': 'The worry you want to let go',
  '✦ 粉碎释放': '✦ Shred & release',

  /* ── MoodReceipt ─────────────────────────────────────── */
  '小W情绪便利店': "XiaoW's Mood Store",
  '本周记录': 'Days logged',
  '心情条数': 'Entries',
  '高频心情': 'Top mood',
  '待记录': 'Not yet',
  '小W 想对你说': 'XiaoW says',
  '已治愈': 'Healed',
  '谢谢你认真生活 · 小W 一直都在': 'Thanks for showing up · XiaoW is always here',
  '复古治愈小票预览': 'Cozy receipt preview',
  '关闭小票预览': 'Close receipt',
  '你的这一周，值得被好好收藏 ♡': 'This week of yours deserves to be kept ♡',
  '保存小票图片': 'Save receipt image',
  '关闭': 'Close',
  '小W情绪便利店小票：本周记录 ': "XiaoW's Mood Store receipt: ",
  ' 天，高频心情 ': ' days, top mood ',
  ' 天': ' days',

  /* ── SafetyCareCard ──────────────────────────────────── */
  '紧急安全守护': 'Safety support',
  '你此刻的安全，比什么都重要': 'Your safety right now matters most',
  '关闭安全提示': 'Close safety notice',
  '如果此刻很难熬，请记得：小W 是陪伴你的伙伴，不能替代专业医疗帮助。你值得被真实的人认真接住。': 'If things feel hard right now, remember: XiaoW is a companion, not a substitute for professional care. You deserve to be held by real people.',
  '全国统一心理援助热线：': 'National mental health hotline: ',
  '紧急求助：': 'Emergency: ',
  '（急救）': ' (ambulance)',
  '（警察）': ' (police)',
  '24 小时免费心理援助：': '24h free counselling: ',
  '进入呼吸安抚': 'Start calming breath',
  '如果方便，也请联系一位你信任的人，请他们陪你待一会儿。你不需要独自撑着。': 'If you can, reach out to someone you trust and ask them to stay with you a while. You do not have to carry it alone.',

  /* ── MoodSupportCard ─────────────────────────────────── */
  '小W情绪疏导': "XiaoW's support",
  '立即呼吸放松': 'Breathe now',
  '稍后再说': 'Later',
  '抱抱你，感受到你现在有些紧绷。要不要花 1 分钟，跟着小W做个深呼吸？': 'Hugs — I can sense how tense things feel. Would you take one minute to breathe with XiaoW?',
  '抱抱你，这几天辛苦啦。要不要花 1 分钟，跟着小W慢慢把节奏找回来？': 'Hugs — it has been a hard few days. Would you take one minute to find your rhythm with XiaoW?',
  '抱抱你，你现在的感受都值得被接住。要不要花 1 分钟，跟着小W做个深呼吸？': 'Hugs — what you feel deserves to be held. Would you take one minute to breathe with XiaoW?',

  /* ── HistoryLockPanel ────────────────────────────────── */
  '输入隐私锁密码': 'Enter privacy lock PIN',
  '设置隐私锁密码': 'Set privacy lock PIN',
  '输入密码，解锁历史记录': 'Enter your PIN to unlock History',
  '为历史记录设置隐私锁': 'Set a privacy lock for History',
  '关闭隐私锁面板': 'Close privacy lock',
  '你的心情只属于你。输入 4 位数字密码后即可查看记录。': 'Your moods belong to you. Enter your 4-digit PIN to view your entries.',
  '设置一个 4 位数字密码，开启后每次进入历史记录都需要验证。密码只保存在本设备。': 'Set a 4-digit PIN. Once enabled, every visit to History asks for it. The PIN stays on this device only.',
  '4 位数字密码': '4-digit PIN',
  '密码第 ': 'PIN digit ',
  '请填完 4 位数字密码。': 'Please enter all 4 digits.',
  '密码不太对，再试一次。': 'That PIN is not right — please try again.',
  '解锁': 'Unlock',
  '忘记密码 / 重置': 'Forgot PIN / reset',
  '再次确认重置（清空密码）': 'Confirm reset (clear PIN)',

  /* ── PrivacyView ─────────────────────────────────────── */
  '边界': 'Boundaries',
  '关于你的记录去了哪里，以及小W 目前不能做什么。': 'Where your entries live, and what XiaoW cannot do for now.',
  '心情记录保存在哪里': 'Where mood entries are stored',
  '心情记录只写入当前浏览器的本地存储（localStorage），不会自动上传到云端，也不会发送到任何服务器。': 'Mood entries are written only to this browser’s local storage. They are never uploaded to the cloud or sent to a server.',
  'AI 陪伴会发送什么': 'What AI companion sends',
  '只有你主动在陪伴页发送的消息会被提交到本机服务端，再由服务端转发至阿里云百炼。心情记录不会进入对话请求。服务端不会保存对话内容到数据库。': 'Only messages you actively send on the companion page are submitted to the local server and forwarded to the model provider. Mood entries never enter a chat request, and conversations are not stored in a database.',
  '作者信箱会保存什么': 'What the author inbox stores',
  '只有你主动在「找作者聊聊吧」发送的文字及作者回复，会保存到本机服务端的本地 JSON 文件中，供作者人工查看。访客会话 ID 保存在当前浏览器，用来区分不同访客；请不要发送身份证号、住址等敏感信息。': 'Only the words you send in Write to the Author and the author’s replies are saved to a local JSON file on the server for the author to review. A visitor ID lives in this browser to tell guests apart. Please do not share sensitive details such as ID numbers or addresses.',
  'AI 陪伴的当前状态': 'Current AI companion status',
  '当服务端已配置模型密钥时，陪伴回复由真实模型生成，陪伴页会显示「已连接真实 AI」；未配置时自动保持 Mock 演示模式，回复为模拟生成，不代表真实的情绪理解能力。': 'When a model key is configured on the server, replies come from a real model and the companion page shows “Connected to real AI”. Otherwise it stays in demo mode, with simulated replies that do not represent real emotional understanding.',
  '数据会怎样丢失': 'How data can be lost',
  '清除浏览器数据、更换设备或使用不同浏览器，都可能让心情记录与访客会话 ID 无法读取。心情记录没有云同步；作者信箱内容保存在部署服务端，清理浏览器数据不会删除已提交的信件。': 'Clearing browser data, switching devices, or using another browser can make mood entries and your visitor ID unreadable. Mood entries have no cloud sync; author inbox messages live on the server and are not deleted by clearing browser data.',
  '适用范围': 'Who this is for',
  '小W 面向 18 岁以上用户，提供日常记录与温和陪伴，不是心理医生，也不能替代专业心理治疗或紧急求助。': 'XiaoW is for adults 18 and over, offering daily journaling and gentle company. It is not a therapist and cannot replace professional care or emergency help.',

  /* ── AuthorInboxView ─────────────────────────────────── */
  '信箱说明': 'Inbox notes',
  '小W 亲启': 'For XiaoW',
  '刷新中…': 'Refreshing…',
  '刷新': 'Refresh',
  '给作者留一封温暖小信': 'Leave the author a warm note',
  '嗨，欢迎来到我的树洞角落。这里不是冰冷的自动回复，每一句倾诉或想法，我都会在忙完手头事后亲自来看、认真回你。如果此刻心里实在太难受，记得先拨打 12356 心理援助热线，让专业的人第一时间抱抱你。': 'Hi, welcome to my little corner. This is not an automated reply — I read every note myself and reply when I can. If things feel overwhelming right now, please call the 12356 mental health hotline so a real person can be there for you first.',
  '查看详情': 'View details',
  '如有紧急危险，请立即拨打 120 / 110。': 'If you are in immediate danger, call 120 / 110 now.',
  '作者信箱消息': 'Author inbox messages',
  '正在查看新回复…': 'Checking for new replies…',
  '每 10 秒自动查看新回复': 'New replies are checked automatically',
  '正在打开信箱……': 'Opening the inbox…',
  '信箱还空着': 'The inbox is empty',
  '写下想对作者说的话吧。不需要组织得很完美，真实就好。': 'Write whatever you would like the author to know. It does not need to be polished — just be honest.',
  '作者': 'Author',
  '写给作者的消息': 'Message to the author',
  '写给作者……': 'Write to the author…',
  '寄出中': 'Sending',
  '仅用于与作者沟通，请勿填写身份证号、住址等敏感信息。': 'For messages to the author only. Please do not include sensitive details such as ID numbers or addresses.',

  /* ── VoiceCallView · 音色切换（Step 31） ─────────────── */
  '选择音色': 'Choose voice',
  '音色': 'Voice',
  '龙小夏': 'Longxiaoxia',
  '沉稳温暖 · 推荐': 'Calm & warm · recommended',
  '龙应聆': 'Longyingling',
  '温柔共情': 'Gentle & empathetic',
  '龙安洋': 'Longanyang',
  '清朗男声': 'Clear male voice',

  /* ── VoiceCallView ───────────────────────────────────── */
  '返回文字聊天': 'Back to text chat',
  '和小W聊一会儿': 'Talk with XiaoW',
  '通话进行中': 'Call in progress',
  '语音陪伴': 'Voice companion',
  '小W · 语音陪伴形象': 'XiaoW · voice companion',
  '通话状态': 'Call status',
  '开始通话后，你说的话和小W的回复会出现在这里。': 'Once the call starts, your words and XiaoW’s replies will appear here.',
  '通话字幕': 'Call captions',
  '通话控制': 'Call controls',
  '开始通话': 'Start call',
  '重试通话': 'Retry call',
  '恢复麦克风': 'Unmute microphone',
  '静音麦克风': 'Mute microphone',
  '已静音': 'Muted',
  '麦克风': 'Microphone',
  '关闭扬声器': 'Turn speaker off',
  '开启扬声器': 'Turn speaker on',
  '扬声器': 'Speaker',
  '挂断通话': 'Hang up',
  '挂断': 'Hang up',
  '打断小W说话': 'Interrupt XiaoW',
  '打断小W': 'Interrupt XiaoW',
  '关闭字幕': 'Turn captions off',
  '开启字幕': 'Turn captions on',
  '切换文字聊天': 'Switch to text chat',
  '字幕已关闭': 'Captions are off',
  '准备好了吗？我们聊一会儿吧': 'Ready? Let’s talk for a while',
  '点击开始通话后开启麦克风': 'Tap Start call to turn on the microphone',
  '语音仅用于实时对话，请勿透露个人敏感信息': 'Voice is for live chat only — please avoid sensitive details.',
  '正在连接小W……': 'Connecting to XiaoW…',
  '我在听': 'I am listening',
  '让我想一想……': 'Let me think…',
  '小W正在说话': 'XiaoW is speaking',
  '麦克风已关闭': 'Microphone is off',
  '连接出了点问题': 'The connection had an issue',
  '今天聊得怎么样？想说的话，随时可以再来找我': 'How was today? Come back any time you want to talk',
  '点击开始通话后，才会申请麦克风权限': 'Microphone access is requested only after you start the call',
  '正在准备麦克风与语音识别': 'Preparing the microphone and speech recognition',
  '小W 在认真听，说完停顿一下就好': 'XiaoW is listening — pause briefly when you finish',
  '正在组织一句更适合说出来的话': 'Putting together a reply that sounds natural out loud',
  '你可以打断小W说话，也可以随时挂断': 'You can interrupt XiaoW or hang up at any time',
  '点一下麦克风图标就能继续说话': 'Tap the microphone icon to keep talking',
  '可以重试，也可以切换回文字聊天': 'You can retry or switch back to text chat',
  '想继续聊的时候，随时可以再开始': 'You can start again whenever you feel like talking',
  '本地演示：语音识别与播放使用浏览器能力，回复由本地模拟生成，未连接真实 AI 语音服务。浏览器可能把语音送往其服务商处理，请勿说出真实个人内容。': 'Local demo: speech recognition and playback use browser capabilities, and replies are simulated. No real AI voice service is connected. Your browser may process audio through its provider — please avoid sharing personal details.',
  '真实语音陪伴：录音仅在本次请求内转写，不会保存原始音频；转写文本会经服务端发送给模型生成回复，回复由云端语音合成播放。语音服务按用量计费，请留意通话时长。': 'Real voice companion: audio is transcribed for this request only and the original recording is not stored. The transcript is sent to the model to generate a reply, which is played back by cloud speech synthesis. Voice services are billed by usage, so keep an eye on call length.',

  /* ── 补充：可见数据常量 / 错误提示 / 悬浮伙伴（纯增量） ── */
  '隐私锁': 'Privacy lock',
  '小W · 云朵精灵': 'XiaoW · little cloud sprite',

  /* moodBlocks / stickers */
  '情绪': 'Feelings',
  '状态': 'State',
  '需要': 'Needs',
  '想安静待一会儿。': 'I want a little quiet time.',
  '此刻想被好好陪一会儿。': 'I could use some gentle company right now.',
  '组合心情｜随便记一笔': 'Mixed feelings | just a note',
  '安静待着也好': 'Quiet is fine too',
  '心里亮亮的': 'A little brightness inside',
  '想歇一会儿': 'Need a short rest',
  '慢慢呼吸': 'Breathe slowly',
  '有一点开心': 'A little happy',
  '需要一点安慰': 'Need a little comfort',

  /* quickStickers / chatStickers */
  '求抱抱，可以吗？': 'Could I have a hug?',
  '先抱一下，不用急着把话说完整。你愿意把这个表情发给我，我就已经很开心了。': 'A hug first — no need to finish the sentence. I am glad you sent this.',
  '听见了这口气。慢慢呼出来，剩下的我先帮你听着。': 'I heard that sigh. Let it out slowly; I will hold the rest for you.',
  '没电就没电吧，先别硬撑。这里不用充电，歇着就好。': 'Out of battery? No need to push through. No charging needed here — just rest.',
  '被窝里安全的话，就先待一会儿。我就在旁边，不出声。': 'If the duvet feels safe, stay a while. I am right here, quietly.',
  '乱一点也没关系呀。我们不用现在就把它理清楚。': 'Messy is okay. We do not have to sort it out right now.',
  '也谢谢你愿意告诉我。这样轻轻的一下，其实很珍贵。': 'Thank you for telling me. A small moment like this is precious.',
  '嗯，我在这里陪你。': 'Mm, I am here with you.',
  '小太阳': 'Little Sunshine',
  '捧杯热茶': 'A Warm Cup of Tea',
  '摸摸头': 'Head Pats',
  '给你大抱抱': 'A Big Hug for You',

  /* aiProvider 错误提示 */
  '今天的陪伴额度已用完，明天再来吧。': "Today's companion quota is used up. Come back tomorrow.",
  '发送失败，请稍后再试。': 'Could not send. Please try again in a moment.',
  '暂时无法获取服务状态。': 'Could not fetch the service status right now.',
  '暂时无法连接陪伴服务，请稍后再试。': 'Could not reach the companion service. Please try again in a moment.',
  '服务响应异常，请稍后再试。': 'The service responded unexpectedly. Please try again in a moment.',
  '服务没有返回内容，请再试一次。': 'The service returned nothing. Please try once more.',
  '服务状态格式异常。': 'Unexpected service status format.',
  '模型服务尚未配置，当前为演示模式。': 'No model service is configured yet — running in demo mode.',
  '模型服务暂时不可用，请稍后再试。': 'The model service is temporarily unavailable. Please try again in a moment.',

  /* voiceAdapter 提示 */
  '不支持录音': 'Recording not supported',
  '云端语音播放暂不可用，已切换为浏览器朗读；字幕仍可正常阅读。': 'Cloud voice playback is unavailable; switched to browser speech. Captions are still readable.',
  '小W 暂时没能回应，可以重试，也可以切换文字聊天。': 'XiaoW could not respond this time. You can retry or switch to text chat.',
  '当前浏览器不支持录音，请切换文字聊天。': 'This browser does not support recording. Please switch to text chat.',
  '当前浏览器不支持语音活动检测，请点击「我说完了」提交录音。': 'This browser lacks voice activity detection; tap "I am done" to submit your recording.',
  '无法打开麦克风，请检查设备后重试。': 'Could not open the microphone. Check your device and retry.',
  '空回复': 'Empty reply',
  '空转写': 'Empty transcript',
  '语音播放暂不可用，已保留文字字幕，你可以继续听或切换文字聊天。': 'Voice playback is unavailable; captions are kept. Keep listening or switch to text chat.',
  '语音识别暂时不可用，请重试或切换回文字聊天。': 'Speech recognition is temporarily unavailable. Retry or switch back to text chat.',
  '读取录音失败': 'Could not read the recording',
  '这次没听清楚，请再试一次，或切换文字聊天。': 'I did not catch that. Try again or switch to text chat.',
  '音频播放失败': 'Audio playback failed',
  '麦克风权限被拒绝。你可以在浏览器设置里允许后重试，或切换回文字聊天。': 'Microphone permission was denied. Allow it in your browser settings and retry, or switch back to text chat.',

  /* authorInbox / storage 提示 */
  '请求失败，请稍后再试。': 'Request failed. Please try again in a moment.',
  '暂时无法读取留言。': 'Could not load messages right now.',
  '留言最多 1000 字，请稍微缩短一点。': 'A message can be up to 1000 characters — please shorten it a little.',
  '请先写下此刻的感受。': 'Please write down how you feel first.',

  /* FloatingMascot 台词 */
  '慢慢来，我一直陪着你。': 'Take your time — I am always with you.',
  '你已经做得很好了，真的。': 'You are doing really well. Truly.',
  '深呼吸，把今天交给我吧。': 'Take a deep breath and leave today with me.',
  '累了就歇一会儿，没关系的。': 'Rest when you are tired. It is okay.',
  '你的感受都很重要，我都接住。': 'Every feeling of yours matters — I hold them all.',
  '今晚也要好好睡一觉哦。': 'Get a good sleep tonight, okay?',
  '我在这里，随时都在。': 'I am here, anytime.',
  '帮你盯着回信哦，放心～': "I will keep an eye on your replies — don't worry~",
  '信箱有你的悄悄话，我帮你看着。': 'There are little notes in your inbox; I am watching over them.',
  '今天心情怎么样？我陪你记下来。': 'How is your mood today? I will write it down with you.',
  '小W 悬浮伙伴，可拖动或点击互动': 'XiaoW floating buddy — drag or tap to interact',

  /* CompanionBuddy 文案 */
  '摸摸头，今天也辛苦啦。': 'Head pats — you worked hard today.',
  '有你在，就已经很好了。': 'Just having you here is enough.',
  '慢慢来，我一直都在。': 'Take your time — I am always here.',
  '累了就靠一会儿吧。': 'Lean on me for a while if you are tired.',
  '你的感受，我都听见了。': 'I heard every one of your feelings.',
  '给自己一个小小的拥抱。': 'Give yourself a little hug.',
  '没关系，今天也可以只做一点点。': "It is okay — today can be just a little bit.",
  '我是小W，点我可以摸摸头 ❤️': 'I am XiaoW — tap to pet me ❤️',
  '摸摸小W的头': 'Pet XiaoW on the head',
  '摸摸小W': 'Pet XiaoW',

  /* ── Step 23：分段语言切换器 / 时段氛围 / 倾听律动 / 情绪情境（仅追加） ── */
  '语言切换': 'Language',
  '切换到中文': 'Switch to Chinese',
  '切换到英文': 'Switch to English',
  '夜还很长，我陪你安静待会儿': 'The night is long — I will sit quietly with you',
  '清晨好，新的一天慢慢来': 'Good morning — let the day unfold slowly',
  '上午好，愿你此刻安稳': 'Good morning — may this moment feel steady',
  '中午好，记得给自己喘口气': 'Good afternoon — remember to take a breath',
  '午后好，辛苦了，歇一歇': 'Good afternoon — you have done enough, rest a while',
  '晚上好，今天想聊点什么？': 'Good evening — what is on your mind?',
  '夜深了，把今天轻轻放下来': 'It is late — set the day down gently',
  '小W正在认真倾听，慢慢把话组织好…': 'XiaoW is listening closely, gently finding the words…',
  '聊聊刚才记下的心情': 'Talk about the mood I just logged',
  '想和你说说刚才记下的心情': 'I would like to talk about how I felt earlier',

  /* ── Step 25：匿名云端同步 / 恢复码（仅追加） ── */
  '同步后的心情记录保存在哪里': 'Where mood entries are saved after sync',
  '心情记录不会自动上传到云端供任何人查看；唯一的云端副本以随机匿名编号保存，只用于你换设备时找回，整个过程无需登录。': 'Your mood entries are never uploaded for anyone to view; the only cloud copy is stored under a random anonymous ID, used solely so you can restore them on another device. No sign-in needed.',
  '同步后数据会怎样丢失': 'How synced data could be lost',
  '清除浏览器数据会移除本地记录；云端镜像会在网络恢复后自动补传。建议复制下方恢复码妥善保存，换设备时用它找回数据。': 'Clearing browser data removes the local copy; the cloud mirror catches up automatically when the network returns. Keep the recovery code below safe — use it on a new device to restore your data.',
  '匿名同步与恢复码': 'Anonymous sync & recovery code',
  '小W 为每台设备生成一个随机匿名编号，不用注册也能把心情记录同步到云端。这个编号就是你的恢复码。': 'XiaoW creates a random anonymous ID for each device, so your mood entries sync to the cloud without an account. This ID is your recovery code.',
  '我的恢复码': 'My recovery code',
  '复制': 'Copy',
  '已复制': 'Copied',
  '在另一台设备恢复数据': 'Restore data on another device',
  '粘贴另一台设备的恢复码，即可取回同一份数据（会与本机数据合并，不会覆盖丢失）。': 'Paste the recovery code from another device to retrieve the same data (it is merged with local data, never overwritten).',
  '输入恢复码': 'Enter recovery code',
  '恢复': 'Restore',
  '恢复码无效，请检查后重试': 'Invalid recovery code — please check and try again',
  '已切换设备身份，正在同步数据': 'Device identity switched — syncing data',
  '同步状态': 'Sync status',
  '已同步': 'Synced',
  '离线中，恢复后会自动补传': 'Offline — will sync automatically when back online',
  '正在等待首次同步': 'Waiting for the first sync',

  /* ── Step 33：陪伴页极简去重（单行快捷倾诉胶囊栏，仅追加） ── */
  '快捷倾诉': 'Quick prompts',

  /* ── Step 34：陪伴页纯粹化 + 历史页情绪手账本（仅追加） ── */
  '语音通话': 'Voice call',
  '聊聊这天': 'Talk about this day',
  '想聊聊那天的心情：': `I'd like to talk about that day's feelings: `,
  '每一天的情绪都值得被好好安放': 'Every feeling deserves a gentle place to rest',

  /* ── Step 35：聊天页免责导语温柔化（仅追加） ── */
  '小W 是陪你聊天的树洞朋友，不能替代专业心理咨询哦': 'XiaoW is a supportive companion, not a substitute for professional mental health care.',

  /* ── Step 36：保存双选 / 解释确认弹窗 / 树洞信箱（仅追加） ── */
  '树洞信箱': 'Tree Hole Mailbox',
  '树洞信箱导航': 'Tree hole mailbox navigation',
  '树洞漂流瓶': 'Drift Bottles',
  '给作者留言': 'Write to the Author',
  '选择保存方式': 'Choose how to save',
  '仅自己看': 'Just for me',
  '仅保存在个人历史记录中': 'Only saved in your private history',
  '放进树洞漂流': 'Send to the tree hole',
  '匿名发布收获温暖抱抱': 'Post anonymously to receive warm hugs',
  '已为你妥善收进情绪手账': 'Tucked safely into your mood journal',
  '匿名放进树洞漂流？': 'Send this anonymously into the tree hole?',
  '系统将自动生成随机治愈昵称并隐藏你的身份，仅公开这段心情文字供大家送出抱抱，你可随时在树洞页面中撤回。': 'A random soothing nickname will be generated and your identity stays hidden. Only this mood note is public so others can send hugs, and you can take it back any time in the tree hole.',
  '取消': 'Cancel',
  '确认漂流': 'Send it out',
  '你的漂流瓶已顺着晚风出发啦，去树洞看看 ➔': 'Your bottle has set off on the evening breeze — go see the tree hole ➔',
  '这段文字可能让你此刻很难受，已为你仅保存在本地历史记录中，先陪你安静待一会儿。': 'These words may feel heavy right now, so they are only saved in your private history. Let us stay quietly together for a moment.',
  '这里好像有需要替你保护的信息，已为你仅保存在本地历史记录中，没有放进公开树洞。': 'There seems to be something worth protecting here, so it is only saved in your private history and was not posted to the public tree hole.',
  '这段文字可能让你此刻很难受，先不把它放进公开树洞，陪你安静待一会儿。': 'These words may feel heavy right now — let us not post them publicly, and stay quietly together for a moment.',
  '这里好像有需要替你保护的信息，先不把它放进公开树洞哦。': 'There seems to be something worth protecting here, so let us not post it to the public tree hole.',
  '这段心事有点长，稍微缩短一点再漂流吧。': 'This note is a little long — shorten it a bit before sending.',
  '先写下此刻的感受，再放进树洞吧。': 'Write down how you feel first, then send it to the tree hole.',
  '先写下一句心事，再放进树洞吧。': 'Write a little note first, then send it to the tree hole.',
  '你的漂流瓶已顺着晚风出发啦': 'Your bottle has set off on the evening breeze',
  '瓶子已收回，这段心情仍完整留在你的历史记录里': 'The bottle is back — this note stays safely in your history',
  '已替你把这句温暖送出去 ✨': 'Your warm line has been sent ✨',
  '把心事交给晚风，也接住别人轻轻递来的温暖': 'Give your thoughts to the evening breeze, and catch the warmth others pass along',
  '全部漂流瓶': 'All bottles',
  '我放进的瓶子': 'My bottles',
  '+ 投递心事': '+ Share a thought',
  '漂流瓶筛选': 'Bottle filter',
  '这里收着你投出的每一只瓶子，抱抱与回响都留在这里': 'Every bottle you sent is here, with all the hugs and echoes it received',
  '我的瓶子': 'My bottle',
  '撤回漂流': 'Take it back',
  '抱抱': 'Hug',
  '送一句温暖': 'Send a warm line',
  '温暖回响': 'Warm echoes',
  '预设暖心短句': 'Preset warm lines',
  '选一句送给 TA': 'Pick a line to send',
  '只用预设的温柔短句，不开放自由输入': 'Only preset gentle lines, no free typing',
  '投递心事': 'Share a thought',
  '写一句此刻的心事，匿名放进树洞': 'Write one line about this moment and send it anonymously',
  '写一句心事': 'Write a little note',
  '想说点什么？轻轻写一句就好…': 'What is on your mind? Just one gentle line…',
  '一键投递最近一条今日心情': 'Send my latest mood note in one tap',
  '确认投递': 'Send',
  '还没有放进树洞的瓶子，随时可以投递一句心事': 'No bottles yet — you can share a thought any time',
  '树洞安安静静的，等着第一只瓶子': 'The tree hole is quiet, waiting for its first bottle',

  /* 随机治愈昵称：前后两段分别映射，英文态组合展示 */
  '晚风里的': 'Evening-breeze',
  '月亮下的': 'Moonlit',
  '云朵边的': 'Cloudside',
  '星子旁的': 'Starbound',
  '慢慢来的': 'Unhurried',
  '捧着热茶的': 'Tea-holding',
  '晒过太阳的': 'Sun-warmed',
  '轻轻走来的': 'Soft-stepping',
  '小树洞': 'little tree hole',
  '小信封': 'little envelope',
  '小旅人': 'little traveler',
  '小灯塔': 'little lighthouse',
  '小云朵': 'little cloud',
  '小邮差': 'little mail carrier',
  '小蘑菇': 'little mushroom',
  '小星星': 'little star',
  '小海盐': 'little sea salt',
  '小夜灯': 'little night lamp',

  /* 5 句预设暖心短句 */
  '抱抱你，今天也辛苦啦': 'A hug for you — today was a lot, too',
  '你已经做得很好了，慢慢来': 'You are doing well enough. Take your time',
  '晚风会替我轻轻抱一下你': 'The evening breeze will give you a gentle hug for me',
  '愿明天有一点点小确幸落到你身上': 'May a small joy land on you tomorrow',
  '我在这里听着呢，你不是一个人': 'I am here listening. You are not alone',

  /* 6 条初始暖心示例（英文态展示译文，用户原创心事不翻译） */
  '今天下班路上看到一只橘猫蹲在便利店门口，它看了我一眼，我居然就觉得今天也没那么糟。': 'On my way home I saw an orange cat sitting by the convenience store. It glanced at me, and somehow today felt a little less bad.',
  '给妈妈打了很久的电话，没说工作上的委屈，只听她讲楼下新开的花。挂掉之后，好像被轻轻接住了。': 'I talked with Mom for a long time. I did not mention the hard parts of work, just listened to her describe the new flowers downstairs. After hanging up, I felt gently held.',
  '面试又没过。坐在地铁上把耳机摘下来，听见旁边有人在笑，忽然觉得日子还是会一点点往前走的。': 'Another interview did not work out. On the subway I took off my headphones, heard someone laughing nearby, and suddenly felt life would still move forward, little by little.',
  '一个人搬完了最后一箱书，坐在地板上喝了杯温水。虽然房间还乱着，但这是完完全全属于我的角落了。': 'I carried the last box of books in by myself, then sat on the floor with a glass of warm water. The room is still messy, but this corner is entirely mine.',
  '很久没联系的朋友忽然发来一张旧合照，说「想起你了」。原来被人记得是这样轻又这样暖的一件事。': 'A friend I had not heard from in ages sent an old photo and said "thought of you". Being remembered turns out to be such a light, warm thing.',
  '今天什么都没做成，只是把被子晒了、给绿植浇了水。晚上躺下来闻到太阳的味道，决定不责怪自己了。': 'I got nothing done today — just aired the quilt and watered the plants. Lying down tonight, smelling the sun on the sheets, I decided not to blame myself.',

  /* ── Step 37：首页新中式视觉重设计（仅追加，逐字对齐设计图） ── */
  '选一个最能代表你此刻心情的表情吧': 'Pick the face that best represents how you feel right now',
  '有什么想说的？把你的心情告诉小W吧～': 'What would you like to say? Tell XiaoW how you feel ~',
  '普通': 'Neutral',
  '小W · 一直在你身边': 'XiaoW · always by your side',

  /* ── P1 情绪急救工具（append-only，中文原文为 key，t(zh) 恒等） ── */
  '情绪急救': 'Mood First Aid',
  '现在做点什么让自己舒服一点': 'Do something small to feel a little better',
  '先陪自己待一小会儿': 'Stay with yourself for a little while',
  '选一个此刻舒服的方式': 'Pick what feels right right now',
  '蝴蝶拍安抚': 'Butterfly Hug',
  '跟着小W左右轻拍，让身体先松下来': 'Tap side to side with XiaoW, let your body soften',
  '节奏呼吸': 'Rhythmic Breathing',
  '和小W一起，把呼吸慢慢找回来': 'Find your breath again, slowly, with XiaoW',
  '思维刹车': 'Thought Brake',
  '用一个小练习，把念头轻轻拉回来': 'A small exercise to gently bring your focus back',
  '什么时候停都可以，这里没有对错': 'You can stop anytime — there is no right or wrong here',
  '如果此刻很难撑住，点这里找人聊聊': 'If it feels hard to carry right now, tap here to reach someone',
  '关闭情绪急救': 'Close mood first aid',
  '把手臂交叉抱在胸前，跟着小W轻轻拍': 'Cross your arms and tap gently along with XiaoW',
  '轻轻拍左边': 'Tap left',
  '轻轻拍右边': 'Tap right',
  '慢慢交替轻拍两侧手臂': 'Tap both sides slowly, alternating',
  '第': 'Round',
  '组': '',
  '先停在这里': 'Stop here for now',
  '在心里慢慢数，把注意力带回此刻': 'Count slowly, bring your focus back to now',
  '每次减 3': 'Subtract 3 each time',
  '做完了，辛苦你啦': 'All done — well done, and thank you for showing up',
  '愿意的话，可以跟小W说说此刻的感觉': 'If you like, tell XiaoW how you feel right now',
  '好，先陪我坐一会儿': 'Okay, just sit with me a while',
}

/* ── 英文态的动态文案（只新增，不改动原函数） ───────────── */

const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function formatDateLabelEn(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day) return key
  return `${MONTHS_EN[month - 1] ?? month} ${day}, ${year}`
}

export function weekdayEn(index: number): string {
  return WEEKDAYS_EN[index] ?? ''
}

export function shortWeekdayEn(index: number): string {
  return (WEEKDAYS_EN[index] ?? '').slice(0, 1)
}

export function groupLabelEn(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day) return key
  return `${MONTHS_EN[month - 1] ?? month} ${day} (${weekdayEn(new Date(year, month - 1, day).getDay())})`
}

export function monthYearEn(year: number, monthIndex: number): string {
  return `${MONTHS_EN[monthIndex] ?? monthIndex + 1} ${year}`
}

const STICKER_LABEL_EN: Record<string, string> = {
  sun: 'Happy',
  leaf: 'Calm',
  heart: 'Joyful',
  star: 'Hopeful',
  moon: 'A bit low',
  cloud: 'A bit anxious',
}

/** 英文版「带记忆温度的个性化开场白」；中文态完全走原函数。 */
export function greetingFromMoodEn(entry: MoodEntry | null): string | null {
  if (!entry || entry.date !== todayKey()) return null
  const label = (entry.sticker && STICKER_LABEL_EN[entry.sticker]) || 'what you feel right now'
  const clean = entry.content.trim().replace(/\s+/g, ' ')
  const chars = Array.from(clean)
  const quote = chars.length > 36 ? `${chars.slice(0, 36).join('')}…` : clean
  const context = quote
    ? `You wrote “${label}” — “${quote}”. `
    : `You noted “${label}” today. `
  return isNegativeMood(entry.sticker, entry.blocks)
    ? `${context}If you want to, just talk to me — XiaoW will stay right here with you.`
    : `${context}That is lovely to hear. Would you like to say a little more so I can be happy with you?`
}

export function greetingWithMemoryEn(capsule: MemoryCapsule | null): string | null {
  if (!capsule || !isDueForRecall(capsule)) return null
  return `Last time you mentioned “${capsule.summary}”. How have these days been? I am still here — take your time.`
}

export function timeGreetingEn(): string {
  const hour = new Date().getHours()
  if (hour < 5) return 'Still awake late at night? Would you like to talk for a bit?'
  if (hour < 9) return 'Good morning — let us take the day slowly.'
  if (hour < 12) return 'Good morning, how is your day going?'
  if (hour < 14) return 'Good afternoon — remember to take a breath.'
  if (hour < 18) return 'Good afternoon, you have been working hard.'
  if (hour < 22) return 'Good evening — what would you like to talk about?'
  return 'It is late. Let the day down gently.'
}

/** 英文版「本地小W观察」；复制本地计算逻辑，零网络请求。 */
export function moodPatternInsightEn(entries: MoodEntry[]): string | null {
  if (entries.length < 2) return null
  const ordered = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  let recoveries = 0
  for (let i = 1; i < ordered.length; i += 1) {
    const before = isNegativeMood(ordered[i - 1].sticker, ordered[i - 1].blocks)
    const after = isNegativeMood(ordered[i].sticker, ordered[i].blocks)
    if (before && !after) recoveries += 1
  }
  if (recoveries >= 2) return `You have found your way back from a low ${recoveries} times — you take such good care of yourself.`
  if (recoveries === 1) return 'You found your way back after feeling low. XiaoW saw that.'

  const buckets = new Map<string, number>()
  for (const entry of entries) {
    const hour = new Date(entry.createdAt).getHours()
    const label = hour >= 23 || hour < 5 ? 'late night' : hour < 9 ? 'early morning' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
    buckets.set(label, (buckets.get(label) ?? 0) + 1)
  }
  let top = ''
  let max = 0
  for (const [label, count] of buckets) {
    if (count > max) { max = count; top = label }
  }
  if (!top || max < 2) return null
  return `You most often journal in the ${top}. That version of you was held, too.`
}

/* ── Context ────────────────────────────────────────────── */

export interface I18nValue {
  lang: Lang
  setLang: (lang: Lang) => void
  toggleLang: () => void
  t: (zh: string) => string
}

/** 无 Provider 时默认中文恒等，保证既有单测与服务端渲染完全不受影响。 */
const FALLBACK: I18nValue = {
  lang: 'zh',
  setLang: () => {},
  toggleLang: () => {},
  t: (zh) => zh,
}

const I18nContext = createContext<I18nValue>(FALLBACK)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(loadLang)

  useEffect(() => {
    persistLang(lang)
    // 纯增量：仅写入新增的 data-lang 属性，供英文态 CSS 作用域使用；中文态不改动任何既有属性。
    document.documentElement.dataset.lang = lang
    const onStorage = (event: StorageEvent) => {
      if (event.key === LANG_KEY) setLangState(loadLang())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [lang])

  const value = useMemo<I18nValue>(() => ({
    lang,
    setLang: setLangState,
    toggleLang: () => setLangState((prev) => (prev === 'zh' ? 'en' : 'zh')),
    t: (zh) => (lang === 'en' ? (EN[zh] ?? zh) : zh),
  }), [lang])

  return createElement(I18nContext.Provider, { value }, children)
}

export function useI18n(): I18nValue {
  return useContext(I18nContext)
}
