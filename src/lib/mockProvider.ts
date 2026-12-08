/**
 * 演示用模拟回复生成器。
 * 明确边界：这里不连接任何真实 AI 服务，也不做情绪诊断。
 */
export function createMockReply(input: string): string {
  const text = input.trim()

  if (/不想活|自杀|伤害自己|结束生命|活不下去/.test(text)) {
    // 高风险情绪不使用表情包，优先给出求助建议
    return '如果此刻你有伤害自己的想法，请马上联系身边信任的人，或联系当地紧急求助热线。你不需要独自面对，专业帮助能陪你度过这一段。'
  }
  if (text.includes('组合心情')) {
    if (/要抱抱|安慰|被听见/.test(text)) {
      return '这么多感受挤在一起，确实不容易。先过来抱一下，我在这里陪你。 [sticker:hug]'
    }
    if (/委屈|难过|低落/.test(text)) {
      return '我都听到了。难过不用急着收起来，轻轻靠一会儿就好。 [sticker:pat]'
    }
    if (/疲惫|累|电量耗尽|想静静/.test(text)) {
      return '先把手头的事放一放，捧杯热茶歇一会儿吧。 [sticker:tea]'
    }
    if (/开心|松松的/.test(text)) {
      return '能留下这点轻松的感觉真好，值得被好好收着。 [sticker:sun]'
    }
    return '你把此刻的心情拼出来了，我已经看见。慢慢说，我陪着你。 [sticker:pat]'
  }
  if (/求抱抱|抱抱|想贴贴|电量耗尽|委屈巴巴/.test(text)) {
    return '好，先抱一下。你不用急着把话说完整，我就在这里陪你。 [sticker:hug]'
  }
  if (/焦虑|紧张|担心|压力/.test(text)) {
    return '焦虑的时候，思绪会一直往前跑，确实很耗人。我听到了，你可以先歇一会儿。 [sticker:hug]'
  }
  if (/累|疲惫|困|倦/.test(text)) {
    return '听起来今天消耗了你不少力气。累了就先靠着歇一会儿，不用急着说什么。 [sticker:tea]'
  }
  if (/难过|伤心|委屈|失落|哭/.test(text)) {
    return '难过是很真实的感受，不需要急着把它收起来。我在这里陪你。 [sticker:pat]'
  }
  if (/开心|高兴|愉快|顺利|小确幸/.test(text)) {
    return '听起来今天有一段让你轻松起来的时刻。这样的瞬间值得被好好记住。 [sticker:sun]'
  }
  return '我在这里，愿意听你说。说多说少都可以。 [sticker:pat]'
}
